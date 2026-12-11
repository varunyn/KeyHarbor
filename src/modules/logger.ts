import type { FileReplacement } from "./vault-key-rotation";

const fs = require("node:fs");
const CryptoUtil = require("./crypto");

type LogCategory = "access" | "app" | "lock" | "info" | string;

/** Structured access metadata. Legacy entries without a target stay unscoped. */
interface AccessTarget {
  vaultId?: string | null;
  vaultInstanceId?: string | null;
  projectName: string;
  environmentId: string;
  environmentName: string;
  key?: string;
  action: string;
  /** "approved" marks completed access; denials and stale reviews are recorded as "denied". */
  outcome?: "approved" | "denied";
}

interface LogEntry {
  timestamp: string;
  category: LogCategory;
  message: string;
  target?: AccessTarget;
}

// The CommonJS constructor merges with exported type aliases below.
// eslint-disable-next-line no-redeclare
class Logger {
  logPath: string;
  maxLogEntries: number;
  encryptionKey: Buffer | null;

  constructor(logPath: string) {
    this.logPath = logPath;
    this.maxLogEntries = 1000;
    this.encryptionKey = null;
  }

  setEncryptionKey(key: Buffer) {
    this.encryptionKey = key;
  }

  /**
   * Returns the log file re-encrypted with a replacement key without writing it or
   * changing the installed key. A file the current key cannot read is left untouched.
   */
  prepareKeyRotation(nextKey: Buffer): FileReplacement[] {
    if (!this.encryptionKey || !fs.existsSync(this.logPath)) {
      return [];
    }
    let logs: LogEntry[];
    try {
      logs = this._loadLogs();
    } catch {
      console.error(
        "Existing log file could not be read; it was not re-encrypted"
      );
      return [];
    }
    return [
      {
        nextBytes: CryptoUtil.encryptJson(logs, nextKey),
        target: this.logPath,
      },
    ];
  }

  /** Installs a replacement key after re-encrypting the existing log file with it. */
  rotateEncryptionKey(nextKey: Buffer) {
    for (const { nextBytes } of this.prepareKeyRotation(nextKey)) {
      this._writeLogBytes(nextBytes);
    }
    this.encryptionKey = nextKey;
  }

  clearEncryptionKey() {
    this.encryptionKey = null;
  }

  log(message: string, category: LogCategory = "app", metadata?: AccessTarget) {
    const timestamp = new Date().toISOString();
    const logEntry: LogEntry = {
      category,
      message: this._maskSensitiveInfo(message),
      timestamp,
      ...(metadata ? { target: metadata } : {}),
    };

    if (!this.encryptionKey) {
      console.warn("Encryption key not set - logs will not be saved");
      return;
    }
    let logs: LogEntry[];
    try {
      logs = this._loadLogs();
    } catch {
      // Rewriting would replace the whole history with this single entry.
      console.error(
        "Log entry was not saved: the existing log file cannot be read"
      );
      return;
    }
    logs.push(logEntry);

    if (logs.length > this.maxLogEntries) {
      logs = logs.slice(-this.maxLogEntries);
    }

    this._writeLogs(logs);
  }

  /**
   * Records one structured access event per requested key so downstream usage
   * views can match exact fields instead of message substrings. Callers pass
   * the key array; a bare string is only accepted for unscoped legacy callers.
   */
  logAccess(
    action: string,
    project: string,
    key: string | string[],
    target?: Partial<AccessTarget>
  ) {
    const keys = (Array.isArray(key) ? key : [key]).filter(
      (entry): entry is string => typeof entry === "string" && entry.length > 0
    );
    if (
      !target ||
      typeof target.environmentId !== "string" ||
      typeof target.environmentName !== "string"
    ) {
      this.log(
        `${action} - Project: ${project}, Key: ${keys.join(", ")}`,
        "access"
      );
      return;
    }
    for (const secretKey of keys) {
      const message = `${action} - Project: ${project}, Environment: ${target.environmentName}, Key: ${secretKey}`;
      this.log(message, "access", {
        action: target.action || action,
        environmentId: target.environmentId,
        environmentName: target.environmentName,
        key: secretKey,
        projectName: project,
        vaultId: target.vaultId ?? null,
        vaultInstanceId: target.vaultInstanceId ?? null,
        ...(target.outcome ? { outcome: target.outcome } : {}),
      });
    }
  }

  logApp(event: string) {
    this.log(event, "app");
  }

  logLock(event: string) {
    this.log(event, "lock");
  }

  getLogs(): LogEntry[] {
    if (!fs.existsSync(this.logPath)) {
      return [];
    }

    try {
      return this._loadLogs();
    } catch (error) {
      console.error("Failed to read log file:", error.message);
      return [];
    }
  }

  /**
   * Completed access only. Denied approvals, closed dialogs and stale reviews
   * are recorded as access events but never as delivered credentials.
   */
  countCompletedAccess(sinceMs: number, vaultInstanceId: string): number {
    return this.getLogs().filter((log) => {
      const { target } = log;
      if (log.category !== "access") {
        return false;
      }
      if (new Date(log.timestamp).getTime() < sinceMs) {
        return false;
      }
      return (
        target?.vaultInstanceId === vaultInstanceId &&
        typeof target.projectName === "string" &&
        typeof target.environmentId === "string" &&
        typeof target.key === "string" &&
        target.key.length > 0 &&
        typeof target.action === "string" &&
        target.action.length > 0 &&
        target.outcome === "approved"
      );
    }).length;
  }

  clearLogs() {
    if (fs.existsSync(this.logPath)) {
      fs.unlinkSync(this.logPath);
      this.log("Log file cleared", "info");
    }
  }

  /** Returns stored entries, or throws when an existing log file cannot be read. */
  _loadLogs(): LogEntry[] {
    if (!this.encryptionKey || !fs.existsSync(this.logPath)) {
      return [];
    }
    const decryptedData = CryptoUtil.decryptJson(
      fs.readFileSync(this.logPath),
      this.encryptionKey
    );
    if (!Array.isArray(decryptedData)) {
      throw new TypeError("Log file does not contain a log list");
    }
    // SAFETY: The decrypted log file is the array this logger wrote.
    return decryptedData as LogEntry[];
  }

  _persistLogs(logs: LogEntry[], key: Buffer) {
    this._writeLogBytes(CryptoUtil.encryptJson(logs, key));
  }

  _writeLogBytes(bytes: Buffer) {
    fs.writeFileSync(this.logPath, bytes);
    try {
      fs.chmodSync(this.logPath, 0o600);
    } catch {
      // File content remains usable if best-effort permission repair fails.
    }
  }

  _writeLogs(logs: LogEntry[]) {
    if (!this.encryptionKey) {
      console.warn("Encryption key not set - logs will not be saved");
      return;
    }

    try {
      this._persistLogs(logs, this.encryptionKey);
    } catch (error) {
      console.error("Failed to write logs:", error.message);
    }
  }

  // Retain the existing overridable instance masking API.
  // eslint-disable-next-line class-methods-use-this
  _maskSensitiveInfo(message: string) {
    let maskedMessage = message;
    maskedMessage = maskedMessage.replaceAll(
      /\bsk-[a-zA-Z0-9]{20,}\b/gu,
      (match) => CryptoUtil.maskSensitiveValue(match, 6)
    );

    maskedMessage = maskedMessage.replaceAll(
      /\b[a-zA-Z0-9]{32,}\b/gu,
      (match) => CryptoUtil.maskSensitiveValue(match, 4)
    );

    maskedMessage = maskedMessage.replaceAll(
      // Preserve ASCII case-folding in the established secret-masking pattern.
      // eslint-disable-next-line require-unicode-regexp
      /(?<prefix>password[:\s=]+)[^\s]+/gi,
      (_match, prefix) => `${prefix}***`
    );

    maskedMessage = maskedMessage.replaceAll(
      // Preserve ASCII case-folding in the established secret-masking pattern.
      // eslint-disable-next-line require-unicode-regexp
      /\b(?<prefix>token[:\s=]+)[^\s]+/gi,
      (match, prefix) => `${prefix}***`
    );

    return maskedMessage;
  }
}

// Preserve Logger.Category/Target/Entry without changing its CommonJS runtime export.
// eslint-disable-next-line @typescript-eslint/no-namespace
declare namespace Logger {
  export type Category = LogCategory;
  export type Target = AccessTarget;
  export type Entry = LogEntry;
}

export = Logger;
