import { Check, Circle } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";

import logoUrl from "../assets/icon.png";
import { VAULT_PASSWORD_MIN_LENGTH } from "../modules/vault-password-policy";
import { useRendererTranslation } from "./providers";
import { Button } from "./ui/button";
import { ModalDialog } from "./ui/modal-dialog";
import { PasswordInput } from "./ui/password-input";
import { cn } from "./ui/utils";
import { vaultErrorMessage } from "./vault-error-message";

const REQUIREMENTS = [
  "length",
  "uppercase",
  "lowercase",
  "number",
  "special",
] as const;

const passwordStrengthWidth = (score: number) => {
  if (score <= 2) {
    return "w-1/3 bg-destructive";
  }
  if (score <= 4) {
    return "w-2/3 bg-warning";
  }
  return "w-full bg-success";
};
export const SetupScreen = () => {
  const { t } = useRendererTranslation();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<{
    text: string;
    kind: "error" | "success";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [cliModal, setCliModal] = useState(false);
  const submitting = useRef(false);
  const alive = useRef(true);
  const navTimer = useRef<number | null>(null);
  const messageTimer = useRef<number | null>(null);
  const checks = useMemo(
    () => [
      password.length >= VAULT_PASSWORD_MIN_LENGTH,
      /[A-Z]/u.test(password),
      /[a-z]/u.test(password),
      /[0-9]/u.test(password),
      /[^A-Za-z0-9]/u.test(password),
    ],
    [password]
  );
  const score = checks.filter(Boolean).length;
  const valid = checks[0] && score >= 4 && password === confirm;
  const announce = (text: string, kind: "error" | "success") => {
    setMessage({ kind, text });
    if (messageTimer.current) {
      window.clearTimeout(messageTimer.current);
    }
    messageTimer.current = window.setTimeout(() => {
      if (alive.current) {
        setMessage(null);
      }
    }, 3000);
  };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      submitting.current = false;
      if (navTimer.current) {
        window.clearTimeout(navTimer.current);
      }
      if (messageTimer.current) {
        window.clearTimeout(messageTimer.current);
      }
    };
  }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current) {
      return;
    }
    if (!valid) {
      announce(t("setup.errors.requirementNotMet"), "error");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setMessage(null);
    const secret = password;
    try {
      const result = await window.keyharbor.vault.setup(secret);
      if (!alive.current) {
        return;
      }
      setPassword("");
      setConfirm("");
      if (!result.success) {
        announce(
          vaultErrorMessage(result, t("setup.errors.requirementNotMet")),
          "error"
        );
        setBusy(false);
        submitting.current = false;
        return;
      }
      announce(t("setup.success"), "success");
      navTimer.current = window.setTimeout(() => {
        (async () => {
          try {
            const status = await window.keyharbor.cli.check();
            if (alive.current) {
              if (status.installed) {
                window.keyharbor.navigate("dashboard");
              } else {
                setCliModal(true);
              }
            }
          } catch {
            if (alive.current) {
              setCliModal(true);
            }
          }
        })();
      }, 1000);
    } catch (error) {
      if (alive.current) {
        setPassword("");
        setConfirm("");
        announce(
          error instanceof Error
            ? error.message
            : t("setup.errors.requirementNotMet"),
          "error"
        );
        setBusy(false);
        submitting.current = false;
      }
    }
  };
  const installCli = async () => {
    if (installing) {
      return;
    }
    setInstalling(true);
    try {
      const result = await window.keyharbor.cli.install();
      if (!alive.current) {
        return;
      }
      if (result.success) {
        setCliModal(false);
        await window.keyharbor.navigate("dashboard");
      } else {
        announce(
          t("setup.cliModal.installError", { error: result.error || "" }),
          "error"
        );
        setInstalling(false);
      }
    } catch (error) {
      if (alive.current) {
        announce(
          t("setup.cliModal.installError", {
            error: error instanceof Error ? error.message : "",
          }),
          "error"
        );
        setInstalling(false);
      }
    }
  };
  const go = () => {
    setCliModal(false);
    window.keyharbor.navigate("dashboard");
  };
  return (
    <main className="flex h-dvh flex-col overflow-x-hidden overflow-y-auto p-6">
      <div className="mx-auto my-auto w-full max-w-[380px] py-8">
        <div className="mb-7 flex flex-col items-center text-center">
          <img
            src={logoUrl}
            alt=""
            className="size-16 drop-shadow-md"
            draggable={false}
          />
          <h1
            id="title"
            className="text-foreground mt-4 text-xl font-semibold tracking-tight"
          >
            {t("setup.cardTitle")}
          </h1>
          <p
            id="subtitle"
            className="text-muted-foreground mt-1.5 text-[13px] leading-relaxed"
          >
            {t("setup.warning.line1")} {t("setup.warning.line2")}
          </p>
        </div>
        <div id="message-container">
          {message && (
            <div
              className={cn(
                "mb-4 rounded-lg px-3 py-2 text-[12px]",
                message.kind === "error"
                  ? "bg-destructive/10 text-destructive"
                  : "bg-success/10 text-success"
              )}
              role={message.kind === "error" ? "alert" : "status"}
            >
              {message.text}
            </div>
          )}
        </div>
        <form
          id="setup-form"
          className="space-y-4"
          onSubmit={(e) => {
            void submit(e);
          }}
        >
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="password"
              id="label-password"
              className="text-foreground text-[13px] font-medium"
            >
              {t("setup.password")}
            </label>
            <PasswordInput
              id="password"
              autoComplete="new-password"
              placeholder={t("setup.passwordPlaceholder")}
              value={password}
              aria-describedby="password-requirements"
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="bg-secondary mt-1 h-1 overflow-hidden rounded-full">
              <div
                className={cn(
                  "h-full transition-all duration-300 motion-reduce:transition-none",
                  password ? passwordStrengthWidth(score) : "w-0"
                )}
                id="strength-bar"
              />
            </div>
            <ul
              id="password-requirements"
              className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1"
            >
              {REQUIREMENTS.map((key, index) => (
                <li
                  className={cn(
                    "flex items-center gap-1.5 text-[12px]",
                    checks[index] ? "text-foreground" : "text-muted-foreground"
                  )}
                  id={`req-${key}`}
                  key={key}
                >
                  {checks[index] ? (
                    <Check
                      className="text-success size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle className="size-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{t(`setup.requirements.${key}`)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="confirm-password"
              id="label-confirm-password"
              className="text-foreground text-[13px] font-medium"
            >
              {t("setup.confirmPassword")}
            </label>
            <PasswordInput
              id="confirm-password"
              autoComplete="new-password"
              placeholder={t("setup.confirmPasswordPlaceholder")}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="default"
            className="mt-2 w-full"
            id="setup-btn"
            disabled={!valid || busy}
          >
            {t(busy ? "setup.creatingVault" : "setup.createVault")}
          </Button>
        </form>
      </div>
      {cliModal && (
        <ModalDialog
          id="cli-install-modal"
          titleId="cli-modal-title"
          title={t("setup.cliModal.title")}
          bodyClassName="lk-form-dialog-body"
          closeDisabled={installing}
          onClose={go}
          footer=<div className="lk-form-dialog-footer">
            <Button
              variant="secondary"
              type="button"
              id="skip-cli-install"
              disabled={installing}
              onClick={go}
            >
              {t("setup.cliModal.skip")}
            </Button>
            <Button
              variant="default"
              type="button"
              id="confirm-cli-install"
              disabled={installing}
              onClick={() => {
                void installCli();
              }}
            >
              {t(
                installing
                  ? "setup.cliModal.installing"
                  : "setup.cliModal.install"
              )}
            </Button>
          </div>
        >
          <p
            id="cli-modal-description"
            className="text-muted-foreground text-[13px] leading-relaxed"
          >
            {t("setup.cliModal.description")}
          </p>
          <div className="border-border bg-secondary/50 mt-4 rounded-lg border p-4 text-[13px]">
            <strong
              id="cli-features-title"
              className="text-foreground block font-semibold"
            >
              {t("setup.cliModal.features")}
            </strong>
            <ul className="text-muted-foreground mt-2 list-disc space-y-1 pl-5">
              <li id="cli-feature1">{t("setup.cliModal.feature1")}</li>
              <li id="cli-feature2">{t("setup.cliModal.feature2")}</li>
              <li id="cli-feature3">{t("setup.cliModal.feature3")}</li>
            </ul>
          </div>
        </ModalDialog>
      )}
    </main>
  );
};
