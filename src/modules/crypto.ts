import crypto = require("node:crypto");

const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;

// Preserve the exported constructor and static method API used by consumers.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class, unicorn/no-static-only-class
class CryptoUtil {
  static deriveKey(
    password: crypto.BinaryLike,
    salt: crypto.BinaryLike,
    iterations = 4_000_000,
    keyLength = 32
  ): Buffer {
    return crypto.pbkdf2Sync(password, salt, iterations, keyLength, "sha256");
  }

  static generateSalt(length = 32): Buffer {
    return crypto.randomBytes(length);
  }

  static encrypt(data: string, key: Buffer): Buffer {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });

    let encrypted = cipher.update(data, "utf-8");
    encrypted = Buffer.concat([encrypted, cipher.final()]);

    const authTag = cipher.getAuthTag();

    return Buffer.concat([iv, authTag, encrypted]);
  }

  static decrypt(encryptedData: Buffer, key: Buffer): string {
    if (encryptedData.length < IV_LENGTH + AUTH_TAG_LENGTH) {
      throw new Error("Encrypted data is too short");
    }
    const iv = encryptedData.subarray(0, IV_LENGTH);
    const authTag = encryptedData.subarray(
      IV_LENGTH,
      IV_LENGTH + AUTH_TAG_LENGTH
    );
    const ciphertext = encryptedData.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

    // Pin the tag length so a truncated tag can never authenticate.
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertext);
    decrypted = Buffer.concat([decrypted, decipher.final()]);

    return decrypted.toString("utf-8");
  }

  static encryptJson(jsonData: unknown, key: Buffer): Buffer {
    const jsonString = JSON.stringify(jsonData);
    if (jsonString === undefined) {
      throw new TypeError("The JSON value cannot be serialized");
    }
    return this.encrypt(jsonString, key);
  }

  static decryptJson(encryptedData: Buffer, key: Buffer): unknown {
    const jsonString = this.decrypt(encryptedData, key);
    return JSON.parse(jsonString);
  }

  static maskSensitiveValue(value: string, visibleChars = 3): string {
    if (!value || value.length <= visibleChars) {
      return "***";
    }

    const visible = value.slice(0, Math.max(0, visibleChars));
    const masked = "*".repeat(value.length - visibleChars);
    return visible + masked;
  }
}

export = CryptoUtil;
