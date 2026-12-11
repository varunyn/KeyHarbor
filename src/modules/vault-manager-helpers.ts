import crypto from "node:crypto";
import fs from "node:fs";

import type { ManagerConfig } from "./vault-manager-types.js";
import type Vault = require("./vault");

const VAULTS_CONFIG_FILE = "vaults.enc";
const INVALID_NAME_CHARS = /[/\\*?"<>|]/u;
const SYSTEM_VAULT_ID = "system";
const SYSTEM_VAULT_NAME = "System";

// Preserve null construction/closed-session fields while the active facade retains its existing types.
// eslint-disable-next-line @typescript-eslint/no-non-null-assertion
const CLOSED_SYSTEM_VAULT: Vault = null!;
// eslint-disable-next-line @typescript-eslint/no-non-null-assertion
const CLOSED_CONFIG: ManagerConfig = null!;

const publishImmutableBackup = (targetPath: string, bytes: Buffer): boolean => {
  if (fs.existsSync(targetPath)) {
    return false;
  }
  const temporaryPath = `${targetPath}.${process.pid}.${crypto.randomBytes(8).toString("hex")}.tmp`;
  fs.writeFileSync(temporaryPath, bytes, { flag: "wx", mode: 0o600 });
  try {
    fs.linkSync(temporaryPath, targetPath);
    return true;
  } finally {
    fs.unlinkSync(temporaryPath);
  }
};

const validateVaultName = (name: unknown): void => {
  if (!name || typeof name !== "string" || !name.trim()) {
    throw new Error("Vault name cannot be empty");
  }
  if (INVALID_NAME_CHARS.test(name)) {
    throw new Error(
      'Vault name contains invalid characters (/, \\, *, ?, ", <, >, |)'
    );
  }
  if (name.trim().length > 100) {
    throw new Error("Vault name is too long (max 100 characters)");
  }
  // The System Vault owns this name; a user Vault with it could not be reached by name.
  if (name.trim().toLowerCase() === SYSTEM_VAULT_NAME.toLowerCase()) {
    const error = new Error(`Vault name '${SYSTEM_VAULT_NAME}' is reserved`);
    error.code = "VAULT_NAME_RESERVED";
    throw error;
  }
};

export {
  CLOSED_CONFIG,
  CLOSED_SYSTEM_VAULT,
  INVALID_NAME_CHARS,
  publishImmutableBackup,
  SYSTEM_VAULT_ID,
  SYSTEM_VAULT_NAME,
  validateVaultName,
  VAULTS_CONFIG_FILE,
};
