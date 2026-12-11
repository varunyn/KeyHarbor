import type {
  BoundaryValue,
  ImportDecision,
  ImportDecisionsInput,
  ImportOccurrence,
  ImportTargetInput,
} from "./env-text-import-types";
import type { ReviewInput, ReviewTargetSelector } from "./review-contracts";
import { SECRET_KEY_PATTERN } from "./secret-creation";

const ACTIONS = new Set(["add", "replace", "skip"]);

export const isStringValue = (value: BoundaryValue): value is string =>
  typeof value === "string";

export const isFunctionValue = (
  value: unknown
): value is (...args: never[]) => void => typeof value === "function";

export const isRecordValue = (
  value: BoundaryValue
): value is Record<string, BoundaryValue> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const validProjectName = (name: BoundaryValue): name is string =>
  isStringValue(name) && name.trim().length > 0 && name.length <= 256;

/** Review selectors name an Environment by ID only; a display name is never a selector. */
export const validTarget = (
  target: ImportTargetInput
): target is ReviewTargetSelector => {
  if (!isRecordValue(target) || Object.hasOwn(target, "environmentName")) {
    return false;
  }
  const { projectName, environmentId } = target;
  return (
    validProjectName(projectName) &&
    isStringValue(environmentId) &&
    environmentId.length > 0
  );
};

export const validChoice = (
  key: BoundaryValue,
  occurrenceId: BoundaryValue
): key is string =>
  isStringValue(key) &&
  SECRET_KEY_PATTERN.test(key) &&
  isStringValue(occurrenceId);

export const validFilePath = (filePath: BoundaryValue): filePath is string =>
  isStringValue(filePath) && filePath.length > 0;

export const validInput = (input: BoundaryValue): input is ReviewInput => {
  if (!isRecordValue(input)) {
    return false;
  }
  const { source } = input;
  return source === "text" || source === "file";
};

const isDecisionAction = (
  action: BoundaryValue
): action is ImportDecision["action"] =>
  isStringValue(action) && ACTIONS.has(action);

export const validateDecisions = (
  entries: Map<string, ImportOccurrence[]>,
  decisions: ImportDecisionsInput
): ImportDecision[] | null => {
  if (!Array.isArray(decisions) || decisions.length !== entries.size) {
    return null;
  }
  const seen = new Set<string>();
  const normalized: ImportDecision[] = [];
  for (const decision of decisions) {
    if (!isRecordValue(decision)) {
      return null;
    }
    const { key, action, occurrenceId } = decision;
    const occurrences = isStringValue(key) ? entries.get(key) : undefined;
    if (!isStringValue(key) || !occurrences || seen.has(key)) {
      return null;
    }
    if (!isDecisionAction(action)) {
      return null;
    }
    if (
      action === "skip" &&
      (occurrenceId === null || occurrenceId === undefined)
    ) {
      normalized.push({
        action: "skip",
        key,
        occurrenceId: null,
      });
    } else {
      // Occurrence IDs are non-empty random handles, so a match also proves a
      // duplicate key names exactly one chosen occurrence.
      if (
        !isStringValue(occurrenceId) ||
        !occurrences.some(({ id }) => id === occurrenceId)
      ) {
        return null;
      }
      normalized.push({
        action,
        key,
        occurrenceId,
      });
    }
    seen.add(key);
  }
  return seen.size === entries.size ? normalized : null;
};
