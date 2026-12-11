import type { EnvironmentTarget } from "../project/bridge";
import { hasExactKeys, isEnvironmentTarget } from "./environment-target";

interface TextReviewInput {
  content: string;
  source: "text";
}

interface FileReviewInput {
  source: "file";
}

export const isTextInput = (input: unknown): input is TextReviewInput =>
  hasExactKeys(input, ["source", "content"]) &&
  input.source === "text" &&
  typeof input.content === "string";

export const isFileInput = (input: unknown): input is FileReviewInput =>
  hasExactKeys(input, ["source"]) && input.source === "file";

/** Reviews additionally bound the Project name they echo back to the renderer. */
export const validTarget = (target: unknown): target is EnvironmentTarget =>
  isEnvironmentTarget(target) && target.projectName.length <= 256;
