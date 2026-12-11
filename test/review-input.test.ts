import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import ProjectConfigurationCoordinator = require("../src/modules/project-configuration-coordinator");
import { loadReviewInputText } from "../src/modules/review-input";

const VaultManager = require("../src/modules/vault-manager");
const VaultRecoveryStore = require("../src/modules/vault-recovery-store");
const VaultSession = require("../src/modules/vault-session");

const MAX_INPUT_BYTES = 1024 * 1024;

const file = (filePath: string) =>
  loadReviewInputText({ filePath, source: "file" });

const temporaryDirectory = (t: { after: (callback: () => void) => void }) => {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), "keyharbor-review-input-")
  );
  t.after(() => fs.rmSync(directory, { force: true, recursive: true }));
  return directory;
};

test("review input loading reports one reason per failure for text and files", async (t) => {
  const directory = temporaryDirectory(t);
  const write = (name: string, content: string | Buffer) => {
    const filePath = path.join(directory, name);
    fs.writeFileSync(filePath, content);
    return filePath;
  };
  assert.deepEqual(await file(write("valid.env", "A=1\n")), {
    content: "A=1\n",
    success: true,
  });
  assert.deepEqual(await file(write("binary.env", Buffer.from([0xff]))), {
    reason: "INVALID_UTF8",
    success: false,
  });
  assert.deepEqual(
    await file(write("large.env", Buffer.alloc(MAX_INPUT_BYTES + 1, 0x41))),
    { reason: "INPUT_TOO_LARGE", success: false }
  );
  assert.deepEqual(await file(directory), {
    reason: "INVALID_FILE",
    success: false,
  });
  assert.deepEqual(await file(path.join(directory, "missing.env")), {
    reason: "FILE_READ_FAILED",
    success: false,
  });
  assert.deepEqual(await file(""), { reason: "INVALID_INPUT", success: false });
  assert.deepEqual(
    await loadReviewInputText({
      content: "A".repeat(MAX_INPUT_BYTES + 1),
      source: "text",
    }),
    { reason: "INPUT_TOO_LARGE", success: false }
  );
  assert.deepEqual(await loadReviewInputText({ content: 1, source: "text" }), {
    reason: "INVALID_INPUT",
    success: false,
  });
});

test("configuration templates with invalid UTF-8 report the dedicated code", async (t) => {
  const directory = temporaryDirectory(t);
  const recoveryStore = new VaultRecoveryStore(
    path.join(directory, "recovery")
  );
  const vaultManager = new VaultManager(directory, { recoveryStore });
  vaultManager.init();
  const session = new VaultSession({
    httpIngress: { disableSensitive() {}, enableSensitive() {} },
    logger: { clearEncryptionKey() {}, setEncryptionKey() {} },
    recoveryStore,
    settingsProvider: () => ({ autoLockEnabled: false, diskSyncIntervalMs: 0 }),
    vaultManager,
  });
  await session.open({
    credential: "review-input-password",
    method: "setup",
    reason: "setup",
  });
  t.after(() => session.close({ reason: "manual" }));
  const target = await session.withActiveSession(({ activeVault }) => {
    activeVault.createProject("service");
    return activeVault.resolveEnvironmentTarget({ projectName: "service" });
  });
  const filePath = path.join(directory, "template.env");
  fs.writeFileSync(filePath, Buffer.from([0x41, 0x3d, 0xc3, 0x28]));
  const coordinator = new ProjectConfigurationCoordinator({ session });
  const result = await coordinator.preview(target, {
    filePath,
    source: "file",
  });
  assert.deepEqual(result, {
    code: "CONFIGURATION_INVALID_UTF8",
    error: "Template file must contain valid UTF-8 text.",
    success: false,
  });
});
