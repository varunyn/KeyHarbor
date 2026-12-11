const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const CryptoUtil = require("../src/modules/crypto");
const Logger = require("../src/modules/logger");
const VaultManager = require("../src/modules/vault-manager");
const VaultSession = require("../src/modules/vault-session");

const OLD_PASSWORD = "password-change-old-password";
const NEW_PASSWORD = "password-change-new-password";
const SECONDARY_PASSWORD = "password-change-secondary-password";
const JOURNAL_FILE = "password-change.journal";

const temporaryDirectory = (t, prefix) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(directory, { force: true, recursive: true }));
  return directory;
};

const stopAutoSave = (vault) => {
  if (vault.saveTimeout) {
    clearTimeout(vault.saveTimeout);
  }
  vault.saveTimeout = null;
};

const silenceDiagnostics = (t) => {
  t.mock.method(console, "error", () => {
    // Expected rollback diagnostics are not under test.
  });
  t.mock.method(console, "warn", () => {
    // Expected recovery diagnostics are not under test.
  });
};

// An active session with a secondary Vault, a project in each Vault, and one log entry.
const openHarness = async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-password-change-");
  const vaultManager = new VaultManager(directory);
  vaultManager.init();
  const logger = new Logger(path.join(directory, "logs.enc"));
  const session = new VaultSession({
    httpIngress: { disableSensitive() {}, enableSensitive() {} },
    logger,
    monitorScheduler: {
      clearInterval() {},
      getIdleTimeSeconds: () => 0,
      setInterval: () => 0,
    },
    recoveryStore: null,
    settingsProvider: () => ({ autoLockEnabled: false, diskSyncIntervalMs: 0 }),
    vaultManager,
  });
  await session.open({
    credential: OLD_PASSWORD,
    method: "setup",
    reason: "setup",
  });
  const folder = temporaryDirectory(t, "keyharbor-password-secondary-");
  const entry = await vaultManager.createVault(
    "Team",
    folder,
    SECONDARY_PASSWORD
  );
  const secondary = vaultManager.vaults.get(entry.id);
  secondary.createProject("team-project");
  stopAutoSave(secondary);
  await secondary.saveNow();
  vaultManager.systemVault.createProject("system-project");
  stopAutoSave(vaultManager.systemVault);
  await vaultManager.systemVault.saveNow();
  logger.logApp("entry before rotation");
  const changePassword = () =>
    session.withActiveSession(({ security }) =>
      security.changePassword(OLD_PASSWORD, NEW_PASSWORD)
    );
  return { changePassword, directory, entry, logger, session, vaultManager };
};

const snapshotDirectory = (directory) =>
  Object.fromEntries(
    fs
      .readdirSync(directory)
      .map((name) => [name, fs.readFileSync(path.join(directory, name))])
  );

const assertNoRotationArtifacts = (directory) => {
  const leftovers = fs
    .readdirSync(directory)
    .filter(
      (name) => name.startsWith(JOURNAL_FILE) || name.includes(".keyrotation-")
    );
  assert.deepEqual(leftovers, []);
};

// Exactly one password opens the system Vault; with it every secondary Vault and the logs read.
const assertOnlyPasswordWorks = async (harness, working, rejected) => {
  const { directory, entry } = harness;
  const refused = new VaultManager(directory);
  refused.init();
  await assert.rejects(refused.unlockAll(rejected), /Invalid password/u);
  assertNoRotationArtifacts(directory);

  const reopened = new VaultManager(directory);
  reopened.init();
  const opened = await reopened.openSession({
    credential: working,
    method: "password",
  });
  try {
    assert.deepEqual(
      opened.vaults.map(({ status, vaultId }) => ({ status, vaultId })),
      [
        { status: "active", vaultId: "system" },
        { status: "active", vaultId: entry.id },
      ]
    );
    assert.deepEqual(
      reopened.systemVault.getProjects().map((project) => project.name),
      ["system-project"]
    );
    assert.deepEqual(
      reopened.vaults
        .get(entry.id)
        .getProjects()
        .map((project) => project.name),
      ["team-project"]
    );
    const reader = new Logger(path.join(directory, "logs.enc"));
    reader.setEncryptionKey(opened.loggerKey);
    assert.ok(
      reader.getLogs().some((log) => log.message === "entry before rotation")
    );
  } finally {
    opened.loggerKey.fill(0);
    reopened.sealAllVaults();
  }
};

for (const failedTarget of [
  "vault-v2.enc",
  "salt-v2.txt",
  "vaults-v2.enc",
  "logs.enc",
]) {
  test(`a failed ${failedTarget} replacement keeps the old password and all keys`, async (t) => {
    const harness = await openHarness(t);
    const before = snapshotDirectory(harness.directory);
    const target = path.join(harness.directory, failedTarget);
    const { renameSync } = fs;
    t.mock.method(fs, "renameSync", (source, destination) => {
      if (destination === target && String(source).endsWith(".next")) {
        throw new Error("injected replace failure");
      }
      return renameSync(source, destination);
    });
    await assert.rejects(harness.changePassword(), /injected replace failure/u);
    t.mock.restoreAll();

    assert.deepEqual(snapshotDirectory(harness.directory), before);
    assert.equal(
      harness.vaultManager.systemVault.verifyPassword(OLD_PASSWORD),
      true
    );
    harness.logger.logApp("entry after failed rotation");
    const closed = await harness.session.close({ reason: "manual" });
    assert.equal(closed.outcome, "closed");
    await assertOnlyPasswordWorks(harness, OLD_PASSWORD, NEW_PASSWORD);
  });
}

test("an external configuration change aborts the password change before any write", async (t) => {
  const harness = await openHarness(t);
  const { systemVault, vaultsConfig, configPath } = harness.vaultManager;
  fs.writeFileSync(
    configPath,
    CryptoUtil.encryptJson(vaultsConfig, systemVault.key)
  );
  const before = snapshotDirectory(harness.directory);

  await assert.rejects(harness.changePassword(), {
    code: "VAULT_CONFIG_EXTERNAL_CHANGE",
  });

  assert.deepEqual(snapshotDirectory(harness.directory), before);
  assert.equal(systemVault.verifyPassword(OLD_PASSWORD), true);
  harness.vaultManager.sealAllVaults();
  await assertOnlyPasswordWorks(harness, OLD_PASSWORD, NEW_PASSWORD);
});

// Lets one matching file-system mutation happen, then fails every later one, as if the
// process died: nothing after that point, including in-process rollback, reaches the disk.
const crashAfter = (t, isFinalMutation) => {
  const disk = { crashed: false };
  for (const name of ["linkSync", "openSync", "renameSync", "unlinkSync"]) {
    const original = fs[name];
    t.mock.method(fs, name, (...args) => {
      if (disk.crashed) {
        throw new Error("simulated crash");
      }
      const result = original.apply(fs, args);
      disk.crashed = isFinalMutation(name, args);
      return result;
    });
  }
};

const crashScenarios = [
  {
    expected: OLD_PASSWORD,
    name: "after the salt replacement",
    point: (name, [source, target], directory) =>
      name === "renameSync" &&
      target === path.join(directory, "salt-v2.txt") &&
      source.endsWith(".next"),
  },
  {
    expected: OLD_PASSWORD,
    name: "after every replacement but before the commit",
    point: (name, [source, target], directory) =>
      name === "renameSync" &&
      target === path.join(directory, "logs.enc") &&
      source.endsWith(".next"),
  },
  {
    expected: NEW_PASSWORD,
    name: "right after the commit",
    point: (name, [, target], directory) =>
      name === "renameSync" && target === path.join(directory, JOURNAL_FILE),
  },
];

for (const scenario of crashScenarios) {
  test(`a crash ${scenario.name} recovers to exactly one password`, async (t) => {
    const harness = await openHarness(t);
    silenceDiagnostics(t);
    crashAfter(t, (name, args) =>
      scenario.point(name, args, harness.directory)
    );
    // Before the commit the attempt fails; after it, only cleanup is lost.
    await (scenario.expected === OLD_PASSWORD
      ? assert.rejects(harness.changePassword(), /simulated crash/u)
      : harness.changePassword());
    t.mock.restoreAll();
    silenceDiagnostics(t);
    assert.ok(fs.existsSync(path.join(harness.directory, JOURNAL_FILE)));
    // The process is gone: drop its keys without writing anything.
    harness.vaultManager.sealAllVaults();

    const rejected =
      scenario.expected === OLD_PASSWORD ? NEW_PASSWORD : OLD_PASSWORD;
    await assertOnlyPasswordWorks(harness, scenario.expected, rejected);
  });
}

test("a successful password change opens everything with the new password only", async (t) => {
  const harness = await openHarness(t);
  const previousKey = harness.vaultManager.copySystemKey();

  await harness.changePassword();
  harness.logger.logApp("entry after rotation");

  assertNoRotationArtifacts(harness.directory);
  assert.equal(
    harness.vaultManager.systemVault.verifyPassword(NEW_PASSWORD),
    true
  );
  assert.throws(() =>
    CryptoUtil.decryptJson(
      fs.readFileSync(harness.vaultManager.configPath),
      previousKey
    )
  );
  previousKey.fill(0);
  const closed = await harness.session.close({ reason: "manual" });
  assert.equal(closed.outcome, "closed");
  await assertOnlyPasswordWorks(harness, NEW_PASSWORD, OLD_PASSWORD);
});
