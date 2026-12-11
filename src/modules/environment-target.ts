import type { EnvironmentTarget } from "../project/bridge";

export const hasExactKeys = (
  value: unknown,
  expected: readonly string[]
): value is Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return (
    Object.keys(value).length === expected.length &&
    expected.every((key) => Object.hasOwn(value, key))
  );
};

/**
 * Desktop IPC selector: exactly a non-blank Project name and an Environment
 * ID. A display name is never accepted, so a rename cannot retarget a call.
 */
export const isEnvironmentTarget = (
  target: unknown
): target is EnvironmentTarget =>
  hasExactKeys(target, ["projectName", "environmentId"]) &&
  typeof target.projectName === "string" &&
  target.projectName.trim().length > 0 &&
  typeof target.environmentId === "string" &&
  target.environmentId.length > 0;
