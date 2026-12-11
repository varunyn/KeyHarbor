import fs from "node:fs";
import { TextDecoder } from "node:util";

import { isStringValue, validFilePath } from "./env-text-import-validation";
import envTextParser = require("./env-text-parser");
import type { ReviewInput } from "./review-contracts";

const { MAX_INPUT_BYTES } = envTextParser;

/** Reasons shared by import and configuration reviews; each flow prefixes its own code. */
export type ReviewInputFailureReason =
  | "INVALID_INPUT"
  | "INPUT_TOO_LARGE"
  | "INVALID_FILE"
  | "INVALID_UTF8"
  | "FILE_READ_FAILED";

export type ReviewInputText =
  | { success: true; content: string }
  | { success: false; reason: ReviewInputFailureReason };

class ReviewFileError extends Error {
  readonly reason: ReviewInputFailureReason;

  constructor(reason: ReviewInputFailureReason) {
    super(reason);
    this.name = "ReviewFileError";
    this.reason = reason;
  }
}

const READ_CHUNK_BYTES = 64 * 1024;

/**
 * Reads at most MAX_INPUT_BYTES from a regular file. The size is checked
 * before and after reading, so a file that grows between stat and read is
 * still rejected instead of being truncated or passed on oversized.
 */
const readLimitedFile = async (filePath: string): Promise<Buffer> => {
  let file: fs.promises.FileHandle | undefined;
  try {
    // Node file-open flags require a bitmask; nonblocking avoids hanging on special files.
    // eslint-disable-next-line no-bitwise
    const flags = fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0);
    file = await fs.promises.open(filePath, flags);
    const stats = await file.stat();
    if (!stats.isFile()) {
      throw new ReviewFileError("INVALID_FILE");
    }
    if (stats.size > MAX_INPUT_BYTES) {
      throw new ReviewFileError("INPUT_TOO_LARGE");
    }
    const chunks: Buffer[] = [];
    let total = 0;
    while (total <= MAX_INPUT_BYTES) {
      const buffer = Buffer.alloc(
        Math.min(READ_CHUNK_BYTES, MAX_INPUT_BYTES + 1 - total)
      );
      // Each bounded read advances this file offset; parallel reads would race the limit.
      // eslint-disable-next-line no-await-in-loop
      const { bytesRead } = await file.read(buffer, 0, buffer.length, total);
      if (bytesRead === 0) {
        break;
      }
      chunks.push(buffer.subarray(0, bytesRead));
      total += bytesRead;
    }
    if (total > MAX_INPUT_BYTES) {
      throw new ReviewFileError("INPUT_TOO_LARGE");
    }
    return Buffer.concat(chunks, total);
  } catch (error) {
    throw error instanceof ReviewFileError
      ? error
      : new ReviewFileError("FILE_READ_FAILED");
  } finally {
    try {
      await file?.close();
    } catch {
      // Closing is best effort and must not replace a read result or its error.
    }
  }
};

const decodeUtf8 = (bytes: Buffer): string | null => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
};

/** Loads pasted text or a selected file as bounded, strictly decoded UTF-8. */
export const loadReviewInputText = async (
  input: ReviewInput
): Promise<ReviewInputText> => {
  if (input.source === "text") {
    const { content } = input;
    if (!isStringValue(content)) {
      return { reason: "INVALID_INPUT", success: false };
    }
    if (Buffer.byteLength(content, "utf-8") > MAX_INPUT_BYTES) {
      return { reason: "INPUT_TOO_LARGE", success: false };
    }
    return { content, success: true };
  }
  const { filePath } = input;
  if (!validFilePath(filePath)) {
    return { reason: "INVALID_INPUT", success: false };
  }
  let bytes: Buffer;
  try {
    bytes = await readLimitedFile(filePath);
  } catch (error) {
    return {
      reason:
        error instanceof ReviewFileError ? error.reason : "FILE_READ_FAILED",
      success: false,
    };
  }
  const content = decodeUtf8(bytes);
  return content === null
    ? { reason: "INVALID_UTF8", success: false }
    : { content, success: true };
};
