import type { IncomingMessage, Server, ServerResponse } from "node:http";

import type { AgentProxySessionInfo } from "./agent-proxy-contracts";
import type {
  HttpActionResponse,
  HttpApprovalCallback,
  HttpLogger,
  HttpManager,
  HttpSession,
} from "./http-server-contracts";
import { httpHandleAction } from "./http-server-dispatch";
import {
  httpGenerateAuthToken,
  httpHandleRequest,
  httpStart,
  httpStop,
} from "./http-server-transport";

class HttpServer {
  vaultManager: HttpManager | null;
  logger: HttpLogger | null;
  vaultSession: HttpSession | null;
  server: Server | null;
  port: number;
  host: string;
  authToken: string;
  approvalCallback: HttpApprovalCallback | null;
  agentProxy: {
    close: (sessionId: string) => void;
    createSession: (
      data: unknown,
      requestSignal?: AbortSignal | null
    ) => Promise<AgentProxySessionInfo>;
  } | null;
  constructor(
    vaultManager: HttpManager | null,
    logger: HttpLogger | null,
    vaultSession: HttpSession | null = null
  ) {
    // Used only for Vault names and the listVaults fallback. Admission is
    // always derived from the bound VaultSession.
    this.vaultManager = vaultManager;
    this.logger = logger;
    this.vaultSession = null;
    this.server = null;
    this.port = 0;
    this.host = "localhost";
    this.authToken = httpGenerateAuthToken();
    this.approvalCallback = null;
    this.agentProxy = null;
    if (vaultSession) {
      this.bindVaultSession(vaultSession);
    }
  }
  bindVaultSession(vaultSession: HttpSession | null) {
    if (
      !vaultSession ||
      typeof vaultSession.withActiveSession !== "function" ||
      typeof vaultSession.snapshot !== "function"
    ) {
      throw new TypeError(
        "VaultSession must provide withActiveSession() and snapshot()"
      );
    }
    this.vaultSession = vaultSession;
    return this;
  }
  bindAgentProxy(coordinator: NonNullable<HttpServer["agentProxy"]>) {
    this.agentProxy = coordinator;
    return this;
  }
  setApprovalCallback(handler: HttpApprovalCallback) {
    this.approvalCallback = handler;
  }
  // Preserve asynchronous rejection when constructing or binding the server fails.
  async start(): ReturnType<typeof httpStart> {
    return await httpStart(this);
  }
  // Preserve the Promise-returning shutdown API, including synchronous failures.
  async stop(): Promise<void> {
    return await httpStop(this);
  }
  async handleRequest(
    req: IncomingMessage,
    res: ServerResponse
  ): ReturnType<typeof httpHandleRequest> {
    return await httpHandleRequest(this, req, res);
  }
  async handleAction(
    action: unknown,
    data: unknown,
    requestSignal: AbortSignal | null = null
  ): Promise<HttpActionResponse> {
    return await httpHandleAction(this, action, data, requestSignal);
  }
}
export = HttpServer;
