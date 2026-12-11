import type { CallToolResult } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { ENVIRONMENT_NAME_PATTERN } from "./keyharbor-arguments.js";

export type ToolCall = (
  action: string,
  data: Record<string, unknown>,
  signal?: AbortSignal
) => Promise<unknown>;

export const optionalVault = z
  .string()
  .min(1)
  .optional()
  .describe("Vault name. Omit to use the System vault.");
export const optionalEnvironment = z
  .string()
  .regex(ENVIRONMENT_NAME_PATTERN)
  .optional()
  .describe(
    "Environment name. Omit to use the Project's fixed default Environment. Never inferred from the desktop selection or NODE_ENV."
  );
export const projectName = z
  .string()
  .min(1)
  .describe("KeyHarbor project name.");
export const secretKey = z.string().min(1).describe("Secret key.");

export const toolError = (message: string): CallToolResult => ({
  content: [{ text: message, type: "text" }],
  isError: true,
});

export const toolResult = (data: Record<string, unknown>): CallToolResult => ({
  content: [{ text: JSON.stringify(data), type: "text" }],
  structuredContent: data,
});

export const isToolError = (value: unknown): value is CallToolResult =>
  Boolean(
    value &&
    typeof value === "object" &&
    (value as { isError?: unknown }).isError === true
  );

/**
 * Omits the Environment selector entirely when it was not supplied so the
 * server applies its fixed default instead of the caller guessing one.
 */
export const requestData = (
  vaultName: string | undefined,
  data: Record<string, unknown> = {},
  environmentName?: string
) => {
  const request = { ...data };
  if (vaultName) {
    request.vaultName = vaultName;
  }
  if (environmentName !== undefined) {
    request.environmentName = environmentName;
  }
  return request;
};

export const callKeyHarbor = async (
  client: ToolCall,
  action: string,
  data: Record<string, unknown> = {},
  signal?: AbortSignal
): Promise<unknown> => {
  try {
    const response = (await client(action, data, signal)) as
      | { success?: boolean; data?: unknown; error?: string }
      | undefined;
    if (!response?.success) {
      return toolError(response?.error || "KeyHarbor request failed");
    }
    return response.data;
  } catch (error) {
    return toolError(error instanceof Error ? error.message : String(error));
  }
};
