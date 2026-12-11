import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import CryptoUtil = require("./crypto");
import {
  fingerprintFile,
  isObjectRecord,
  isString,
  sha256Hex,
  syncDirectoryBestEffortSync,
  writeFileDurablySync,
} from "./vault-helpers.js";
import type { KeyRotationParticipant } from "./vault-key-rotation.js";
import { publishImmutableBackup } from "./vault-manager-helpers.js";
import type {
  ConfigSaveResult,
  ManagerConfig,
  RecoveryPayload,
  VaultManagerHost,
} from "./vault-manager-types.js";

const markConfigDirty = (manager: VaultManagerHost): void => {
  manager.configCurrentRevision += 1;
};

const assertLegacyConfigUnchanged = (
  manager: VaultManagerHost,
  config: ManagerConfig = manager.vaultsConfig
): void => {
  if (
    fingerprintFile(manager.legacyConfigPath) !== config.legacySourceFingerprint
  ) {
    const error = new Error(
      "Legacy Vault configuration changed after Environment migration; resolve legacy divergence before continuing"
    );
    error.code = "VAULT_CONFIG_LEGACY_DIVERGENCE";
    throw error;
  }
};

type LegacyManagerConfig = Omit<
  ManagerConfig,
  "managerFormatVersion" | "legacySourceFingerprint"
>;

function validateVaultsConfig(
  config: unknown,
  legacy: true
): asserts config is LegacyManagerConfig;
function validateVaultsConfig(
  config: unknown,
  legacy?: false
): asserts config is ManagerConfig;
function validateVaultsConfig(config: unknown, legacy = false): void {
  if (
    !isObjectRecord(config) ||
    config.version !== 1 ||
    !Array.isArray(config.otherVaults)
  ) {
    throw new Error("Invalid Vault configuration");
  }
  if (
    !legacy &&
    (config.managerFormatVersion !== 2 ||
      !isString(config.legacySourceFingerprint))
  ) {
    throw new Error("Invalid Vault configuration format");
  }
  const allowedConfigFields = legacy
    ? new Set(["version", "systemVaultInstanceId", "otherVaults"])
    : new Set([
        "version",
        "managerFormatVersion",
        "systemVaultInstanceId",
        "otherVaults",
        "legacySourceFingerprint",
      ]);
  if (Object.keys(config).some((field) => !allowedConfigFields.has(field))) {
    throw new Error("Invalid Vault configuration fields");
  }
  if (
    config.systemVaultInstanceId !== undefined &&
    config.systemVaultInstanceId !== null &&
    (!isString(config.systemVaultInstanceId) ||
      !/^[a-f0-9]{64}$/iu.test(config.systemVaultInstanceId))
  ) {
    throw new Error("Invalid system Vault instance identity");
  }
  const ids = new Set();
  const paths = new Set();
  const validateVaultEntry = (entry: unknown): void => {
    if (
      !isObjectRecord(entry) ||
      !isString(entry.id) ||
      !isString(entry.name) ||
      !isString(entry.path)
    ) {
      throw new Error("Invalid Vault configuration entry");
    }
    const allowedEntryFields = new Set([
      "id",
      "name",
      "path",
      "encryptionKey",
      "vaultInstanceId",
      "createdAt",
    ]);
    if (Object.keys(entry).some((field) => !allowedEntryFields.has(field))) {
      throw new Error("Invalid Vault configuration entry fields");
    }
    if (!/^[a-f0-9]{64}$/iu.test(String(entry.encryptionKey || ""))) {
      throw new Error("Invalid Vault configuration key");
    }
    if (
      entry.vaultInstanceId !== undefined &&
      !/^[a-f0-9]{64}$/iu.test(String(entry.vaultInstanceId || ""))
    ) {
      throw new Error("Invalid Vault instance identity");
    }
    if (ids.has(entry.id) || paths.has(entry.path)) {
      throw new Error("Duplicate Vault configuration entry");
    }
    ids.add(entry.id);
    paths.add(entry.path);
  };
  for (const entry of config.otherVaults) {
    validateVaultEntry(entry);
  }
}

const defaultVaultsConfig = (manager: VaultManagerHost): ManagerConfig =>
  // Preserve field order in existing serialized, fingerprinted, or encrypted records.
  // eslint-disable-next-line sort-keys
  ({
    version: 1 as const,
    managerFormatVersion: 2,
    systemVaultInstanceId: manager.systemVault?.getVaultInstanceId?.() || null,
    otherVaults: [],
    legacySourceFingerprint: fingerprintFile(manager.legacyConfigPath),
  });

const normalizeRecoveredVaultsConfig = (
  manager: VaultManagerHost,
  config: RecoveryPayload | undefined
): ManagerConfig => {
  if (config?.managerFormatVersion === 2) {
    validateVaultsConfig(config);
    return config;
  }
  validateVaultsConfig(config, true);
  const legacyBytes = fs.existsSync(manager.legacyConfigPath)
    ? fs.readFileSync(manager.legacyConfigPath)
    : null;
  if (legacyBytes) {
    publishImmutableBackup(
      path.join(manager.keyharborDir, "vaults-v1-pre-environments.enc"),
      legacyBytes
    );
  }
  // Preserve field order in existing serialized, fingerprinted, or encrypted records.
  // eslint-disable-next-line sort-keys
  const normalized = {
    ...config,
    managerFormatVersion: 2,
    legacySourceFingerprint: legacyBytes ? sha256Hex(legacyBytes) : "missing",
  };
  validateVaultsConfig(normalized);
  return normalized;
};

// Checks every save precondition and encrypts the configuration without writing
// it, using the system Vault key unless a replacement key is supplied.
const encryptConfigForSave = (
  manager: VaultManagerHost,
  replacementKey?: Buffer
): Buffer => {
  if (
    !manager.systemVault ||
    manager.systemVault.isLocked ||
    !manager.systemVault.key
  ) {
    console.error(
      "VaultManager: cannot save config while the system vault is locked"
    );
    const error = new Error(
      "VaultManager: cannot save config while the system vault is locked"
    );
    error.code = "VAULT_CONFIG_LOCKED";
    throw error;
  }

  if (!manager.vaultsConfig) {
    manager.vaultsConfig = defaultVaultsConfig(manager);
  }

  validateVaultsConfig(manager.vaultsConfig);
  assertLegacyConfigUnchanged(manager);
  fs.mkdirSync(manager.keyharborDir, { recursive: true });
  const currentConfigHashValue = fingerprintFile(manager.configPath);
  if (
    (manager._configDiskHash !== null &&
      currentConfigHashValue !== manager._configDiskHash) ||
    (manager._configDiskHash === null && currentConfigHashValue !== "missing")
  ) {
    const error = new Error("Vault configuration changed externally");
    error.code = "VAULT_CONFIG_EXTERNAL_CHANGE";
    throw error;
  }
  return CryptoUtil.encryptJson(
    manager.vaultsConfig,
    replacementKey ?? manager.systemVault.key
  );
};

const markConfigPersisted = (
  manager: VaultManagerHost,
  encrypted: Buffer
): ConfigSaveResult => {
  manager._configDiskHash = sha256Hex(encrypted);
  manager.configPersistedRevision = manager.configCurrentRevision;
  return {
    revision: manager.configPersistedRevision,
    status: "persisted",
  };
};

const saveConfig = (manager: VaultManagerHost): ConfigSaveResult => {
  const encrypted = encryptConfigForSave(manager);
  const temporaryPath = `${manager.configPath}.${process.pid}.${crypto.randomBytes(8).toString("hex")}.tmp`;
  try {
    writeFileDurablySync(temporaryPath, encrypted);
    if (manager._configDiskHash === null) {
      fs.linkSync(temporaryPath, manager.configPath);
      fs.unlinkSync(temporaryPath);
    } else {
      fs.renameSync(temporaryPath, manager.configPath);
    }
    syncDirectoryBestEffortSync(manager.keyharborDir);
    return markConfigPersisted(manager, encrypted);
  } catch (error) {
    try {
      fs.unlinkSync(temporaryPath);
    } catch {
      // Best-effort cleanup or recovery probing must preserve the primary result.
    }
    throw error;
  }
};

// Re-encrypts the configuration, which holds secondary Vault keys, with the
// system Vault in one password-change transaction.
const createConfigKeyRotation = (
  manager: VaultManagerHost
): KeyRotationParticipant => {
  let encrypted: Buffer | null = null;
  return {
    commit: () => {
      if (encrypted) {
        markConfigPersisted(manager, encrypted);
      }
    },
    prepare: (nextKey) => {
      encrypted = encryptConfigForSave(manager, nextKey);
      return [{ nextBytes: encrypted, target: manager.configPath }];
    },
  };
};

const loadVaultsConfig = (manager: VaultManagerHost, key: Buffer): void => {
  if (!fs.existsSync(manager.configPath)) {
    if (fs.existsSync(manager.legacyConfigPath)) {
      const legacyBytes = fs.readFileSync(manager.legacyConfigPath);
      try {
        const parsed = CryptoUtil.decryptJson(legacyBytes, key);
        validateVaultsConfig(parsed, true);
        publishImmutableBackup(
          path.join(manager.keyharborDir, "vaults-v1-pre-environments.enc"),
          legacyBytes
        );
        // Preserve field order in existing serialized, fingerprinted, or encrypted records.
        // eslint-disable-next-line sort-keys
        manager.vaultsConfig = {
          ...parsed,
          managerFormatVersion: 2,
          legacySourceFingerprint: sha256Hex(legacyBytes),
        };
      } catch (error) {
        const configError = new Error(
          "Legacy Vault configuration is corrupt or unreadable"
        );
        configError.code = "VAULT_SESSION_CONFIG_INVALID";
        configError.cause = error;
        throw configError;
      }
    } else {
      manager.vaultsConfig = defaultVaultsConfig(manager);
    }
    manager._configDiskHash = null;
    manager.configCurrentRevision = 1;
    manager.configPersistedRevision = 0;
    saveConfig(manager);
    return;
  }
  try {
    const data = fs.readFileSync(manager.configPath);
    const parsed = CryptoUtil.decryptJson(data, key);
    validateVaultsConfig(parsed);
    assertLegacyConfigUnchanged(manager, parsed);
    manager.vaultsConfig = parsed;
    manager._configDiskHash = sha256Hex(data);
    manager.configCurrentRevision = 0;
    manager.configPersistedRevision = 0;
  } catch (error) {
    const configError = new Error(
      "Vault configuration is corrupt or unreadable"
    );
    configError.code = "VAULT_SESSION_CONFIG_INVALID";
    configError.cause = error;
    throw configError;
  }
};

export {
  assertLegacyConfigUnchanged,
  createConfigKeyRotation,
  defaultVaultsConfig,
  loadVaultsConfig,
  markConfigDirty,
  normalizeRecoveredVaultsConfig,
  saveConfig,
  validateVaultsConfig,
};
