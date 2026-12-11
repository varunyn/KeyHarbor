import crypto from "node:crypto";
import fs from "node:fs";

import type {
  SecretHistoryEntry,
  SecretRecord,
  VaultBoundaryRecord,
  VaultBoundaryValue,
  VaultData,
  VaultDictionary,
} from "./vault-types";

// Vault dictionaries use user-selected keys; strict deletion must still throw on frozen records.
export const deleteRecordKey = (
  record: VaultDictionary,
  key: string
): boolean =>
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
  delete record[key];

export const isSafeInteger = (
  value: VaultBoundaryValue | number | null | undefined
): value is number => Number.isSafeInteger(value);

export const isString = (
  value: VaultBoundaryValue | SecretRecord
): value is string => typeof value === "string";

export const requireVaultKey = (key: Buffer | null): Buffer => {
  if (!Buffer.isBuffer(key)) {
    throw new TypeError("Vault is locked");
  }
  return key;
};

export const isObjectRecord = <T>(value: T): value is T & VaultBoundaryRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isSecretHistoryEntry = (
  entry: VaultBoundaryValue
): entry is SecretHistoryEntry =>
  isObjectRecord(entry) && isString(entry.value);

export const isFunction = (
  value: VaultBoundaryValue | ((...args: never[]) => void)
): value is (...args: never[]) => void => typeof value === "function";

export const readStringOrNull = (value: VaultBoundaryValue): string | null =>
  isString(value) ? value : null;

export const getOwn = <T>(
  record: Readonly<Record<string, T>> | null | undefined,
  key: string
): T | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined;

// Define instead of assign so a "__proto__" key stays an own data property.
export const setOwn = <T>(
  record: Record<string, T>,
  key: string,
  value: T
): void => {
  Object.defineProperty(record, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
};

const restoreNullPrototypes = (
  source: VaultBoundaryValue,
  copy: VaultBoundaryValue
): VaultBoundaryValue => {
  if (Array.isArray(copy)) {
    const sourceEntries: readonly VaultBoundaryValue[] = Array.isArray(source)
      ? source
      : [];
    return copy.map((entry, index) =>
      restoreNullPrototypes(sourceEntries[index], entry)
    );
  }
  if (!isObjectRecord(copy)) {
    return copy;
  }
  const sourceRecord = isObjectRecord(source) ? source : null;
  const target: VaultBoundaryRecord =
    sourceRecord !== null && Object.getPrototypeOf(sourceRecord) === null
      ? Object.create(null)
      : {};
  for (const [key, entry] of Object.entries(copy)) {
    setOwn(
      target,
      key,
      restoreNullPrototypes(getOwn(sourceRecord, key), entry)
    );
  }
  return target;
};

// Copy through the persisted JSON format to retain its omission and coercion behavior,
// while keeping null-prototype dictionaries so user-chosen keys such as "toString"
// never resolve to Object.prototype members and "__proto__" survives as an own key.
export const copyJsonData = <T>(value: T): T => {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) {
    throw new TypeError("The JSON value cannot be serialized");
  }
  // SAFETY: JSON values parse to the boundary value union; source and copy share shape.
  return restoreNullPrototypes(
    value as VaultBoundaryValue,
    JSON.parse(serialized) as VaultBoundaryValue
  ) as T;
};

export const sha256Hex = (buffer: crypto.BinaryLike): string =>
  crypto.createHash("sha256").update(buffer).digest("hex");

// SHA-256 of a file's bytes, or a stable marker when it is missing or unreadable.
export const fingerprintFile = (filePath: string): string => {
  try {
    return sha256Hex(fs.readFileSync(filePath));
  } catch (error) {
    // SAFETY: Catch error is checked as an object record for ENOENT code before returning fallback.
    const err = error as VaultBoundaryValue;
    return isObjectRecord(err) && err.code === "ENOENT"
      ? "missing"
      : "unreadable";
  }
};

export const unsupportedVaultFormat = (message: string): Error => {
  const error = new Error(message);
  error.code = "VAULT_FORMAT_UNSUPPORTED";
  return error;
};

export function cloneVaultData(value: VaultData): VaultData;
export function cloneVaultData<T extends VaultBoundaryValue>(
  value: readonly T[]
): T[];
export function cloneVaultData<T extends VaultBoundaryValue>(value: T): T;
export function cloneVaultData(
  value: VaultBoundaryValue | VaultData
): VaultBoundaryValue | VaultData {
  if (Array.isArray(value)) {
    // SAFETY: Deep array cloning preserves element types.
    return value.map((entry) => cloneVaultData(entry)) as VaultBoundaryValue[];
  }
  if (!isObjectRecord(value)) {
    return value;
  }
  const copy: VaultBoundaryRecord = Object.create(
    Object.getPrototypeOf(value) === null ? null : Object.prototype
  );
  for (const [key, entry] of Object.entries(value)) {
    // SAFETY: Cloned property values conform to VaultBoundaryValue.
    Object.defineProperty(copy, key, {
      configurable: true,
      enumerable: true,
      value: cloneVaultData(entry as VaultBoundaryValue),
      writable: true,
    });
  }
  // SAFETY: Deep record cloning preserves object structure.
  return copy as VaultBoundaryRecord;
}

export const validateEnvironmentSecrets = (
  secrets: VaultBoundaryRecord
): void => {
  for (const [secretKey, secret] of Object.entries(secrets)) {
    if (!secretKey) {
      throw new Error("Invalid Vault secret key");
    }
    if (isString(secret)) {
      continue;
    }
    if (!isObjectRecord(secret) || !isString(secret.value)) {
      throw new Error("Invalid Vault secret record");
    }
    const record = secret;
    if (
      record.expiresAt !== undefined &&
      record.expiresAt !== null &&
      !isString(record.expiresAt)
    ) {
      throw new Error("Invalid Vault secret expiration");
    }
    if (record.description !== undefined && !isString(record.description)) {
      throw new Error("Invalid Vault secret description");
    }
    if (
      record.tags !== undefined &&
      (!Array.isArray(record.tags) || record.tags.some((tag) => !isString(tag)))
    ) {
      throw new Error("Invalid Vault secret tags");
    }
    if (
      record.history !== undefined &&
      (!Array.isArray(record.history) ||
        record.history.some((rawEntry) => {
          if (!isObjectRecord(rawEntry)) {
            return true;
          }
          const entry = rawEntry;
          return (
            !isString(entry.value) ||
            (entry.expiresAt !== undefined &&
              entry.expiresAt !== null &&
              !isString(entry.expiresAt)) ||
            (entry.description !== undefined && !isString(entry.description)) ||
            (entry.tags !== undefined &&
              (!Array.isArray(entry.tags) ||
                entry.tags.some((tag) => !isString(tag))))
          );
        }))
    ) {
      throw new Error("Invalid Vault secret history");
    }
  }
};

/** Writes a new private file and flushes it to stable storage before it is renamed into place. */
export const writeFileDurably = async (
  filePath: string,
  data: string | Uint8Array
): Promise<void> => {
  const handle = await fs.promises.open(filePath, "wx", 0o600);
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
};

/** Flushes a rename into the directory entry; platforms that cannot open directories skip it. */
export const syncDirectoryBestEffort = async (
  directory: string
): Promise<void> => {
  try {
    const handle = await fs.promises.open(directory, "r");
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch {
    // Windows cannot fsync directories; the file contents are already flushed.
  }
};

/** Synchronous variant of writeFileDurably for commit sections that must not yield. */
export const writeFileDurablySync = (
  filePath: string,
  data: string | Uint8Array
): void => {
  const fd = fs.openSync(filePath, "wx", 0o600);
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
};

/** Synchronous variant of syncDirectoryBestEffort. */
export const syncDirectoryBestEffortSync = (directory: string): void => {
  try {
    const fd = fs.openSync(directory, "r");
    try {
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    // Windows cannot fsync directories; the file contents are already flushed.
  }
};
