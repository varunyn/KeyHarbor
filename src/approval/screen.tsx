import { Lock } from "lucide-react";
import React, { useCallback, useEffect, useRef, useState } from "react";

import { APPROVAL_TIMEOUT_MS } from "../modules/approval-timeouts";
import { SECRET_CREATION_TIMEOUT_MS } from "../modules/secret-creation";
import type { ApprovalRequest } from "../project/bridge";
import { useRendererTranslation } from "../renderer/providers";
import { Button } from "../renderer/ui/button";
import { SecretValueField } from "./secret-value-field";

interface ApprovalState {
  responded: boolean;
  request: ApprovalRequest | null;
  timeLeft: number;
}
const approvalListeners = new Set<(request: ApprovalRequest) => void>();
let latestApproval: ApprovalRequest | null = null;
let approvalUnsubscribe: (() => void) | null = null;
// Register during module evaluation: Electron sends approval:data from did-finish-load,
// which can precede React mounting and the asynchronous translation request.
const attachApprovalListener = () => {
  if (approvalUnsubscribe || !window.keyharbor?.approval) {
    return;
  }
  approvalUnsubscribe = window.keyharbor.approval.onData((request) => {
    latestApproval = request;
    for (const listener of approvalListeners) {
      listener(request);
    }
  });
};
if (typeof window !== "undefined") {
  attachApprovalListener();
  window.addEventListener("pagehide", () => {
    approvalUnsubscribe?.();
    approvalUnsubscribe = null;
    approvalListeners.clear();
    latestApproval = null;
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      attachApprovalListener();
    }
  });
}
const isAgentApproval = (request: ApprovalRequest | null): boolean =>
  request?.action === "connect" || request?.action === "use";

const AgentApprovalDetails = ({
  request,
  row,
}: {
  request: ApprovalRequest | null;
  row: (id: string, label: string, value?: React.ReactNode) => React.ReactNode;
}) => {
  const { t } = useRendererTranslation();
  if (!request || !isAgentApproval(request)) {
    return null;
  }
  return (
    <>
      {row("destination", "approval.destination", request.origin)}
      {row(
        "methods",
        "approval.methods",
        request.method ?? request.methods?.join(", ")
      )}
      {row(
        "paths",
        "approval.paths",
        request.path ?? request.pathPrefixes?.join(", ")
      )}
      {request.action === "use" &&
        row(
          "body-size",
          "approval.bodySize",
          t("approval.byteCount", { count: request.bodyBytes ?? 0 })
        )}
      {request.allowPrivateNetwork && (
        <p className="mt-[12px] text-[12px] leading-normal text-[var(--warning)]">
          {t("approval.privateNetwork")}
        </p>
      )}
      {request.customTrust && (
        <p className="mt-[12px] text-[12px] leading-normal text-[var(--warning)]">
          {t("approval.customTrust")}
        </p>
      )}
      {request.bodyPreview && (
        <details className="mt-[12px] text-[12px]">
          <summary className="text-muted-foreground focus-visible:outline-ring cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2">
            {t("approval.bodyPreview")}
          </summary>
          <pre className="mt-[8px] block font-mono leading-normal [overflow-wrap:anywhere] whitespace-pre-wrap">
            {request.bodyPreview}
          </pre>
        </details>
      )}
      {request.requestDigest && (
        <details className="mt-[12px] text-[12px]">
          <summary className="text-muted-foreground focus-visible:outline-ring cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2">
            {t("approval.requestDigest")}
          </summary>
          <code className="mt-[8px] block font-mono leading-normal [overflow-wrap:anywhere] whitespace-pre-wrap">
            {request.requestDigest}
          </code>
        </details>
      )}
    </>
  );
};

const approvalTimeoutSeconds = (request: ApprovalRequest | null) => {
  if (request?.action === "createSecret") {
    return SECRET_CREATION_TIMEOUT_MS / 1000;
  }
  return APPROVAL_TIMEOUT_MS / 1000;
};

const approvalTitle = {
  connect: "approval.agentTitle",
  createSecret: "approval.createSecretTitle",
  read: "approval.title",
  use: "approval.agentTitle",
  write: "approval.title",
};

/** Lists every requested key: approval grants all of them, so none may be hidden. */
const approvalKeyList = (keys: string[] | undefined) =>
  keys?.length ? (
    <ul className="m-0 list-none p-0">
      {keys.map((key) => (
        <li key={key}>{key}</li>
      ))}
    </ul>
  ) : undefined;

export const ApprovalScreen = () => {
  const { t } = useRendererTranslation();
  const [state, setState] = useState<ApprovalState>({
    request: latestApproval,
    responded: false,
    timeLeft: approvalTimeoutSeconds(latestApproval),
  });
  const responded = useRef(false);
  const timer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  // Focus the dialog rather than Approve so a stray Enter or Space cannot grant access.
  const dialogRef = useRef<HTMLElement>(null);
  const valueRef = useRef("");
  const [hasValue, setHasValue] = useState(false);
  const requestRef = useRef<ApprovalRequest | null>(latestApproval);
  useEffect(() => {
    const receive = (request: ApprovalRequest) => {
      if (request.channel && request.channel === requestRef.current?.channel) {
        return;
      }
      responded.current = false;
      valueRef.current = "";
      setHasValue(false);
      requestRef.current = request;
      setState({
        request,
        responded: false,
        timeLeft: approvalTimeoutSeconds(request),
      });
      if (request.action !== "createSecret") {
        dialogRef.current?.focus();
      }
    };
    approvalListeners.add(receive);
    if (
      latestApproval &&
      latestApproval.channel !== requestRef.current?.channel
    ) {
      receive(latestApproval);
    }
    return () => {
      approvalListeners.delete(receive);
      if (timer.current) {
        window.clearInterval(timer.current);
      }
      if (closeTimer.current) {
        window.clearTimeout(closeTimer.current);
      }
    };
  }, []);
  const respond = useCallback((approved: boolean) => {
    const request = requestRef.current;
    if (responded.current || !request?.channel) {
      return;
    }
    const secretValue =
      approved && request.action === "createSecret"
        ? valueRef.current
        : undefined;
    if (approved && request.action === "createSecret" && !secretValue) {
      return;
    }
    valueRef.current = "";
    responded.current = true;
    setState((current) => ({ ...current, responded: true }));
    if (timer.current) {
      window.clearInterval(timer.current);
    }
    const { channel } = request;
    window.setTimeout(
      () => window.keyharbor.approval.respond(approved, channel, secretValue),
      50
    );
    closeTimer.current = window.setTimeout(() => window.close(), 300);
  }, []);
  useEffect(() => {
    if (!state.request) {
      return;
    }
    const started = Date.now();
    timer.current = window.setInterval(() => {
      const left = Math.max(
        0,
        approvalTimeoutSeconds(state.request) - (Date.now() - started) / 1000
      );
      setState((current) => ({ ...current, timeLeft: left }));
      if (left <= 0) {
        respond(false);
      }
    }, 200);
    return () => {
      if (timer.current) {
        window.clearInterval(timer.current);
      }
    };
  }, [state.request, respond]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        respond(false);
      }
    };
    document.addEventListener("keydown", key);
    const focus = () => {
      if (requestRef.current?.action !== "createSecret") {
        dialogRef.current?.focus();
      }
    };
    window.addEventListener("focus", focus);
    return () => {
      document.removeEventListener("keydown", key);
      window.removeEventListener("focus", focus);
    };
  }, [respond]);
  const { request } = state;
  const isSecretCreation = request?.action === "createSecret";
  const agentRequest = isAgentApproval(request);
  const actionLabel = {
    connect: "approval.actionTextConnect",
    createSecret: "approval.createSecretTitle",
    read: "approval.actionTextRead",
    use: "approval.actionTextUse",
    write: "approval.actionTextWrite",
  }[request?.action ?? "read"];
  const progress = Math.max(
    0,
    (state.timeLeft / approvalTimeoutSeconds(request)) * 100
  );
  const row = (id: string, label: string, value?: React.ReactNode) => (
    <div className="mb-[8px] flex gap-[10px] last:mb-0" key={id}>
      <div
        className="text-muted-foreground w-[45%] max-w-[128px] shrink-0 font-semibold"
        id={`label-${id}`}
      >
        {t(label)}
      </div>
      <div
        className="text-foreground min-w-0 flex-1 [overflow-wrap:anywhere]"
        id={`${id}-value`}
      >
        {value || "-"}
      </div>
    </div>
  );
  return (
    <main className="flex h-dvh flex-col items-center justify-center p-[20px]">
      <section
        ref={dialogRef}
        tabIndex={-1}
        aria-labelledby="title"
        className="border-border bg-card text-foreground flex max-h-full w-full max-w-[520px] flex-col rounded-[8px] border border-solid p-[20px] focus-visible:outline-none"
      >
        <div className="flex shrink-0 gap-[8px]">
          <Lock className="mb-[20px] size-[28px] shrink-0" aria-hidden="true" />
          <h2 className="mt-[2px] text-[20px] font-semibold" id="title">
            {t(approvalTitle[request?.action ?? "read"])}
          </h2>
        </div>
        <div className="bg-secondary mb-[20px] h-[4px] shrink-0 overflow-hidden">
          <div
            className="h-full bg-[var(--warning)]"
            id="timeout-progress"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div
          className="bg-secondary mb-[20px] min-h-0 flex-[0_1_auto] overflow-y-auto rounded-[8px] px-[16px] py-[12px]"
          id="approval-details"
        >
          {row("vault", "approval.vault", request?.vaultName)}
          {row("project", "approval.project", request?.projectName)}
          {row("environment", "approval.environment", request?.environmentName)}
          {row("keys", "approval.keys", approvalKeyList(request?.keys))}
          {!isSecretCreation &&
            row("action", "approval.action", t(actionLabel))}
          <AgentApprovalDetails request={request} row={row} />
        </div>
        {agentRequest && (
          <p className="text-muted-foreground mb-[16px] shrink-0 text-[12px] leading-normal">
            {t("approval.agentNote")}
          </p>
        )}
        {isSecretCreation && (
          <SecretValueField
            key={request?.channel}
            disabled={state.responded}
            onValueChange={(value) => {
              valueRef.current = value;
              setHasValue(value.length > 0);
            }}
          />
        )}
        <div className="flex shrink-0 gap-[15px]">
          <Button
            type="button"
            className="h-[40px] flex-1 text-[14px]"
            variant="destructive"
            id="deny-btn"
            disabled={!request || state.responded}
            onClick={() => respond(false)}
          >
            {t("approval.deny")}
          </Button>
          <Button
            type="button"
            className="h-[40px] flex-1 text-[14px]"
            id="approve-btn"
            disabled={
              !request || state.responded || (isSecretCreation && !hasValue)
            }
            onClick={() => respond(true)}
          >
            {t(isSecretCreation ? "approval.saveSecret" : "approval.approve")}
          </Button>
        </div>
      </section>
    </main>
  );
};
