import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import envTextParser = require("../src/modules/env-text-parser");
import {
  registerProjectTransferIpc,
  writeExportFile,
} from "../src/modules/project-transfer-ipc";
import VaultManager = require("../src/modules/vault-manager");
import VaultRecoveryStore = require("../src/modules/vault-recovery-store");
import VaultSession = require("../src/modules/vault-session");

const password = "project-transfer-ipc-test-password";
const directory = fs.mkdtempSync(
  path.join(os.tmpdir(), "keyharbor-project-transfer-")
);
const recoveryStore = new VaultRecoveryStore(path.join(directory, "recovery"));
const vaultManager = new VaultManager(directory, { recoveryStore });
const session = new VaultSession({
  httpIngress: { disableSensitive() {}, enableSensitive() {} },
  logger: {
    clearEncryptionKey() {},
    logAccess: () => {},
    logApp: () => {},
    setEncryptionKey() {},
  },
  recoveryStore,
  settingsProvider: () => ({ autoLockEnabled: false, diskSyncIntervalMs: 0 }),
  vaultManager,
});

const handlers = new Map<
  string,
  (_event: unknown, ...args: unknown[]) => unknown
>();

interface SaveDialogResult {
  canceled: boolean;
  filePath?: string;
}

let saveDialogResult: SaveDialogResult = {
  canceled: false,
  filePath: "",
};

before(async () => {
  vaultManager.init();
  await session.open({
    credential: password,
    method: "setup",
    reason: "setup",
  });
  await session.withActiveSession(({ activeVault }) => {
    activeVault.createProject("service-app");
    const target = activeVault.resolveEnvironmentTarget({
      projectName: "service-app",
    });
    activeVault.setSecret(target, "DB_HOST", "localhost");
    activeVault.setSecret(target, "DB_PASS", "secret-p@ss");
  });
  registerProjectTransferIpc({
    dialog: {
      showSaveDialog: () => Promise.resolve(saveDialogResult),
    },
    getWindow: () => ({}),
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    logger: {
      logAccess: () => {},
      logApp: () => {},
    },
    session,
    vaultManager,
  });
});

after(async () => {
  await session.close({ reason: "manual" });
  fs.rmSync(directory, { force: true, recursive: true });
});

const invoke = <T>(name: string, ...args: unknown[]): Promise<T> => {
  const handler = handlers.get(name);
  assert.ok(handler, `production IPC handler ${name} is registered`);
  return handler({}, ...args) as Promise<T>;
};

test("Project transfer IPC handles export and backup with validation and save dialogs", async () => {
  const target = await session.withActiveSession(({ activeVault }) =>
    activeVault.resolveEnvironmentTarget({ projectName: "service-app" })
  );

  // 1. Target validation
  const invalidTarget = await invoke<{ error: string; success: boolean }>(
    "secrets:export",
    null
  );
  assert.equal(invalidTarget.success, false);
  assert.equal(invalidTarget.error, "A Project and Environment are required");

  // 2. Unsupported export mode
  const unsupportedMode = await invoke<{
    code: string;
    error: string;
    success: boolean;
  }>("secrets:export", target, "invalid-mode");
  assert.equal(unsupportedMode.success, false);
  assert.equal(unsupportedMode.code, "EXPORT_MODE_UNSUPPORTED");

  // 3. Canceled export dialog
  saveDialogResult = { canceled: true };
  const canceledExport = await invoke<{
    cancelled: boolean;
    success: boolean;
  }>("secrets:export", target, "example");
  assert.equal(canceledExport.success, false);
  assert.equal(canceledExport.cancelled, true);

  // 4. Successful export in example mode
  const exampleExportPath = path.join(directory, "service-app.env.example");
  saveDialogResult = { canceled: false, filePath: exampleExportPath };
  const exampleResult = await invoke<{ path: string; success: boolean }>(
    "secrets:export",
    target,
    "example"
  );
  assert.equal(exampleResult.success, true);
  assert.equal(exampleResult.path, exampleExportPath);
  const exampleContent = fs.readFileSync(exampleExportPath, "utf-8");
  assert.ok(exampleContent.includes("DB_HOST="));
  assert.ok(exampleContent.includes("DB_PASS="));

  // 5. Successful export in raw mode (with password)
  const rawExportPath = path.join(directory, "service-app.env");
  saveDialogResult = { canceled: false, filePath: rawExportPath };
  const rawResult = await invoke<{ path: string; success: boolean }>(
    "secrets:export",
    target,
    "raw",
    { password }
  );
  assert.equal(rawResult.success, true);
  const rawContent = fs.readFileSync(rawExportPath, "utf-8");
  assert.ok(rawContent.includes('DB_HOST="localhost"'));
  assert.ok(rawContent.includes('DB_PASS="secret-p@ss"'));

  // 6. Backup: project required
  const invalidBackup = await invoke<{ error: string; success: boolean }>(
    "projects:backup",
    ""
  );
  assert.equal(invalidBackup.success, false);
  assert.equal(invalidBackup.error, "A Project is required");

  // 7. Successful backup export
  const backupExportPath = path.join(directory, "service-app.lkvb");
  saveDialogResult = { canceled: false, filePath: backupExportPath };
  const backupResult = await invoke<{ path: string; success: boolean }>(
    "projects:backup",
    "service-app"
  );
  assert.equal(backupResult.success, true);
  assert.equal(backupResult.path, backupExportPath);
  assert.ok(fs.existsSync(backupExportPath));
  assert.ok(fs.statSync(backupExportPath).size > 0);
});

test("raw exports use Vault Secret keys that the .env parser imports unchanged", async () => {
  const values = {
    "1PASSWORD": "starts-with-digit",
    "my-token": 'quote " and backslash \\ and # hash',
    "stripe.key": "line one\nline two\r\nline three",
  };
  const target = await session.withActiveSession(({ activeVault }) => {
    activeVault.createProject("round-trip");
    const created = activeVault.resolveEnvironmentTarget({
      projectName: "round-trip",
    });
    for (const [key, value] of Object.entries(values)) {
      activeVault.setSecret(created, key, value);
    }
    return created;
  });
  const exportPath = path.join(directory, "round-trip.env");
  saveDialogResult = { canceled: false, filePath: exportPath };
  const result = await invoke<{ success: boolean }>(
    "secrets:export",
    target,
    "raw",
    { password }
  );
  assert.equal(result.success, true);
  const parsed = envTextParser.parseEnvironmentText(
    fs.readFileSync(exportPath, "utf-8")
  );
  assert.deepEqual(parsed.diagnostics, []);
  assert.deepEqual(
    Object.fromEntries(
      parsed.assignments.map(({ key, value }) => [key, value])
    ),
    values
  );
});

test("export files are owner-only, including files that already existed", (t) => {
  if (process.platform === "win32") {
    t.skip("POSIX permissions are not available on Windows");
    return;
  }
  const created = path.join(directory, "new-export.env");
  writeExportFile(created, "A=1");
  assert.equal(fs.statSync(created).mode % 0o1000, 0o600);
  const existing = path.join(directory, "existing-export.env");
  fs.writeFileSync(existing, "old", { mode: 0o644 });
  fs.chmodSync(existing, 0o644);
  writeExportFile(existing, "B=2");
  assert.equal(fs.statSync(existing).mode % 0o1000, 0o600);
  assert.equal(fs.readFileSync(existing, "utf-8"), "B=2");
});
