import { randomBytes } from "node:crypto";
import path from "node:path";

import { BrowserWindow, ipcMain, nativeTheme } from "electron";

import type { ApprovalRequest as RendererApprovalRequest } from "../project/bridge";
import type { AgentProxyApprovalRequest } from "./agent-proxy-contracts";
import { notifyApproval } from "./approval-notification";
import { APPROVAL_TIMEOUT_MS } from "./approval-timeouts";
import type {
  HttpApprovalDecision,
  HttpApprovalRequest,
} from "./http-server-contracts";
import type I18n = require("./i18n");
import type Logger = require("./logger");
import { isSecretCreationValue } from "./secret-creation";

export type ApprovalRequest = Partial<Omit<HttpApprovalRequest, "action">> &
  Partial<Omit<AgentProxyApprovalRequest, keyof HttpApprovalRequest>> & {
    action?:
      | HttpApprovalRequest["action"]
      | AgentProxyApprovalRequest["action"];
  };

interface ApprovalWindowDependencies {
  getThemeBackgroundColor: (dark: boolean) => string;
  i18n: I18n | null;
  loadRendererPage: (window: BrowserWindow, page: string) => Promise<void>;
  logger: Logger | null;
  mainWindow: BrowserWindow | null;
  openExternalSafely: (url: string) => void;
  pendingApprovals: Map<string, BrowserWindow>;
  screenCaptureProtection: () => boolean;
  updateTrayMenu: () => void;
}

export const showDesktopApproval = (
  request: ApprovalRequest,
  signal: AbortSignal | null,
  {
    getThemeBackgroundColor,
    i18n,
    loadRendererPage,
    logger,
    mainWindow,
    openExternalSafely,
    pendingApprovals,
    screenCaptureProtection,
    updateTrayMenu,
  }: ApprovalWindowDependencies
): Promise<HttpApprovalDecision> => {
  const projectName = request?.projectName || "";
  const keys = Array.isArray(request?.keys) ? request.keys : [];
  const action = request.action ?? "read";
  const isAgentRequest = action === "connect" || action === "use";
  const isSecretCreation = action === "createSecret";
  const standardHeight = isSecretCreation ? 530 : 390;
  const logAction = isSecretCreation ? "write" : action;
  // Convert native window, IPC, and abort events into one settled approval decision.
  // eslint-disable-next-line promise/avoid-new
  return new Promise<HttpApprovalDecision>((resolve) => {
    let approvalWindow: InstanceType<typeof BrowserWindow> | null = null;
    let isResolved = false;
    let channelName = "";
    let responseHandler:
      | ((event: Electron.IpcMainEvent, ...reply: unknown[]) => void)
      | null = null;
    let abortHandler: (() => void) | null = null;
    let dismissNotification: (() => void) | undefined;

    let approvalDeadline: ReturnType<typeof setTimeout> | null = null;

    const targetLog = {
      action: logAction,
      environmentId: request.environmentId ?? undefined,
      environmentName: request.environmentName ?? undefined,
      projectName,
      vaultId: request?.vaultId ?? null,
      vaultInstanceId: request?.vaultInstanceId ?? null,
    };

    const cleanup = () => {
      pendingApprovals.delete(channelName);
      updateTrayMenu();
      dismissNotification?.();
      dismissNotification = undefined;
      if (approvalDeadline) {
        clearTimeout(approvalDeadline);
      }
      if (channelName && responseHandler) {
        try {
          ipcMain.removeListener(channelName, responseHandler);
        } catch {
          // Best-effort desktop cleanup must not replace the primary action result.
        }
      }
      if (signal && abortHandler) {
        signal.removeEventListener("abort", abortHandler);
      }
      if (approvalWindow && !approvalWindow.isDestroyed()) {
        approvalWindow.close();
        approvalWindow = null;
      }
    };

    const doResolve = (result: HttpApprovalDecision) => {
      if (isResolved) {
        return;
      }
      isResolved = true;
      cleanup();
      resolve(result);
    };

    // A closed session or a disconnected client cancels the prompt.
    abortHandler = () =>
      doResolve({ approved: false, reason: "Request cancelled" });
    if (signal?.aborted) {
      abortHandler();
      return;
    }
    signal?.addEventListener("abort", abortHandler, { once: true });
    // Every approval auto-denies at one deadline; clients wait slightly longer.
    approvalDeadline = setTimeout(
      () => doResolve({ approved: false, reason: "Approval expired" }),
      APPROVAL_TIMEOUT_MS
    );

    try {
      approvalWindow = new BrowserWindow({
        alwaysOnTop: true,
        backgroundColor: getThemeBackgroundColor(
          nativeTheme.shouldUseDarkColors
        ),
        frame: false,
        height: isAgentRequest ? 650 : standardHeight,
        icon: path.join(__dirname, "..", "assets", "icon.png"),
        // macOS never gives keyboard focus to a modal child of a hidden main
        // window, so a secret-entry prompt stays independent and takes focus.
        modal: !isSecretCreation,
        parent: isSecretCreation ? undefined : (mainWindow ?? undefined),
        resizable: false,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          preload: path.join(__dirname, "..", "preload.js"),
        },
        width: isAgentRequest ? 560 : 450,
      });
      if (isSecretCreation) {
        approvalWindow.setContentProtection(screenCaptureProtection());
      }

      const rendererLoad = loadRendererPage(approvalWindow, "approval.html");

      if (process.platform === "win32") {
        approvalWindow.setMenu(null);
      }

      channelName = `approval-response-${randomBytes(16).toString("hex")}`;

      responseHandler = (event, ...reply) => {
        if (!approvalWindow || approvalWindow.isDestroyed()) {
          return;
        }
        if (
          event.sender !== approvalWindow.webContents ||
          event.senderFrame !== approvalWindow.webContents.mainFrame
        ) {
          return;
        }
        // The key ARRAY is passed so every structured access event carries
        // one exact key, matching usage views on fields rather than substrings.
        const [approved, secretValue] = reply;
        if (approved === true) {
          if (isSecretCreation) {
            if (isSecretCreationValue(secretValue)) {
              doResolve({ approved: true, secretValue });
            }
          } else {
            doResolve({ approved: true });
          }
        } else {
          if (!isAgentRequest) {
            logger?.logAccess(
              `Access denied (${logAction})`,
              projectName,
              keys,
              {
                ...targetLog,
                outcome: "denied",
              }
            );
          }
          doResolve({ approved: false, reason: "User denied" });
        }
      };

      ipcMain.on(channelName, responseHandler);

      approvalWindow.webContents.setWindowOpenHandler(({ url }) => {
        openExternalSafely(url);
        return { action: "deny" };
      });

      approvalWindow.webContents.on("will-navigate", (event, url) => {
        if (url.startsWith("file://")) {
          return;
        }
        event.preventDefault();
        openExternalSafely(url);
      });

      approvalWindow.on("close", () => {
        if (!isResolved) {
          if (!isAgentRequest) {
            logger?.logAccess(
              `Access denied (${logAction})`,
              projectName,
              keys,
              {
                ...targetLog,
                outcome: "denied",
              }
            );
          }
          doResolve({ approved: false, reason: "Dialog closed" });
        }
      });

      approvalWindow.webContents.once("did-finish-load", () => {
        if (isResolved || !approvalWindow || approvalWindow.isDestroyed()) {
          return;
        }
        pendingApprovals.set(channelName, approvalWindow);
        updateTrayMenu();
        const approvalData: RendererApprovalRequest = {
          action,
          allowPrivateNetwork: request.allowPrivateNetwork,
          bodyBytes: request.bodyBytes,
          bodyPreview: request.bodyPreview,
          channel: channelName,
          customTrust: request.customTrust,
          environmentId: request.environmentId ?? undefined,
          environmentName: request.environmentName ?? undefined,
          keys,
          method: request.method,
          methods: request.methods,
          origin: request.origin,
          path: request.path,
          pathPrefixes: request.pathPrefixes,
          projectName,
          requestDigest: request.requestDigest,
          vaultName: request.vaultName,
        };
        approvalWindow.webContents.send("approval:data", approvalData);
        if (isSecretCreation) {
          // The user is in another app; without focus the first paste lands there.
          approvalWindow.focus();
          approvalWindow.webContents.focus();
        }
        dismissNotification = notifyApproval(
          approvalWindow,
          i18n?.t("approval.notificationTitle") ?? "KeyHarbor approval needed",
          i18n?.t("approval.notificationBody") ??
            "Open KeyHarbor to review a pending access request.",
          () =>
            logger?.logApp(
              "Approval notification unavailable; desktop review remains open"
            )
        );
      });

      // eslint-disable-next-line promise/prefer-await-to-then -- This callback settles the native window's approval promise.
      void rendererLoad.catch(() => {
        doResolve({
          approved: false,
          reason: "Failed to load approval dialog",
        });
      });
    } catch (error) {
      doResolve({ approved: false, reason: `Error: ${error.message}` });
    }
  });
};
