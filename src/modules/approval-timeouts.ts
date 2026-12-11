/** Every desktop approval auto-denies after this deadline. */
export const APPROVAL_TIMEOUT_MS = 120_000;
/** Clients waiting on an approval outlast the desktop deadline so the server ends the wait. */
export const APPROVAL_CLIENT_TIMEOUT_MS = APPROVAL_TIMEOUT_MS + 15_000;
