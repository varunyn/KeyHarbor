import { VAULT_PASSWORD_MIN_LENGTH } from "../modules/vault-password-policy";
import { i18n } from "./i18n";

interface VaultFailure {
  code?: string;
  error?: string;
}

const messageForCode = (code: string | undefined): string | null => {
  switch (code) {
    case "VAULT_PASSWORD_TOO_SHORT": {
      return i18n.t("vault.notifications.passwordTooShort", {
        count: VAULT_PASSWORD_MIN_LENGTH,
      });
    }
    case "VAULT_NAME_RESERVED": {
      return i18n.t("vault.notifications.nameReserved");
    }
    default: {
      return null;
    }
  }
};

/** Translates known Vault failure codes, then falls back to the bridge message. */
export const vaultErrorMessage = (
  result: VaultFailure,
  fallback: string
): string => messageForCode(result.code) ?? (result.error || fallback);
