export const SECRET_CREATION_TIMEOUT_MS = 120_000;

const SECRET_KEY_PATTERN = /^[A-Za-z0-9._-]+$/u;

export const isSecretCreationKey = (value: unknown): value is string =>
  typeof value === "string" && SECRET_KEY_PATTERN.test(value);

export const isSecretCreationValue = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;
