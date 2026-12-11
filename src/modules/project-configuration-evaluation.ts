import type { BoundaryValue } from "./env-text-import-types";
import { isRecordValue, isStringValue } from "./env-text-import-validation";
import { publicTarget, safeError } from "./project-configuration-support";
import type {
  ConfigStoredSecret,
  ConfigurationStatus,
  TemplateDiagnostics,
  TemplateResult,
} from "./project-configuration-types";
import type {
  ReviewBaseline,
  ReviewBaselineSnapshot,
  ReviewInput,
  ReviewTargetBinding,
  ReviewVault,
} from "./review-contracts";
import { loadReviewInputText } from "./review-input";

const { parseEnvironmentText } = require("./env-text-parser");
const {
  isRequiredKeyName,
  normalizeRequiredKeys,
} = require("./project-configuration-baseline");

export const evaluateSnapshot = (
  requiredKeys: string[],
  secrets: Record<string, BoundaryValue>,
  nowValue: Date
) => {
  const evaluated = nowValue instanceof Date ? nowValue : new Date(nowValue);
  const evaluatedMs = evaluated.getTime();
  if (!Number.isFinite(evaluatedMs)) {
    throw safeError("CONFIGURATION_EVALUATION_FAILED");
  }
  const entries: { key: string; status: ConfigurationStatus }[] = [];
  const counts = {
    empty: 0,
    expired: 0,
    missing: 0,
    ready: 0,
    required: requiredKeys.length,
  };
  let nextExpiryMs = Infinity;
  for (const key of requiredKeys) {
    if (!Object.hasOwn(secrets, key) || secrets[key] === null) {
      entries.push({ key, status: "Missing" });
      counts.missing += 1;
      continue;
    }
    const storedSecret = secrets[key];
    let secret: ConfigStoredSecret | null;
    if (isStringValue(storedSecret)) {
      secret = { expiresAt: null, value: storedSecret };
    } else if (isRecordValue(storedSecret)) {
      // SAFETY: stored snapshot secrets are either strings or records carrying a string value.
      secret = storedSecret as ConfigStoredSecret;
    } else {
      secret = null;
    }
    if (!secret || !isStringValue(secret.value)) {
      throw safeError("CONFIGURATION_EVALUATION_FAILED");
    }
    const { expiresAt } = secret;
    if (expiresAt !== null && expiresAt !== undefined) {
      if (!isStringValue(expiresAt)) {
        throw safeError("CONFIGURATION_EVALUATION_FAILED");
      }
      const expiry = Date.parse(expiresAt);
      if (!Number.isFinite(expiry)) {
        throw safeError("CONFIGURATION_EVALUATION_FAILED");
      }
      if (secret.value.length === 0) {
        entries.push({ key, status: "Empty" });
        counts.empty += 1;
        continue;
      }
      if (expiry <= evaluatedMs) {
        entries.push({ key, status: "Expired" });
        counts.expired += 1;
        continue;
      }
      nextExpiryMs = Math.min(nextExpiryMs, expiry);
    } else if (secret.value.length === 0) {
      entries.push({ key, status: "Empty" });
      counts.empty += 1;
      continue;
    }
    entries.push({ key, status: "Ready" });
    counts.ready += 1;
  }
  return {
    counts,
    entries,
    evaluatedAt: evaluated.toISOString(),
    nextExpiry: Number.isFinite(nextExpiryMs)
      ? new Date(nextExpiryMs).toISOString()
      : null,
  };
};

export const evaluate = (
  activeVault: ReviewVault,
  selector: BoundaryValue,
  baseline: ReviewBaselineSnapshot & { configurationBaseline: ReviewBaseline },
  target: ReviewTargetBinding,
  now: Date
) => {
  const snapshot = activeVault.getImportProjectSnapshot(
    selector,
    baseline.configurationBaseline.requiredKeys
  );
  const result = evaluateSnapshot(
    baseline.configurationBaseline.requiredKeys,
    // SAFETY: snapshot secrets come from the unlocked Vault snapshot; narrow for evaluation.
    snapshot.secrets as Record<string, BoundaryValue>,
    now
  );
  return {
    configured: true,
    success: true,
    target: publicTarget(target),
    ...result,
  };
};

const invalidTemplate = (
  diagnostics: TemplateDiagnostics[]
): TemplateResult => ({
  diagnostics,
  duplicateNames: 0,
  requiredKeys: [],
});

export const readTemplate = async (
  input: ReviewInput
): Promise<TemplateResult> => {
  const loaded = await loadReviewInputText(input);
  if (!loaded.success) {
    throw safeError(`CONFIGURATION_${loaded.reason}`);
  }
  const { content } = loaded;
  const parsed = parseEnvironmentText(content);
  if (parsed.diagnostics.length > 0) {
    return invalidTemplate(
      parsed.diagnostics.map(
        ({ line, code, message }: TemplateDiagnostics) => ({
          code,
          line,
          message,
        })
      )
    );
  }
  // Secret keys may contain `.` and `-`, but required keys stay shell
  // identifiers so a baseline always maps onto environment variables.
  const keyDiagnostics: TemplateDiagnostics[] = parsed.assignments
    .filter(({ key }: { key: string }) => !isRequiredKeyName(key))
    .map(({ line }: { line: number }) => ({
      code: "invalid_key",
      line,
      message:
        "Required keys must use letters, digits, or underscores and start with a letter or underscore.",
    }));
  if (keyDiagnostics.length > 0) {
    return invalidTemplate(keyDiagnostics);
  }
  const occurrenceCounts = new Map<string, number>();
  for (const { key } of parsed.assignments) {
    occurrenceCounts.set(key, (occurrenceCounts.get(key) || 0) + 1);
  }
  let requiredKeys: string[];
  try {
    requiredKeys = normalizeRequiredKeys([...occurrenceCounts.keys()]);
  } catch {
    return invalidTemplate([
      {
        code: "invalid_template",
        line: 1,
        message: "The template does not contain a valid required-key list.",
      },
    ]);
  }
  const duplicateNames = [...occurrenceCounts.values()].filter(
    (count) => count > 1
  ).length;
  parsed.assignments.length = 0;
  return { diagnostics: [], duplicateNames, requiredKeys };
};
