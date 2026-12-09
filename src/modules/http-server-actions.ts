import type HttpServer = require("./http-server");
import { staleTargetError } from "./http-server-approval";
import type {
  ActionData,
  HttpActionResponse,
  HttpVault,
} from "./http-server-contracts";
import { isSecretCreationKey, isSecretCreationValue } from "./secret-creation";

const deniedApproval = (reason?: string): HttpActionResponse => ({
  error: `Access denied: ${reason || "User denied"}`,
  success: false,
});

const projectExists = (vault: HttpVault, projectName: string): boolean => {
  try {
    return vault.getProjects().some((project) => project.name === projectName);
  } catch {
    return false;
  }
};

export const httpActionListProjects = (
  _safeData: ActionData,
  vault: HttpVault,
  _signal: AbortSignal | null
): HttpActionResponse => ({ data: vault.getProjects(), success: true });

export const httpActionListEnvironments = (
  safeData: ActionData,
  vault: HttpVault,
  _signal: AbortSignal | null
): HttpActionResponse => {
  const { projectName } = safeData;
  if (
    typeof projectName !== "string" ||
    projectName.trim().length === 0 ||
    Object.hasOwn(safeData, "environmentName") ||
    Object.hasOwn(safeData, "environmentId")
  ) {
    return {
      error:
        "A Project name is required and Environment selectors are not accepted for discovery",
      success: false,
    };
  }
  return { data: vault.getEnvironments(projectName), success: true };
};

export const httpActionListSecretKeys = async (
  bridge: HttpServer,
  safeData: ActionData,
  vault: HttpVault,
  signal: AbortSignal | null
): Promise<HttpActionResponse> => {
  const captured = bridge._captureTarget(vault, safeData);
  const secrets = bridge._readSecrets(vault, captured);
  const keys = Object.keys(secrets);
  if (keys.length === 0) {
    return { data: [], success: true };
  }
  const approvalResult = await bridge.requestBatchApproval(
    bridge._approvalRequest(captured, keys, "read"),
    signal
  );
  if (!approvalResult.approved) {
    return deniedApproval(approvalResult.reason);
  }
  bridge._throwIfAborted(signal);
  bridge._assertFreshTarget(vault, captured, secrets);
  bridge._logCompletedRead(captured, keys);
  return { data: keys, success: true };
};

export const httpActionGetAllSecrets = async (
  bridge: HttpServer,
  safeData: ActionData,
  vault: HttpVault,
  signal: AbortSignal | null
): Promise<HttpActionResponse> => {
  const captured = bridge._captureTarget(vault, safeData);
  const secrets = bridge._readSecrets(vault, captured);
  const keys = Object.keys(secrets);
  if (keys.length === 0) {
    return { data: {}, success: true };
  }
  const approvalResult = await bridge.requestBatchApproval(
    bridge._approvalRequest(captured, keys, "read"),
    signal
  );
  if (!approvalResult.approved) {
    return deniedApproval(approvalResult.reason);
  }
  bridge._throwIfAborted(signal);
  // The pre-approval snapshot is only released when it still
  // matches the target exactly; a changed Environment is stale.
  bridge._assertFreshTarget(vault, captured, secrets);
  bridge._logCompletedRead(captured, keys);
  return {
    data: bridge._readSecrets(vault, captured),
    success: true,
  };
};

export const httpActionGetBatchSecrets = async (
  bridge: HttpServer,
  safeData: ActionData,
  vault: HttpVault,
  signal: AbortSignal | null
): Promise<HttpActionResponse> => {
  const rawKeys = Array.isArray(safeData.keys) ? safeData.keys : [];
  const keys = rawKeys.filter(
    (entry): entry is string => typeof entry === "string" && entry.length > 0
  );
  const captured = bridge._captureTarget(vault, safeData);
  const approvedSnapshot = bridge._readSecrets(vault, captured);
  const before: Record<string, unknown> = Object.create(null);
  for (const key of keys) {
    before[key] = approvedSnapshot[key] ?? null;
  }
  const approvalResult = await bridge.requestBatchApproval(
    bridge._approvalRequest(captured, keys, "read"),
    signal
  );
  if (!approvalResult.approved) {
    return deniedApproval(approvalResult.reason);
  }
  bridge._throwIfAborted(signal);
  bridge._assertFreshTarget(vault, captured, approvedSnapshot);
  bridge._logCompletedRead(captured, keys);
  const secrets: Record<string, unknown> = Object.create(null);
  for (const key of keys) {
    const current = approvedSnapshot[key] ?? null;
    if (current !== null) {
      secrets[key] = current;
    }
  }
  return { data: secrets, success: true };
};

export const httpActionGetSecret = async (
  bridge: HttpServer,
  safeData: ActionData,
  vault: HttpVault,
  signal: AbortSignal | null
): Promise<HttpActionResponse> => {
  const key = typeof safeData.key === "string" ? safeData.key : "";
  const captured = bridge._captureTarget(vault, safeData);
  const before = bridge._readSecret(vault, captured, key);
  const approvalResult = await bridge.requestBatchApproval(
    bridge._approvalRequest(captured, [key], "read"),
    signal
  );
  if (!approvalResult.approved) {
    return deniedApproval(approvalResult.reason);
  }
  bridge._throwIfAborted(signal);
  bridge._assertFreshTarget(vault, captured);
  const value = bridge._readSecret(vault, captured, key);
  if (JSON.stringify(value) !== JSON.stringify(before)) {
    throw staleTargetError();
  }
  bridge._logCompletedRead(captured, [key]);
  return { data: value, success: true };
};

export const httpActionCreateSecret = async (
  bridge: HttpServer,
  data: ActionData,
  vault: HttpVault,
  signal: AbortSignal | null
): Promise<HttpActionResponse> => {
  const { key } = data;
  if (!isSecretCreationKey(key) || Object.hasOwn(data, "value")) {
    return {
      error: "A valid secret key is required. Enter its value in KeyHarbor.",
      success: false,
    };
  }
  const captured = bridge._captureTarget(vault, data);
  const existed = Object.hasOwn(bridge._readSecrets(vault, captured), key);
  const decision = await bridge.requestBatchApproval(
    bridge._approvalRequest(captured, [key], "createSecret"),
    signal
  );
  if (!decision.approved) {
    return {
      error: `Access denied: ${decision.reason || "User denied"}`,
      success: false,
    };
  }
  if (!isSecretCreationValue(decision.secretValue)) {
    return { error: "Enter a secret value in KeyHarbor", success: false };
  }
  bridge._throwIfAborted(signal);
  bridge._assertFreshTarget(vault, captured);
  if (existed) {
    return {
      error: "A secret with this key already exists in the target Environment",
      success: false,
    };
  }
  if (Object.hasOwn(bridge._readSecrets(vault, captured), key)) {
    throw staleTargetError();
  }
  vault.setSecret(captured.target, key, decision.secretValue);
  await vault.saveNow();
  bridge.logger?.logAccess?.(
    "Secret written",
    captured.identity.projectName,
    [key],
    {
      ...bridge._logTarget(captured),
      outcome: "approved",
    }
  );
  return { success: true };
};

export const httpActionSetSecret = async (
  bridge: HttpServer,
  safeData: ActionData,
  vault: HttpVault,
  signal: AbortSignal | null
): Promise<HttpActionResponse> => {
  const key = typeof safeData.key === "string" ? safeData.key : "";
  const captured = bridge._captureTarget(vault, safeData);
  const before = bridge._readSecrets(vault, captured)[key] ?? null;
  const approvalResult = await bridge.requestBatchApproval(
    bridge._approvalRequest(captured, [key], "write"),
    signal
  );
  if (!approvalResult.approved) {
    return deniedApproval(approvalResult.reason);
  }
  bridge._throwIfAborted(signal);
  bridge._assertFreshTarget(vault, captured);
  if (
    JSON.stringify(bridge._readSecrets(vault, captured)[key] ?? null) !==
    JSON.stringify(before)
  ) {
    throw staleTargetError();
  }
  vault.setSecret(captured.target, key, safeData.value);
  await vault.saveNow();
  bridge.logger?.logAccess?.(
    "Secret written",
    captured.identity.projectName,
    [key],
    { ...bridge._logTarget(captured), outcome: "approved" }
  );
  return { success: true };
};

export const httpActionCreateProject = async (
  bridge: HttpServer,
  safeData: ActionData,
  vault: HttpVault,
  signal: AbortSignal | null
): Promise<HttpActionResponse> => {
  const projectName =
    typeof safeData.projectName === "string" ? safeData.projectName.trim() : "";
  if (!projectName) {
    return { error: "projectName is required", success: false };
  }
  const alreadyExists = projectExists(vault, projectName);
  if (alreadyExists) {
    return { data: { created: false }, success: true };
  }
  // Project creation is a grouping operation and is never Environment-scoped.
  const vaultId = vault.getVaultId?.() || null;
  const vaultName =
    bridge.vaultManager
      ?.getVaultList?.()
      .find((entry: { id: string; name: string }) => entry.id === vaultId)
      ?.name || (vaultId === "system" || vaultId === null ? "System" : "Vault");
  const approvalResult = await bridge.requestBatchApproval(
    {
      action: "write",
      environmentId: null,
      environmentName: null,
      keys: [],
      projectName,
      vaultId,
      vaultInstanceId: vault.getVaultInstanceId?.() || null,
      vaultName,
    },
    signal
  );
  if (!approvalResult.approved) {
    return deniedApproval(approvalResult.reason);
  }
  bridge._throwIfAborted(signal);
  try {
    vault.createProject(projectName);
    await vault.saveNow();
    return { data: { created: true }, success: true };
  } catch (error) {
    if (error && /already exists/u.test(error.message || "")) {
      return { data: { created: false }, success: true };
    }
    throw error;
  }
};

export const httpActionSetBatchSecrets = async (
  bridge: HttpServer,
  safeData: ActionData,
  vault: HttpVault,
  signal: AbortSignal | null
): Promise<HttpActionResponse> => {
  const projectName =
    typeof safeData.projectName === "string" ? safeData.projectName.trim() : "";
  const rawSecrets = safeData.secrets;
  const entries: [string, unknown][] =
    rawSecrets && typeof rawSecrets === "object" && !Array.isArray(rawSecrets)
      ? Object.entries(rawSecrets)
      : [];
  const invalid = entries.some(
    ([key, value]) =>
      typeof key !== "string" || key.trim() === "" || typeof value !== "string"
  );
  if (!projectName) {
    return { error: "projectName is required", success: false };
  }
  if (entries.length === 0 || invalid) {
    return {
      error: "secrets must be a non-empty object of string key/value pairs",
      success: false,
    };
  }
  const exists = projectExists(vault, projectName);
  if (!exists) {
    return {
      error: `Project '${projectName}' does not exist. Call create_project first.`,
      success: false,
    };
  }
  const keys = entries.map(([key]) => key);
  const captured = bridge._captureTarget(vault, safeData);
  const approvedSnapshot = bridge._readSecrets(vault, captured);
  const before: Record<string, unknown> = Object.fromEntries(
    keys.map((key) => [key, approvedSnapshot[key] ?? null])
  );
  const approvalResult = await bridge.requestBatchApproval(
    bridge._approvalRequest(captured, keys, "write"),
    signal
  );
  if (!approvalResult.approved) {
    return deniedApproval(approvalResult.reason);
  }
  bridge._throwIfAborted(signal);
  bridge._assertFreshTarget(vault, captured);
  for (const key of keys) {
    if (
      JSON.stringify(bridge._readSecrets(vault, captured)[key] ?? null) !==
      JSON.stringify(before[key])
    ) {
      throw staleTargetError();
    }
  }
  for (const [key, value] of entries) {
    vault.setSecret(captured.target, key, value);
  }
  await vault.saveNow();
  bridge.logger?.logAccess?.(
    "Secrets written",
    captured.identity.projectName,
    keys,
    { ...bridge._logTarget(captured), outcome: "approved" }
  );
  return { data: { count: entries.length }, success: true };
};
