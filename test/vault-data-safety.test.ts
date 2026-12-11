const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const CryptoUtil = require("../src/modules/crypto");
const Logger = require("../src/modules/logger");
const Vault = require("../src/modules/vault");

const PASSWORD = "vault-data-safety-password";
const PROTOTYPE_KEYS = [
  "toString",
  "constructor",
  "__proto__",
  "hasOwnProperty",
];

const sorted = (values: readonly string[]): string[] => {
  const copy = [...values];
  copy.sort();
  return copy;
};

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

test("Object.prototype member names stay ordinary keys across save and reload", async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-prototype-keys-");
  const vault = new Vault(directory);
  await vault.setup(PASSWORD);
  vault.createProject("application");
  const target = vault.resolveEnvironmentTarget({ projectName: "application" });
  for (const key of PROTOTYPE_KEYS) {
    vault.setSecret(target, key, `first-${key}`);
  }
  stopAutoSave(vault);
  await vault.saveNow();

  // After the save round trip, updating each key must record its real previous value.
  for (const key of PROTOTYPE_KEYS) {
    vault.setSecret(target, key, `second-${key}`);
  }
  for (const name of PROTOTYPE_KEYS) {
    vault.createProject(name);
  }
  stopAutoSave(vault);
  await vault.saveNow();
  vault.seal();

  const reopened = new Vault(directory);
  await reopened.unlock(PASSWORD);
  const reopenedTarget = reopened.resolveEnvironmentTarget({
    projectName: "application",
  });
  assert.deepEqual(
    sorted(Object.keys(reopened.getSecrets(reopenedTarget))),
    sorted(PROTOTYPE_KEYS)
  );
  for (const key of PROTOTYPE_KEYS) {
    const history = reopened.getSecretHistory(reopenedTarget, key);
    assert.equal(history.current.value, `second-${key}`);
    assert.deepEqual(
      history.history.map((entry) => entry.value),
      [`first-${key}`]
    );
  }
  assert.deepEqual(
    sorted(reopened.getProjects().map((project) => project.name)),
    sorted(["application", ...PROTOTYPE_KEYS])
  );
  assert.equal(Object.getPrototypeOf(reopened.data.projects), null);
  reopened.seal();
});

test("an unknown key never resolves to an inherited member", async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-inherited-keys-");
  const vault = new Vault(directory);
  await vault.setup(PASSWORD);
  vault.createProject("application");
  stopAutoSave(vault);
  await vault.saveNow();
  const target = vault.resolveEnvironmentTarget({ projectName: "application" });

  assert.throws(() => vault.getSecret(target, "toString"), /does not exist/u);
  assert.throws(() => vault.deleteProject("constructor"), /does not exist/u);
  assert.throws(
    () => vault.resolveEnvironmentTarget({ projectName: "hasOwnProperty" }),
    /does not exist/u
  );
  vault.createProject("constructor");
  stopAutoSave(vault);
  vault.seal();
});

test("prepareForClose reports legacy divergence as a failed status", async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-close-divergence-");
  const vault = new Vault(directory, { vaultId: "system" });
  await vault.setup(PASSWORD);
  vault.data.legacySourceFingerprint = { salt: "changed", vault: "changed" };

  const result = await vault.prepareForClose();
  assert.deepEqual(result, {
    code: "VAULT_LEGACY_DIVERGENCE",
    status: "failed",
    vaultId: "system",
  });
  vault.seal();
});

test("changePassword zeroes the replaced key and keeps the Vault usable", async (t) => {
  const directory = temporaryDirectory(t, "keyharbor-password-zeroing-");
  const vault = new Vault(directory);
  await vault.setup(PASSWORD);
  const previousKey = vault.key;
  await vault.changePassword(PASSWORD, "replacement-password");

  assert.notEqual(vault.key, previousKey);
  assert.ok(previousKey.equals(Buffer.alloc(previousKey.length)));
  assert.equal(vault.verifyPassword("replacement-password"), true);
  vault.seal();

  const reopened = new Vault(directory);
  await reopened.unlock("replacement-password");
  reopened.seal();
});

test("decrypt rejects truncated payloads and short authentication tags", () => {
  const key = crypto.randomBytes(32);
  const encrypted = CryptoUtil.encrypt("payload", key);
  assert.equal(CryptoUtil.decrypt(encrypted, key), "payload");
  assert.throws(
    () => CryptoUtil.decrypt(encrypted.subarray(0, 20), key),
    /too short/u
  );

  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: 4,
  });
  const ciphertext = Buffer.concat([cipher.update("payload"), cipher.final()]);
  const shortTag = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
  assert.throws(() => CryptoUtil.decrypt(shortTag, key));
});

test("logger never overwrites a log file it cannot read", (t) => {
  const directory = temporaryDirectory(t, "keyharbor-logger-unreadable-");
  const logPath = path.join(directory, "logs.enc");
  const original = new Logger(logPath);
  original.setEncryptionKey(crypto.randomBytes(32));
  original.logApp("first entry");
  const bytes = fs.readFileSync(logPath);

  const mismatched = new Logger(logPath);
  mismatched.setEncryptionKey(crypto.randomBytes(32));
  const { error } = console;
  console.error = () => {
    // Expected diagnostics for the unreadable file are not under test.
  };
  try {
    mismatched.logApp("second entry");
    assert.deepEqual(mismatched.getLogs(), []);
  } finally {
    console.error = error;
  }
  assert.deepEqual(fs.readFileSync(logPath), bytes);
  assert.deepEqual(
    original.getLogs().map((entry) => entry.message),
    ["first entry"]
  );
});

test("logger key rotation re-encrypts existing entries", (t) => {
  const directory = temporaryDirectory(t, "keyharbor-logger-rotation-");
  const logPath = path.join(directory, "logs.enc");
  const logger = new Logger(logPath);
  logger.setEncryptionKey(crypto.randomBytes(32));
  logger.logApp("before rotation");
  const nextKey = crypto.randomBytes(32);
  logger.rotateEncryptionKey(nextKey);
  logger.logApp("after rotation");

  const reader = new Logger(logPath);
  reader.setEncryptionKey(Buffer.from(nextKey));
  assert.deepEqual(
    reader.getLogs().map((entry) => entry.message),
    ["before rotation", "after rotation"]
  );
});

test("logger masks only the value that follows a password label", () => {
  const logger = new Logger(path.join(os.tmpdir(), "unused-logs.enc"));
  assert.equal(
    logger._maskSensitiveInfo("password=ss next"),
    "password=*** next"
  );
  assert.equal(logger._maskSensitiveInfo("Password: hunter2"), "Password: ***");
});
