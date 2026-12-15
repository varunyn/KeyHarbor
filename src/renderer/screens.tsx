import React, { useCallback, useEffect, useRef, useState } from "react";

import { VAULT_PASSWORD_MIN_LENGTH } from "../modules/vault-password-policy";
import type { AppSettings } from "../project/bridge";
import { runWithCleanup } from "./async-operation";
import { AutoLockTimeoutRow } from "./auto-lock-timeout-row";
import { notificationManager } from "./notifications";
import { useRendererTranslation } from "./providers";
import { SettingsPage, SettingsRow, SettingsSection } from "./settings-layout";
import {
  CloseBehaviorSelect,
  LanguageSelect,
  ThemeSelect,
  VaultSyncIntervalSelect,
} from "./settings-selects";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ModalDialog } from "./ui/modal-dialog";
import { PasswordInput } from "./ui/password-input";
import { Switch } from "./ui/switch";
import { UpdateSettingsRow } from "./update-settings-row";
import { useTouchId } from "./use-touch-id";
import { useVaultSession } from "./use-vault-session";
import { vaultErrorMessage } from "./vault-error-message";

export const SettingsScreen = () => {
  const { t } = useRendererTranslation();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  useEffect(
    () =>
      window.keyharbor.settings.onCloseBehaviorChanged((closeBehavior) => {
        setSettings((current) =>
          current ? { ...current, closeBehavior } : current
        );
      }),
    []
  );
  const {
    busy: touchBusy,
    setEnabled: setTouchIdEnabled,
    setTouchStatus: setTouch,
    touchStatus: touch,
  } = useTouchId({ autoFetch: false });
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [passwords, setPasswords] = useState({
    confirm: "",
    current: "",
    next: "",
  });
  const [deleteText, setDeleteText] = useState("");
  const [modalBusy, setModalBusy] = useState(false);
  const alive = useRef(true);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const writeId = useRef(0);
  const sessionEpoch = useRef(0);
  const modalEpoch = useRef(0);
  const modalBusyRef = useRef(false);
  const clearDrafts = useCallback(() => {
    modalEpoch.current += 1;
    modalBusyRef.current = false;
    setModalBusy(false);
    setPasswords({ confirm: "", current: "", next: "" });
    setDeleteText("");
    setPasswordOpen(false);
    setDeleteOpen(false);
  }, []);
  useVaultSession({
    onChange: ({ snapshot, vaultChanged }) => {
      if (snapshot.state !== "active" || vaultChanged) {
        sessionEpoch.current += 1;
        clearDrafts();
      }
    },
  });
  useEffect(() => {
    alive.current = true;
    let live = true;
    const retire = () => {
      live = false;
      alive.current = false;
      sessionEpoch.current += 1;
      writeId.current += 1;
      modalEpoch.current += 1;
      modalBusyRef.current = false;
    };
    window.addEventListener("pagehide", retire);
    (async () => {
      const operation = sessionEpoch.current;
      try {
        const [loaded, status] = await Promise.all([
          window.keyharbor.settings.get(),
          window.keyharbor.touchId.getStatus(),
        ]);
        if (!live || operation !== sessionEpoch.current) {
          return;
        }
        setSettings(loaded);
        setTouch(status);
        if (loaded.__loadStatus === "reset") {
          notificationManager.error(
            t("settings.notifications.resetDueToError")
          );
        } else if (loaded.__loadStatus === "repaired") {
          notificationManager.success(t("settings.notifications.repaired"));
        }
      } catch {
        if (live) {
          notificationManager.error(t("settings.notifications.failedToLoad"));
        }
      }
    })();
    return () => {
      retire();
      window.removeEventListener("pagehide", retire);
    };
  }, [setTouch, t]);
  const persist = useCallback(
    (next: AppSettings) => {
      setSettings(next);
      writeId.current += 1;
      const revision = writeId.current;
      const context = sessionEpoch.current;
      const previousWrite = writeQueue.current;
      writeQueue.current = (async () => {
        try {
          await previousWrite;
        } catch {
          // A failed queued write must not prevent later settings writes.
        }
        try {
          if (!alive.current || context !== sessionEpoch.current) {
            return;
          }
          const result = await window.keyharbor.settings.set(next);
          if (
            !alive.current ||
            context !== sessionEpoch.current ||
            revision !== writeId.current
          ) {
            return;
          }
          if (result.success) {
            notificationManager.success(t("settings.notifications.saved"));
          } else {
            notificationManager.error(t("settings.notifications.saveFailed"));
          }
        } catch {
          if (alive.current && revision === writeId.current) {
            notificationManager.error(t("settings.notifications.saveFailed"));
          }
        }
      })();
    },
    [t]
  );
  const patch = <K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K]
  ) => {
    if (!settings) {
      return;
    }
    persist({ ...settings, [key]: value });
  };
  const setAuto = (key: "enabled" | "timeout", value: boolean | number) => {
    if (!settings) {
      return;
    }
    persist({ ...settings, autoLock: { ...settings.autoLock, [key]: value } });
  };
  const changeTouch = async (enabled: boolean) => {
    if (touchBusy) {
      return;
    }
    const epoch = sessionEpoch.current;
    const result = await setTouchIdEnabled(enabled);
    if (!alive.current || epoch !== sessionEpoch.current) {
      return;
    }
    if (result.success) {
      notificationManager.success(
        t(
          enabled
            ? "settings.notifications.touchIdEnabled"
            : "settings.notifications.touchIdDisabled"
        )
      );
    } else {
      notificationManager.error(
        result.error || t("settings.notifications.touchIdFailed")
      );
    }
  };
  const submitPassword = async () => {
    if (modalBusyRef.current) {
      return;
    }
    const { current, next, confirm } = passwords;
    if (!current) {
      return notificationManager.error(
        t("settings.changePasswordModal.invalidCurrent")
      );
    }
    if (next !== confirm) {
      return notificationManager.error(
        t("settings.changePasswordModal.mismatch")
      );
    }
    if (next.length < VAULT_PASSWORD_MIN_LENGTH) {
      return notificationManager.error(t("setup.requirements.length"));
    }
    modalBusyRef.current = true;
    setModalBusy(true);
    const session = sessionEpoch.current;
    const operation = modalEpoch.current;
    await runWithCleanup(
      async () => {
        try {
          const result = await window.keyharbor.vault.changePassword(
            current,
            next
          );
          if (
            !alive.current ||
            session !== sessionEpoch.current ||
            operation !== modalEpoch.current
          ) {
            return;
          }
          if (result.success) {
            notificationManager.success(
              t("settings.changePasswordModal.success")
            );
            clearDrafts();
          } else {
            notificationManager.error(
              vaultErrorMessage(
                result,
                t("settings.changePasswordModal.invalidCurrent")
              )
            );
          }
        } catch (error) {
          if (
            alive.current &&
            session === sessionEpoch.current &&
            operation === modalEpoch.current
          ) {
            notificationManager.error(
              error instanceof Error
                ? error.message
                : t("settings.notifications.saveFailed")
            );
          }
        }
      },
      () => {
        if (operation === modalEpoch.current) {
          modalBusyRef.current = false;
          if (alive.current) {
            setModalBusy(false);
          }
        }
      }
    );
  };
  const deleteVault = async () => {
    if (deleteText.trim() !== "DELETE" || modalBusyRef.current) {
      return;
    }
    modalBusyRef.current = true;
    setModalBusy(true);
    const session = sessionEpoch.current;
    const operation = modalEpoch.current;
    try {
      const result = await window.keyharbor.vault.delete();
      if (
        !alive.current ||
        session !== sessionEpoch.current ||
        operation !== modalEpoch.current
      ) {
        return;
      }
      if (result.success) {
        clearDrafts();
      } else {
        notificationManager.error(
          result.error || t("settings.deleteVaultModal.failed")
        );
        modalBusyRef.current = false;
        setModalBusy(false);
      }
    } catch (error) {
      if (
        alive.current &&
        session === sessionEpoch.current &&
        operation === modalEpoch.current
      ) {
        notificationManager.error(
          error instanceof Error
            ? error.message
            : t("settings.deleteVaultModal.failed")
        );
      }
      if (operation === modalEpoch.current) {
        modalBusyRef.current = false;
        setModalBusy(false);
      }
    }
  };
  if (!settings) {
    return <SettingsPage />;
  }
  return (
    <SettingsPage
      onBack={() => {
        clearDrafts();
        window.location.href = "dashboard.html";
      }}
    >
      <div id="settings-container">
        <SettingsSection section="appearance">
          <SettingsRow
            label={t("settings.language")}
            description={t("settings.languageDesc")}
            ids={{ description: "desc-language", label: "label-language" }}
          >
            <LanguageSelect
              value={settings.locale || "system"}
              onValueChange={(value) => patch("locale", value)}
            />
          </SettingsRow>
          <SettingsRow
            label={t("settings.theme")}
            description={t("settings.themeDesc")}
            ids={{ description: "desc-theme", label: "label-theme" }}
          >
            <ThemeSelect
              value={settings.theme || "system"}
              onValueChange={(value) => patch("theme", value)}
            />
          </SettingsRow>
          <SettingsRow
            label={t("settings.showStatistics")}
            description={t("settings.showStatisticsDesc")}
            ids={{
              description: "desc-show-statistics",
              label: "label-show-statistics",
            }}
          >
            <Switch
              id="show-statistics-toggle"
              aria-label={t("settings.showStatistics")}
              checked={settings.showStatistics}
              onCheckedChange={(value) => patch("showStatistics", value)}
            />
          </SettingsRow>
        </SettingsSection>
        <SettingsSection section="behavior">
          <SettingsRow
            label={t("settings.closeBehavior")}
            description={t("settings.closeBehaviorDesc")}
            ids={{
              description: "desc-close-behavior",
              label: "label-close-behavior",
            }}
          >
            <CloseBehaviorSelect
              value={settings.closeBehavior}
              onValueChange={(value) => patch("closeBehavior", value)}
            />
          </SettingsRow>
          <SettingsRow
            label={t("settings.vaultDiskSyncInterval")}
            description={t("settings.vaultDiskSyncIntervalDesc")}
            ids={{
              description: "desc-vault-sync-interval",
              label: "label-vault-sync-interval",
            }}
          >
            <VaultSyncIntervalSelect
              value={settings.vaultDiskSyncIntervalSeconds === 60 ? 60 : 5}
              onValueChange={(value) =>
                patch("vaultDiskSyncIntervalSeconds", value)
              }
            />
          </SettingsRow>
          <UpdateSettingsRow
            checked={settings.checkForUpdates}
            onToggle={(value) => patch("checkForUpdates", value)}
          />
        </SettingsSection>
        <SettingsSection section="security">
          <SettingsRow
            label={t("settings.autoLock")}
            description={t("settings.autoLockDesc")}
            ids={{ description: "desc-auto-lock", label: "label-auto-lock" }}
          >
            <Switch
              id="auto-lock-toggle"
              aria-label={t("settings.autoLock")}
              checked={settings.autoLock.enabled}
              onCheckedChange={(value) => setAuto("enabled", value)}
            />
          </SettingsRow>
          {settings.autoLock.enabled && (
            <AutoLockTimeoutRow
              value={settings.autoLock.timeout}
              onCommit={(minutes) => setAuto("timeout", minutes)}
            />
          )}
          <SettingsRow
            label={t("settings.screenCaptureProtection")}
            description={t("settings.screenCaptureProtectionDesc")}
            ids={{
              description: "desc-screen-capture",
              label: "label-screen-capture",
            }}
          >
            <Switch
              id="screen-capture-toggle"
              aria-label={t("settings.screenCaptureProtection")}
              checked={settings.screenCaptureProtection}
              onCheckedChange={(value) =>
                patch("screenCaptureProtection", value)
              }
            />
          </SettingsRow>
        </SettingsSection>
        <SettingsSection section="vault" headingId="vault-section-title">
          <SettingsRow
            label={t("settings.touchIdUnlock")}
            description={t("settings.touchIdUnlockDesc")}
            ids={{
              description: "desc-touch-id",
              hidden: !touch.available,
              label: "label-touch-id",
              row: "touch-id-setting-item",
            }}
          >
            <Switch
              id="touch-id-toggle"
              aria-label={t("settings.touchIdUnlock")}
              checked={touch.enabled}
              disabled={touchBusy}
              onCheckedChange={(value) => {
                void changeTouch(value);
              }}
            />
          </SettingsRow>
          <SettingsRow
            label={t("settings.changePassword")}
            description={t("settings.changePasswordDesc")}
            ids={{
              description: "desc-change-password",
              label: "label-change-password",
            }}
          >
            <Button
              variant="secondary"
              type="button"
              id="change-password-btn"
              onClick={() => {
                modalEpoch.current += 1;
                modalBusyRef.current = false;
                setModalBusy(false);
                setPasswords({ confirm: "", current: "", next: "" });
                setPasswordOpen(true);
              }}
            >
              {t("settings.changePassword")}
            </Button>
          </SettingsRow>
          <SettingsRow
            label={t("settings.deleteVault")}
            description={t("settings.deleteVaultDesc")}
            ids={{
              description: "desc-delete-vault",
              label: "label-delete-vault",
            }}
          >
            <Button
              variant="destructive"
              type="button"
              id="delete-vault-btn"
              onClick={() => {
                modalEpoch.current += 1;
                modalBusyRef.current = false;
                setModalBusy(false);
                setDeleteText("");
                setDeleteOpen(true);
              }}
            >
              {t("settings.deleteVault")}
            </Button>
          </SettingsRow>
        </SettingsSection>
      </div>
      {passwordOpen && (
        <ModalDialog
          id="change-password-modal"
          title={t("settings.changePasswordModal.title")}
          initialFocusId="change-password-current"
          bodyClassName="lk-form-dialog-body"
          closeDisabled={modalBusy}
          onClose={clearDrafts}
          footer=<div className="lk-form-dialog-footer">
            <Button
              variant="secondary"
              id="change-password-cancel"
              disabled={modalBusy}
              onClick={clearDrafts}
            >
              {t("settings.changePasswordModal.cancel")}
            </Button>
            <Button
              variant="default"
              id="change-password-submit"
              disabled={modalBusy}
              onClick={() => {
                void submitPassword();
              }}
            >
              {t("settings.changePasswordModal.submit")}
            </Button>
          </div>
        >
          <div className="input-group">
            <label
              htmlFor="change-password-current"
              id="label-change-password-current"
            >
              {t("settings.changePasswordModal.currentPassword")}
            </label>
            <PasswordInput
              id="change-password-current"
              placeholder={t("settings.changePasswordModal.currentPassword")}
              autoComplete="current-password"
              value={passwords.current}
              onChange={(e) =>
                setPasswords({ ...passwords, current: e.target.value })
              }
            />
          </div>
          <div className="input-group">
            <label htmlFor="change-password-new" id="label-change-password-new">
              {t("settings.changePasswordModal.newPassword")}
            </label>
            <PasswordInput
              id="change-password-new"
              placeholder={t("settings.changePasswordModal.newPassword")}
              autoComplete="new-password"
              value={passwords.next}
              onChange={(e) =>
                setPasswords({ ...passwords, next: e.target.value })
              }
            />
          </div>
          <div className="input-group">
            <label
              htmlFor="change-password-confirm"
              id="label-change-password-confirm"
            >
              {t("settings.changePasswordModal.confirmPassword")}
            </label>
            <PasswordInput
              id="change-password-confirm"
              placeholder={t("settings.changePasswordModal.confirmPassword")}
              autoComplete="new-password"
              value={passwords.confirm}
              onChange={(e) =>
                setPasswords({ ...passwords, confirm: e.target.value })
              }
            />
          </div>
        </ModalDialog>
      )}
      {deleteOpen && (
        <ModalDialog
          id="delete-vault-modal"
          title={t("settings.deleteVaultModal.title")}
          initialFocusId="delete-vault-cancel"
          bodyClassName="lk-form-dialog-body"
          closeDisabled={modalBusy}
          onClose={clearDrafts}
          footer=<div className="lk-form-dialog-footer">
            <Button
              variant="secondary"
              id="delete-vault-cancel"
              disabled={modalBusy}
              onClick={clearDrafts}
            >
              {t("settings.deleteVaultModal.cancel")}
            </Button>
            <Button
              variant="destructive"
              id="delete-vault-submit"
              disabled={modalBusy || deleteText.trim() !== "DELETE"}
              onClick={() => {
                void deleteVault();
              }}
            >
              {t("settings.deleteVaultModal.submit")}
            </Button>
          </div>
        >
          <p
            id="delete-vault-warning"
            className="text-muted-foreground mb-3 text-[13px] leading-relaxed"
          >
            {t("settings.deleteVaultModal.warning")}
          </p>
          <div className="input-group">
            <label
              htmlFor="delete-vault-confirm"
              id="label-delete-vault-confirm"
            >
              {t("settings.deleteVaultModal.confirmPlaceholder")}
            </label>
            <Input
              id="delete-vault-confirm"
              placeholder={t("settings.deleteVaultModal.confirmPlaceholder")}
              type="text"
              autoComplete="off"
              value={deleteText}
              onChange={(e) => setDeleteText(e.target.value)}
            />
          </div>
        </ModalDialog>
      )}
    </SettingsPage>
  );
};
