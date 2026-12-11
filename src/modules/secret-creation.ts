export const SECRET_CREATION_TIMEOUT_MS = 120_000;

/**
 * Characters a Vault Secret key may contain. The desktop editor, secret
 * creation, `.env` export, and `.env` import share this contract so every
 * exported key can be imported again.
 */
export const SECRET_KEY_CHARACTERS = "[A-Za-z0-9._-]+";

export const SECRET_KEY_PATTERN = new RegExp(`^${SECRET_KEY_CHARACTERS}$`, "u");

export const isSecretCreationKey = (value: unknown): value is string =>
  typeof value === "string" && SECRET_KEY_PATTERN.test(value);

export const isSecretCreationValue = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;
