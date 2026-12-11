import type HttpServer = require("./http-server");
import {
  httpActionCreateProject,
  httpActionCreateSecret,
  httpActionGetAllSecrets,
  httpActionGetBatchSecrets,
  httpActionGetSecret,
  httpActionListEnvironments,
  httpActionListProjects,
  httpActionListSecretKeys,
  httpActionSetBatchSecrets,
  httpActionSetSecret,
} from "./http-server-actions";
import { httpPublicError, httpThrowIfAborted } from "./http-server-approval";
import type {
  ActionData,
  HttpActionResponse,
  HttpVault,
  HttpSessionContext,
} from "./http-server-contracts";

const { version: APP_VERSION } = require("../../package.json");

const ENVIRONMENT_PROTOCOL_VERSION = 1;
type VaultAction = (
  bridge: HttpServer,
  safeData: ActionData,
  vault: HttpVault,
  signal: AbortSignal | null
) => HttpActionResponse | Promise<HttpActionResponse>;
const VAULT_ACTIONS = new Map<string, VaultAction>([
  ["listProjects", httpActionListProjects],
  ["listEnvironments", httpActionListEnvironments],
  ["listSecretKeys", httpActionListSecretKeys],
  ["getAllSecrets", httpActionGetAllSecrets],
  ["getBatchSecrets", httpActionGetBatchSecrets],
  ["getSecret", httpActionGetSecret],
  ["setSecret", httpActionSetSecret],
  ["createSecret", httpActionCreateSecret],
  ["createProject", httpActionCreateProject],
  ["setBatchSecrets", httpActionSetBatchSecrets],
]);
const SESSION_ACTIONS = new Set<string>([
  "listVaults",
  "createAgentSession",
  "closeAgentSession",
]);

const getSessionState = (bridge: HttpServer) => {
  try {
    return bridge.vaultSession?.snapshot()?.state || "locked";
  } catch {
    return "locked";
  }
};

export const httpGetVault = async (
  sessionContext: HttpSessionContext,
  vaultName: string | null
): Promise<HttpVault | null> => {
  const vaults = sessionContext?.vaults;
  let vault: HttpVault | null = null;
  if (typeof vaults?.getByName === "function") {
    vault = await vaults.getByName(vaultName || null);
  } else if (!vaultName) {
    vault = sessionContext?.activeVault ?? null;
  }
  if (!vault || vault.isLocked) {
    return null;
  }
  return vault;
};

export const httpHandleAction = async (
  bridge: HttpServer,
  action: unknown,
  data: unknown,
  requestSignal: AbortSignal | null
): Promise<HttpActionResponse> => {
  if (action === "status") {
    return {
      data: {
        environmentProtocolVersion: ENVIRONMENT_PROTOCOL_VERSION,
        isUnlocked: getSessionState(bridge) === "active",
        version: APP_VERSION,
      },
      success: true,
    };
  }
  if (
    typeof action !== "string" ||
    !(VAULT_ACTIONS.has(action) || SESSION_ACTIONS.has(action))
  ) {
    return { error: "Unknown action", success: false };
  }
  try {
    // SAFETY: The guard admits only non-array objects; action handlers validate each unknown field.
    const safeData =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as ActionData)
        : {};
    if (!bridge.vaultSession) {
      const error = new Error("Vault is locked");
      error.code = "VAULT_SESSION_LOCKED";
      throw error;
    }
    if (action === "createAgentSession" || action === "closeAgentSession") {
      if (!bridge.agentProxy) {
        return { error: "Agent proxy is unavailable", success: false };
      }
      if (action === "createAgentSession") {
        return {
          data: await bridge.agentProxy.createSession(safeData, requestSignal),
          success: true,
        };
      }
      if (typeof safeData.sessionId !== "string") {
        return { error: "An agent session ID is required", success: false };
      }
      bridge.agentProxy.close(safeData.sessionId);
      return { success: true };
    }
    return await bridge.vaultSession.withActiveSession(
      async (sessionContext: HttpSessionContext) => {
        const sessionSignal = sessionContext?.signal ?? null;
        const signal =
          requestSignal && sessionSignal
            ? AbortSignal.any([requestSignal, sessionSignal])
            : (requestSignal ?? sessionSignal);
        httpThrowIfAborted(signal);
        if (action === "listVaults") {
          const list = sessionContext?.vaults?.list;
          if (typeof list === "function") {
            return {
              data: await list.call(sessionContext.vaults),
              success: true,
            };
          }
          if (typeof bridge.vaultManager?.getVaultList === "function") {
            return { data: bridge.vaultManager.getVaultList(), success: true };
          }
          throw new Error("Vault list is unavailable");
        }
        const vault = await httpGetVault(
          sessionContext,
          typeof safeData.vaultName === "string" ? safeData.vaultName : null
        );
        httpThrowIfAborted(signal);
        if (!vault) {
          return { error: "Vault is locked", success: false };
        }
        const handler = VAULT_ACTIONS.get(action);
        if (!handler) {
          return { error: "Unknown action", success: false };
        }
        return await handler(bridge, safeData, vault, signal);
      }
    );
  } catch (error) {
    return httpPublicError(error);
  }
};
