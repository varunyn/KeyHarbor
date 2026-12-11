/** Vault operations and identities shared by import and configuration reviews. */
import type { BoundaryValue } from "./env-text-import-types";

/** Validated renderer selector: an explicit Project and Environment ID. */
export interface ReviewTargetSelector {
  projectName: string;
  environmentId: string;
  readonly [key: string]: BoundaryValue;
}

/** Validated review source; content and path are checked when loaded. */
export interface ReviewInput {
  readonly source: "text" | "file";
  readonly content?: BoundaryValue;
  readonly filePath?: BoundaryValue;
  readonly [key: string]: BoundaryValue;
}

/** Public review target: identity plus display labels, never persisted. */
export interface ReviewTarget {
  vaultName: string;
  projectName: string;
  environmentId: string;
  environmentName: string;
}

/**
 * Identity captured before native selection and revalidated immediately before
 * the queued mutation. Environment ID, name and incarnation are part of it, so
 * a rename, delete or recreate retires the outstanding review instead of
 * silently retargeting it.
 */
export interface ReviewTargetBinding {
  transitionId: number | string;
  activeVaultId: string | null;
  vaultId: string | null;
  vaultInstanceId: string | null;
  projectName: string;
  projectIncarnation: string | null;
  environmentId: string;
  environmentName: string;
  environmentIncarnation: string | null;
  vaultName: string;
}

export interface ReviewBaseline {
  requiredKeys: string[];
  revision: string;
}

export interface ReviewProjectSnapshot {
  exists: boolean;
  incarnation: string | null;
  environmentIncarnation: string | null;
  secrets: Record<string, unknown>;
}

export interface ReviewBaselineSnapshot {
  exists: boolean;
  incarnation: string | null;
  environmentIncarnation: string | null;
  configurationBaseline: ReviewBaseline | null;
}

export interface ReviewExpectedBaseline {
  incarnation: string | null;
  environmentIncarnation: string | null;
  baseline: { exists: boolean; revision: string | null };
  validateTarget: () => void;
}

export interface ReviewVault {
  isLocked: boolean;
  getImportProjectSnapshot: (
    selector: unknown,
    keys: string[]
  ) => ReviewProjectSnapshot;
  getProjectConfigurationBaseline: (
    selector: unknown
  ) => ReviewBaselineSnapshot;
  getEnvironmentTargetIdentity: (selector: unknown) => {
    projectName: string;
    environmentId: string;
    environmentName: string;
    environmentIncarnation: string | null;
  };
  getVaultId: () => string | null;
  getVaultInstanceId: () => string | null;
  applySecretImportBatch: (
    selector: unknown,
    entries: { key: string; value: string; action: "add" | "replace" }[],
    expected: {
      incarnation: string | null;
      environmentIncarnation: string | null;
      secrets: Record<string, unknown>;
      validateTarget: () => void;
    }
  ) => Promise<unknown>;
  clearProjectConfigurationBaseline: (
    selector: unknown,
    expected: ReviewExpectedBaseline
  ) => Promise<{ changed: boolean }>;
  replaceProjectConfigurationBaseline: (
    selector: unknown,
    keys: string[],
    expected: ReviewExpectedBaseline
  ) => Promise<{ changed: boolean }>;
}

export interface ReviewSession {
  withActiveSession: <T>(
    operation: (context: { activeVault: ReviewVault | null }) => T | Promise<T>
  ) => Promise<T>;
  snapshot: () => {
    state: string;
    transitionId: number | string;
    activeVaultId: string | null;
  };
  vaultManager?: { getVaultList?: () => { id: string; name: string }[] };
}
