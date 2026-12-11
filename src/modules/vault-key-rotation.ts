import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  fingerprintFile,
  isObjectRecord,
  isString,
  sha256Hex,
  syncDirectoryBestEffortSync,
  writeFileDurablySync,
} from "./vault-helpers";
import type { VaultBoundaryValue } from "./vault-types";

/**
 * Crash-safe replacement of every file encrypted with the system key.
 *
 * A journal in the Vault directory names each target with the SHA-256 of its
 * previous and next bytes. It holds no keys, passwords, or plaintext. Staged
 * (".next") and backup (".prev") copies sit beside each target.
 *
 * - "prepared": staging, backups, and renames may be incomplete. Recovery
 *   restores every target that already holds its next bytes from its backup.
 * - "committed": every rename is durable. Recovery only completes cleanup.
 *
 * Atomically replacing the journal with its committed form is the commit point.
 */

export const KEY_ROTATION_JOURNAL_FILE = "password-change.journal";
export const PASSWORD_CHANGE_IN_PROGRESS = "VAULT_PASSWORD_CHANGE_IN_PROGRESS";
export const PASSWORD_CHANGE_RECOVERY_FAILED =
  "VAULT_PASSWORD_CHANGE_RECOVERY_FAILED";

const JOURNAL_FORMAT = "keyharbor-key-rotation";
const JOURNAL_VERSION = 1;
const MISSING = "missing";
const HASH_PATTERN = /^[a-f0-9]{64}$/u;
const ID_PATTERN = /^[a-f0-9]{16}$/u;

/** One file to replace, with its complete next contents. */
export interface FileReplacement {
  target: string;
  nextBytes: Buffer;
}

/** Another holder of system-key ciphertext that rotates with the Vault. */
export interface KeyRotationParticipant {
  /** Validates preconditions and returns replacements without changing any state. */
  prepare: (nextKey: Buffer) => FileReplacement[];
  /** Installs in-memory state once the files have committed; must not throw. */
  commit: (nextKey: Buffer) => void;
}

type JournalState = "prepared" | "committed";

interface JournalEntry {
  target: string;
  previousHash: string;
  nextHash: string;
}

interface Journal {
  id: string;
  state: JournalState;
  entries: JournalEntry[];
}

const stagedPath = (target: string, id: string): string =>
  `${target}.keyrotation-${id}.next`;

const backupPath = (target: string, id: string): string =>
  `${target}.keyrotation-${id}.prev`;

const journalPathFor = (directory: string): string =>
  path.join(directory, KEY_ROTATION_JOURNAL_FILE);

const recoveryError = (message: string, cause?: Error): Error => {
  const error = new Error(message, cause ? { cause } : undefined);
  error.code = PASSWORD_CHANGE_RECOVERY_FAILED;
  return error;
};

const readIfPresent = (filePath: string): Buffer | null => {
  try {
    return fs.readFileSync(filePath);
  } catch (error) {
    if (error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
};

const removeIfPresent = (filePath: string): void => {
  try {
    fs.unlinkSync(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
};

const syncTargetDirectories = (entries: readonly JournalEntry[]): void => {
  for (const directory of new Set(
    entries.map((entry) => path.dirname(entry.target))
  )) {
    syncDirectoryBestEffortSync(directory);
  }
};

// Publishes the journal through a durable temporary file so it is never torn.
const publishJournal = (
  journalPath: string,
  journal: Journal,
  { exclusive }: { exclusive: boolean }
): void => {
  const temporaryPath = `${journalPath}.${crypto.randomBytes(8).toString("hex")}.tmp`;
  writeFileDurablySync(
    temporaryPath,
    JSON.stringify({
      format: JOURNAL_FORMAT,
      version: JOURNAL_VERSION,
      ...journal,
    })
  );
  const removeTemporary = (): void => {
    try {
      removeIfPresent(temporaryPath);
    } catch {
      // A leftover temporary journal holds only hashes and paths.
    }
  };
  try {
    if (exclusive) {
      fs.linkSync(temporaryPath, journalPath);
    } else {
      fs.renameSync(temporaryPath, journalPath);
    }
  } catch (error) {
    removeTemporary();
    if (exclusive && error.code === "EEXIST") {
      const busy = new Error(
        "An interrupted password change must be recovered by unlocking again"
      );
      busy.code = PASSWORD_CHANGE_IN_PROGRESS;
      throw busy;
    }
    throw error;
  }
  // Nothing after the publish may throw: callers treat a return as durable.
  removeTemporary();
  syncDirectoryBestEffortSync(path.dirname(journalPath));
};

const parseJournalEntry = (value: VaultBoundaryValue): JournalEntry => {
  if (
    !isObjectRecord(value) ||
    !isString(value.target) ||
    !path.isAbsolute(value.target) ||
    !isString(value.previousHash) ||
    !(
      value.previousHash === MISSING || HASH_PATTERN.test(value.previousHash)
    ) ||
    !isString(value.nextHash) ||
    !HASH_PATTERN.test(value.nextHash)
  ) {
    throw recoveryError("Password change journal entry is invalid");
  }
  return {
    nextHash: value.nextHash,
    previousHash: value.previousHash,
    target: value.target,
  };
};

const parseJournal = (bytes: Buffer): Journal => {
  let parsed: VaultBoundaryValue;
  try {
    parsed = JSON.parse(bytes.toString("utf-8"));
  } catch (error) {
    throw recoveryError("Password change journal is unreadable", error);
  }
  if (
    !isObjectRecord(parsed) ||
    parsed.format !== JOURNAL_FORMAT ||
    parsed.version !== JOURNAL_VERSION ||
    !isString(parsed.id) ||
    !ID_PATTERN.test(parsed.id) ||
    (parsed.state !== "prepared" && parsed.state !== "committed") ||
    !Array.isArray(parsed.entries) ||
    parsed.entries.length === 0
  ) {
    throw recoveryError("Password change journal is invalid");
  }
  return {
    entries: parsed.entries.map((entry) => parseJournalEntry(entry)),
    id: parsed.id,
    state: parsed.state,
  };
};

// Puts one target back to its previous bytes when it already holds the next bytes.
const rollBackEntry = (entry: JournalEntry, id: string): void => {
  const current = fingerprintFile(entry.target);
  if (current === entry.previousHash) {
    return;
  }
  if (current !== entry.nextHash) {
    if (current === "unreadable") {
      throw recoveryError("A file named by the password change is unreadable");
    }
    // Something other than the rotation replaced the file; keep the newer write.
    console.warn(
      "Password change recovery kept an externally changed file:",
      path.basename(entry.target)
    );
    return;
  }
  if (entry.previousHash === MISSING) {
    fs.unlinkSync(entry.target);
    return;
  }
  const backup = backupPath(entry.target, id);
  if (fingerprintFile(backup) !== entry.previousHash) {
    throw recoveryError("A password change backup is missing or damaged");
  }
  fs.renameSync(backup, entry.target);
};

// Completes a committed rotation; renames are durable before the commit, so
// this only repairs a target whose staged copy is still waiting.
const rollForwardEntry = (entry: JournalEntry, id: string): void => {
  const staged = stagedPath(entry.target, id);
  if (
    fingerprintFile(entry.target) === entry.previousHash &&
    fingerprintFile(staged) === entry.nextHash
  ) {
    fs.renameSync(staged, entry.target);
  }
};

const finishJournal = (journalPath: string, journal: Journal): void => {
  for (const entry of journal.entries) {
    removeIfPresent(stagedPath(entry.target, journal.id));
    removeIfPresent(backupPath(entry.target, journal.id));
  }
  syncTargetDirectories(journal.entries);
  fs.unlinkSync(journalPath);
  syncDirectoryBestEffortSync(path.dirname(journalPath));
};

/**
 * Settles an interrupted rotation before any encrypted file is read: a prepared
 * journal rolls back to the previous key, a committed one rolls forward.
 */
export const recoverInterruptedKeyRotation = (
  directory: string
): "none" | "rolled_back" | "rolled_forward" => {
  const journalPath = journalPathFor(directory);
  let bytes: Buffer | null;
  try {
    bytes = readIfPresent(journalPath);
  } catch (error) {
    throw recoveryError("Password change journal is unreadable", error);
  }
  if (bytes === null) {
    return "none";
  }
  const journal = parseJournal(bytes);
  try {
    for (const entry of journal.entries) {
      if (journal.state === "committed") {
        rollForwardEntry(entry, journal.id);
      } else {
        rollBackEntry(entry, journal.id);
      }
    }
    syncTargetDirectories(journal.entries);
    finishJournal(journalPath, journal);
  } catch (error) {
    if (error.code === PASSWORD_CHANGE_RECOVERY_FAILED) {
      throw error;
    }
    throw recoveryError(
      "Interrupted password change could not be recovered",
      error
    );
  }
  return journal.state === "committed" ? "rolled_forward" : "rolled_back";
};

const logCleanupFailure = (message: string, error: Error): void => {
  console.error(
    message,
    error instanceof Error ? error.message : String(error)
  );
};

/**
 * Replaces every target or none of them. In-process failures roll back before
 * rethrowing; a crash leaves a journal that the next unlock settles.
 */
export const replaceFilesAtomically = (
  directory: string,
  replacements: readonly FileReplacement[]
): void => {
  const targets = new Set(replacements.map(({ target }) => target));
  if (
    targets.size !== replacements.length ||
    replacements.some(({ target }) => !path.isAbsolute(target))
  ) {
    throw new Error("Key rotation targets must be distinct absolute paths");
  }
  const prepared = replacements.map(({ target, nextBytes }) => {
    const previousBytes = readIfPresent(target);
    return {
      nextBytes,
      nextHash: sha256Hex(nextBytes),
      previousBytes,
      previousHash: previousBytes ? sha256Hex(previousBytes) : MISSING,
      target,
    };
  });
  const journalPath = journalPathFor(directory);
  const journal: Journal = {
    entries: prepared.map(({ nextHash, previousHash, target }) => ({
      nextHash,
      previousHash,
      target,
    })),
    id: crypto.randomBytes(8).toString("hex"),
    state: "prepared",
  };
  publishJournal(journalPath, journal, { exclusive: true });
  try {
    for (const entry of prepared) {
      if (entry.previousBytes) {
        writeFileDurablySync(
          backupPath(entry.target, journal.id),
          entry.previousBytes
        );
      }
      writeFileDurablySync(
        stagedPath(entry.target, journal.id),
        entry.nextBytes
      );
    }
    syncTargetDirectories(journal.entries);
    for (const entry of prepared) {
      fs.renameSync(stagedPath(entry.target, journal.id), entry.target);
    }
    syncTargetDirectories(journal.entries);
    publishJournal(
      journalPath,
      { ...journal, state: "committed" },
      { exclusive: false }
    );
  } catch (error) {
    try {
      recoverInterruptedKeyRotation(directory);
    } catch (rollbackError) {
      // The journal stays in place, so the next unlock retries the rollback.
      logCleanupFailure(
        "Failed to roll back the password change:",
        rollbackError
      );
    }
    throw error;
  }
  try {
    finishJournal(journalPath, { ...journal, state: "committed" });
  } catch (error) {
    // The rotation is committed; the next unlock completes the cleanup.
    logCleanupFailure("Failed to clean up the password change:", error);
  }
};
