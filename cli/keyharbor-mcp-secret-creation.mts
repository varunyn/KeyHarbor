import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";

import {
  CLIENT_CAPABILITIES_META_KEY,
  inputRequired,
  inputResponse,
} from "@modelcontextprotocol/server";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import {
  isSecretCreationKey,
  SECRET_CREATION_TIMEOUT_MS,
} from "../src/modules/secret-creation.js";
import {
  callKeyHarbor,
  isToolError,
  optionalEnvironment,
  optionalVault,
  projectName,
  requestData,
  toolError,
  toolResult,
} from "./keyharbor-mcp-protocol.mjs";
import type { ToolCall } from "./keyharbor-mcp-protocol.mjs";

const LOOPBACK_HOST = "127.0.0.1";
const HANDOFF_INPUT = "openKeyHarbor";
const boundAddress = z.object({ port: z.number() });
const entryId = z.uuid();
const urlCapability = z.object({
  elicitation: z.object({ url: z.object({}) }),
});
const modernCapabilities = z.object({
  [CLIENT_CAPABILITIES_META_KEY]: urlCapability,
});

interface PendingEntry {
  claimed: boolean;
  data: string;
  result: Promise<CallToolResult>;
  close: () => void;
}

const beginHandoff = async (
  data: ReturnType<typeof requestData>,
  create: (signal: AbortSignal) => Promise<CallToolResult>,
  entries: Map<string, PendingEntry>,
  requestSignal: AbortSignal
) => {
  const id = randomUUID();
  const path = `/open-keyharbor/${id}`;
  const controller = new AbortController();
  const browser = new EventTarget();
  let host = "";
  const listener = createServer((request, response) => {
    if (
      request.method !== "GET" ||
      request.url !== path ||
      request.headers.host !== host
    ) {
      response.writeHead(404).end();
      return;
    }
    // The browser only signals KeyHarbor to show its approval window.
    response.writeHead(204, { "Cache-Control": "no-store" }).end();
    browser.dispatchEvent(new Event("open"));
  });
  try {
    listener.listen(0, LOOPBACK_HOST);
    await once(listener, "listening");
  } catch {
    listener.close();
    return null;
  }
  const address = boundAddress.safeParse(listener.address());
  if (!address.success || requestSignal.aborted) {
    listener.close();
    return null;
  }
  host = `${LOOPBACK_HOST}:${address.data.port}`;
  const waitForBrowser = async () => {
    try {
      await once(browser, "open", { signal: controller.signal });
      return await create(controller.signal);
    } catch {
      return toolError("Secret entry expired or was cancelled.");
    }
  };
  const result = waitForBrowser();
  const deadline = AbortSignal.timeout(SECRET_CREATION_TIMEOUT_MS);
  const close = () => {
    deadline.removeEventListener("abort", close);
    requestSignal.removeEventListener("abort", close);
    entries.delete(id);
    controller.abort();
    listener.close();
    listener.closeAllConnections();
  };
  deadline.addEventListener("abort", close, { once: true });
  requestSignal.addEventListener("abort", close, { once: true });
  listener.on("error", close);
  listener.unref();
  entries.set(id, {
    claimed: false,
    close,
    data: JSON.stringify(data),
    result,
  });
  return { id, url: `http://${host}${path}` };
};

export const registerSecretCreation = (server: McpServer, client: ToolCall) => {
  const entries = new Map<string, PendingEntry>();
  server.registerTool(
    "create_secret",
    {
      annotations: {
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
        readOnlyHint: false,
      },
      description:
        "Create a new secret with its value entered privately in the KeyHarbor desktop app. Pass only the Project, key name, and optional Vault and Environment selectors. Tell the user to paste and save in KeyHarbor. The value never travels through MCP. Fails if the key already exists in that Environment.",
      inputSchema: z.strictObject({
        environmentName: optionalEnvironment,
        key: z
          .string()
          .refine(isSecretCreationKey)
          .describe("New secret key name."),
        projectName,
        vaultName: optionalVault,
      }),
      outputSchema: z.object({ success: z.literal(true) }),
      title: "Create a secret privately",
    },
    async (
      { environmentName, key, projectName: project, vaultName },
      { mcpReq }
    ) => {
      const data = requestData(
        vaultName,
        { key, projectName: project },
        environmentName
      );
      const state = mcpReq.requestState();
      if (state !== undefined) {
        const parsed = entryId.safeParse(state);
        const entry = parsed.success ? entries.get(parsed.data) : undefined;
        if (!entry || entry.claimed || entry.data !== JSON.stringify(data)) {
          return toolError("Secret entry request is invalid or expired.");
        }
        const response = inputResponse(mcpReq.inputResponses, HANDOFF_INPUT);
        if (
          response.kind !== "elicit" ||
          response.action !== "accept" ||
          mcpReq.signal.aborted
        ) {
          entry.close();
          return toolError("Secret entry was cancelled.");
        }
        entry.claimed = true;
        mcpReq.signal.addEventListener("abort", entry.close, { once: true });
        try {
          return await entry.result;
        } finally {
          mcpReq.signal.removeEventListener("abort", entry.close);
          entry.close();
        }
      }
      const create = async (signal: AbortSignal) => {
        const response = await callKeyHarbor(
          client,
          "createSecret",
          data,
          signal
        );
        return isToolError(response) ? response : toolResult({ success: true });
      };
      const supportsUrl = mcpReq.envelope
        ? modernCapabilities.safeParse(mcpReq.envelope).success
        : urlCapability.safeParse(server.server.getClientCapabilities())
            .success;
      if (supportsUrl) {
        const handoff = await beginHandoff(
          data,
          create,
          entries,
          mcpReq.signal
        );
        if (handoff) {
          return inputRequired({
            inputRequests: {
              [HANDOFF_INPUT]: inputRequired.elicitUrl({
                message:
                  "Open this local link to show the KeyHarbor prompt. Paste the value and save in KeyHarbor.",
                url: handoff.url,
              }),
            },
            requestState: handoff.id,
          });
        }
      }
      return await create(mcpReq.signal);
    }
  );
};
