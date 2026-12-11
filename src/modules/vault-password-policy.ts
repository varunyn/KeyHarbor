import type { BridgeFailure } from "../project/bridge";

/** Matches the Settings change-password rule shown as `setup.requirements.length`. */
export const VAULT_PASSWORD_MIN_LENGTH = 12;

/** Rejects a new Vault password before any Vault is created or re-keyed. */
export const newVaultPasswordFailure = (
  password: unknown
): BridgeFailure | null =>
  typeof password === "string" && password.length >= VAULT_PASSWORD_MIN_LENGTH
    ? null
    : {
        code: "VAULT_PASSWORD_TOO_SHORT",
        error: `Password must be at least ${VAULT_PASSWORD_MIN_LENGTH} characters`,
        success: false,
      };
