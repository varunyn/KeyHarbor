import { ArrowRight, FingerprintPattern, Loader2 } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";

import logoUrl from "../assets/icon.png";
import type { TouchIdStatus } from "../project/bridge";
import { runWithCleanup } from "./async-operation";
import { useRendererTranslation } from "./providers";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { useTouchId } from "./use-touch-id";
import { vaultErrorMessage } from "./vault-error-message";

export const LockScreen = () => {
  const { t } = useRendererTranslation();
  const [password, setPassword] = useState("");
  const [unlockError, setUnlockError] = useState("");
  const { setTouchStatus, touchStatus, unlock: unlockTouch } = useTouchId();
  const touchEnabled = touchStatus.enabled;
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const alive = useRef(true);
  const passwordRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    alive.current = true;
    const retire = () => {
      alive.current = false;
    };
    passwordRef.current?.focus();
    window.addEventListener("pagehide", retire);
    return () => {
      window.removeEventListener("pagehide", retire);
      alive.current = false;
    };
  }, []);
  const unlock = async (method: "password" | "touch") => {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setUnlockError("");
    await runWithCleanup(
      async () => {
        try {
          const result =
            method === "password"
              ? await window.keyharbor.vault.unlock(password)
              : await unlockTouch();
          if (!alive.current) {
            return;
          }
          setPassword("");
          if (result.success) {
            await window.keyharbor.navigate("dashboard");
          } else {
            const status =
              "status" in result ? (result.status as TouchIdStatus) : undefined;
            if (method === "touch" && status?.enabled === false) {
              setTouchStatus((prev) => ({ ...prev, enabled: false }));
            }
            const passwordError =
              result.error === "Invalid password"
                ? t("lock.invalidPassword")
                : vaultErrorMessage(result, t("lock.invalidPassword"));
            setUnlockError(
              method === "touch" ? t("lock.touchIdFailed") : passwordError
            );
            passwordRef.current?.focus();
          }
        } catch (error) {
          if (alive.current) {
            setPassword("");
            const passwordError =
              error instanceof Error
                ? error.message
                : t("lock.invalidPassword");
            setUnlockError(
              method === "touch" ? t("lock.touchIdFailed") : passwordError
            );
            passwordRef.current?.focus();
          }
        }
      },
      () => {
        inFlight.current = false;
        if (alive.current) {
          setBusy(false);
        }
      }
    );
  };
  return (
    <main className="flex h-dvh flex-col items-center justify-center p-6">
      <section className="flex w-full max-w-[300px] flex-col items-center text-center">
        <img
          src={logoUrl}
          alt=""
          className="size-20 drop-shadow-md"
          draggable={false}
        />
        <h1
          id="title"
          className="text-foreground mt-5 text-xl font-semibold tracking-tight"
        >
          {t("lock.title")}
        </h1>
        <p id="subtitle" className="text-muted-foreground mt-1 text-[13px]">
          {t("lock.subtitle")}
        </p>
        <form
          id="unlock-form"
          className="mt-7 w-full"
          onSubmit={(e) => {
            e.preventDefault();
            if (password) {
              unlock("password");
            }
          }}
        >
          <div className="relative flex items-center">
            <Input
              id="password"
              ref={passwordRef}
              type="password"
              autoComplete="current-password"
              placeholder={t("lock.passwordPlaceholder")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby="message-container"
              className="bg-background/60 h-9 rounded-full pr-10 pl-4 text-[13px]"
            />
            <Button
              variant="default"
              size="icon"
              className="absolute right-1 size-7 rounded-full"
              id="unlock-btn"
              type="submit"
              disabled={busy || !password}
              aria-label={t("lock.title")}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowRight className="size-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </form>
        <div
          id="message-container"
          className="text-destructive mt-3 min-h-[1.25rem] text-[12px]"
          role={unlockError ? "alert" : undefined}
        >
          {unlockError}
        </div>
        {touchEnabled && (
          <div id="touch-id-actions" className="mt-2">
            <Button
              variant="ghost"
              className="text-muted-foreground hover:text-foreground h-8 gap-2 rounded-full px-3 text-[13px]"
              id="touch-id-btn"
              type="button"
              disabled={busy}
              onClick={() => {
                void unlock("touch");
              }}
            >
              <FingerprintPattern className="size-4" aria-hidden="true" />
              <span id="touch-id-label">{t("lock.touchIdButton")}</span>
            </Button>
          </div>
        )}
      </section>
    </main>
  );
};
