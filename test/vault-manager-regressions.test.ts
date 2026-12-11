const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Logger = require("../src/modules/logger");
const VaultManager = require("../src/modules/vault-manager");
const VaultRecoveryStore = require("../src/modules/vault-recovery-store");
const VaultSession = require("../src/modules/vault-session");

const PASSWORD = "vault-manager-regressions-password";
const SECONDARY_PASSWORD = "vault-manager-secondary-password";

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

const openManager = async (directory, store) => {
  const manager = new VaultManager(directory, { recoveryStore: store });
  manager.init();
  await manager.setupSystemVault(PASSWORD);
  return manager;
};

const createSecondary = async (t, manager) => {
  const folder = temporaryDirectory(t, "keyharbor-secondary-");
  const entry = await manager.createVault("Team", folder, SECONDARY_PASSWORD);
  return { entry, vault: manager.vaults.get(entry.id) };
};

test("keep_recovered replaces an existing Vault file", async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-keep-recovered-");
  const store = new VaultRecoveryStore(path.join(directory, "recovery"));
  const manager = await openManager(directory, store);
  manager.systemVault.createProject("session-only");
  stopAutoSave(manager.systemVault);
  const record = manager.getRecoveryRecord("system");
  const header = store.writeCapsule(record);
  record.key.fill(0);
  manager.sealAllVaults();
  assert.ok(fs.existsSync(path.join(directory, "vault-v2.enc")));

  const reopened = new VaultManager(directory, { recoveryStore: store });
  reopened.init();
  const opened = await reopened.openSession({
    credential: PASSWORD,
    method: "password",
    reason: "manual",
    recoveryHeaders: [header],
  });
  assert.equal(opened.state, "recovering");
  await reopened.resolveRecovery({
    artifactId: "system",
    capsuleId: header.capsuleId,
    decision: "keep_recovered",
    kind: "vault",
  });
  reopened.sealAllVaults();

  const verified = new VaultManager(directory);
  verified.init();
  await verified.unlockAll(PASSWORD);
  assert.deepEqual(
    verified.systemVault.getProjects().map((project) => project.name),
    ["session-only"]
  );
  verified.sealAllVaults();
});

test("keep_recovered merges disk changes made after the snapshot", async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-keep-recovered-merge-");
  const store = new VaultRecoveryStore(path.join(directory, "recovery"));
  const manager = await openManager(directory, store);
  manager.systemVault.createProject("recovered");
  stopAutoSave(manager.systemVault);
  const record = manager.getRecoveryRecord("system");
  const header = store.writeCapsule(record);
  record.key.fill(0);
  manager.sealAllVaults();

  const external = new VaultManager(directory);
  external.init();
  await external.unlockAll(PASSWORD);
  external.systemVault.createProject("external");
  stopAutoSave(external.systemVault);
  await external.systemVault.saveNow();
  external.sealAllVaults();

  const reopened = new VaultManager(directory, { recoveryStore: store });
  reopened.init();
  await reopened.openSession({
    credential: PASSWORD,
    method: "password",
    reason: "manual",
    recoveryHeaders: [header],
  });
  await reopened.resolveRecovery({
    artifactId: "system",
    capsuleId: header.capsuleId,
    decision: "keep_recovered",
    kind: "vault",
  });
  const names = reopened.systemVault
    .getProjects()
    .map((project) => project.name);
  names.sort();
  assert.deepEqual(names, ["external", "recovered"]);
  reopened.sealAllVaults();
});

test("user Vaults cannot take the reserved System name", async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-reserved-name-");
  const manager = await openManager(directory, null);
  const folder = temporaryDirectory(t, "keyharbor-reserved-folder-");
  await assert.rejects(manager.createVault("System", folder, "password"), {
    code: "VAULT_NAME_RESERVED",
  });
  const { entry } = await createSecondary(t, manager);
  assert.throws(() => manager.renameVault(entry.id, " system "), {
    code: "VAULT_NAME_RESERVED",
  });
  manager.sealAllVaults();
});

test("a blocked Vault removal keeps the active Vault", async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-remove-blocked-");
  const manager = await openManager(directory, null);
  const { entry, vault } = await createSecondary(t, manager);
  await manager.switchVault(entry.id);
  vault.createProject("unsaved");
  stopAutoSave(vault);

  assert.throws(() => manager.removeVault(entry.id), {
    code: "VAULT_REMOVE_REQUIRES_PREPARE",
  });
  assert.equal(manager.getActiveVaultId(), entry.id);
  manager.sealAllVaults();
});

test("reactivation rejects a Vault whose identity changed", async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-reactivate-identity-");
  const manager = await openManager(directory, null);
  const { entry, vault } = await createSecondary(t, manager);
  vault.seal();
  const configEntry = manager.vaultsConfig.otherVaults.find(
    (candidate) => candidate.id === entry.id
  );
  configEntry.vaultInstanceId = "f".repeat(64);

  await assert.rejects(manager.switchVault(entry.id), /is not unlocked/u);
  assert.equal(manager.vaults.get(entry.id), vault);
  assert.equal(vault.isLocked, true);
  manager.sealAllVaults();
});

test("manager configuration recovery seals the Vault instances it replaces", async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-config-recovery-");
  const store = new VaultRecoveryStore(path.join(directory, "recovery"));
  const manager = await openManager(directory, store);
  const { entry, vault } = await createSecondary(t, manager);
  const record = manager.getRecoveryRecord("manager_config");
  const header = store.writeCapsule(record);
  record.key.fill(0);

  await manager.resolveRecovery({
    capsuleId: header.capsuleId,
    decision: "keep_recovered",
    kind: "manager_config",
  });
  const replacement = manager.vaults.get(entry.id);
  assert.ok(replacement);
  assert.notEqual(replacement, vault);
  assert.equal(replacement.isLocked, false);
  assert.equal(vault.isLocked, true);
  assert.equal(vault.key, null);
  manager.sealAllVaults();
});

test("a failing close preparation returns the session to active", async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-close-failure-");
  const vaultManager = new VaultManager(directory);
  vaultManager.init();
  const session = new VaultSession({
    httpIngress: { disableSensitive() {}, enableSensitive() {} },
    logger: { clearEncryptionKey() {}, setEncryptionKey() {} },
    recoveryStore: null,
    settingsProvider: () => ({ autoLockEnabled: false, diskSyncIntervalMs: 0 }),
    vaultManager,
  });
  await session.open({
    credential: PASSWORD,
    method: "setup",
    reason: "setup",
  });
  const { prepareClose } = vaultManager;
  vaultManager.prepareClose = () => {
    const error = new Error("prepare failed");
    error.code = "VAULT_LEGACY_DIVERGENCE";
    throw error;
  };

  await assert.rejects(session.close({ reason: "manual" }), {
    code: "VAULT_LEGACY_DIVERGENCE",
  });
  assert.equal(session.snapshot().state, "active");
  vaultManager.prepareClose = prepareClose;
  const closed = await session.close({ reason: "manual" });
  assert.equal(closed.outcome, "closed");
});

test("a password change keeps existing access logs readable", async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-log-rotation-");
  const vaultManager = new VaultManager(directory);
  vaultManager.init();
  const logger = new Logger(path.join(directory, "logs.enc"));
  const session = new VaultSession({
    httpIngress: { disableSensitive() {}, enableSensitive() {} },
    logger,
    recoveryStore: null,
    settingsProvider: () => ({ autoLockEnabled: false, diskSyncIntervalMs: 0 }),
    vaultManager,
  });
  await session.open({
    credential: PASSWORD,
    method: "setup",
    reason: "setup",
  });
  logger.logApp("before key rotation");
  await session.withActiveSession(({ security }) =>
    security.changePassword(PASSWORD, "replacement-password")
  );
  logger.logApp("after key rotation");

  const reader = new Logger(path.join(directory, "logs.enc"));
  const systemKey = vaultManager.copySystemKey();
  reader.setEncryptionKey(systemKey);
  assert.deepEqual(
    reader.getLogs().map((entry) => entry.message),
    ["before key rotation", "after key rotation"]
  );
  systemKey.fill(0);
  await session.close({ reason: "manual" });
});
