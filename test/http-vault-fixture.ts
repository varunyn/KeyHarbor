import type { TestContext } from "node:test";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const HttpServer = require("../src/modules/http-server");
const VaultManager = require("../src/modules/vault-manager");
const VaultRecoveryStore = require("../src/modules/vault-recovery-store");
const VaultSession = require("../src/modules/vault-session");

const PASSWORD = "http-admission-integration-password";
const noop = () => null;

/** Real temporary encrypted Vault plus a real VaultSession, driven only through the public HTTP dispatcher. */
export const setupHttpVault = async (t: TestContext) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "keyharbor-http-admission-")
  );
  t.after(() => fs.rmSync(directory, { force: true, recursive: true }));
  const recoveryStore = new VaultRecoveryStore(
    path.join(directory, "recovery")
  );
  const vaultManager = new VaultManager(directory, { recoveryStore });
  vaultManager.init();
  const session = new VaultSession({
    httpIngress: { disableSensitive: noop, enableSensitive: noop },
    logger: { clearEncryptionKey: noop, setEncryptionKey: noop },
    recoveryStore,
    settingsProvider: () => ({ autoLockEnabled: false, diskSyncIntervalMs: 0 }),
    vaultManager,
  });
  t.after(async () => {
    try {
      await session.close({ reason: "manual" });
    } catch {
      // Some fixtures explicitly close the session before cleanup.
    }
  });
  await session.open({
    credential: PASSWORD,
    method: "setup",
    reason: "setup",
  });
  const vault = vaultManager.systemVault;
  vault.createProject("application");
  const defaultTarget = vault.resolveEnvironmentTarget({
    projectName: "application",
  });
  const dev = vault.createEnvironment("application", "dev");
  const prod = vault.createEnvironment("application", "prod");
  const devTarget = { environmentId: dev.id, projectName: "application" };
  const prodTarget = { environmentId: prod.id, projectName: "application" };
  vault.setSecret(defaultTarget, "TOKEN", "synthetic-default");
  vault.setSecret(devTarget, "TOKEN", "synthetic-dev");
  vault.setSecret(prodTarget, "TOKEN", "synthetic-prod");
  await vault.saveNow();

  const server = new HttpServer(vaultManager, null, session);

  return {
    defaultTarget,
    dev,
    devTarget,
    directory,
    prod,
    prodTarget,
    server,
    session,
    vault,
    vaultManager,
  };
};
