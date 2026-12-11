import type { FolderScanSummary } from "../project/folder-import-types";
/** Shared domain types for env text import reviews. */
import type {
  ReviewSession,
  ReviewTarget,
  ReviewTargetBinding,
  ReviewTargetSelector,
} from "./review-contracts";

export interface BoundaryRecord {
  readonly [key: string]: BoundaryValue;
}

export type BoundaryValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly BoundaryValue[]
  | BoundaryRecord;

export type ImportTargetInput = BoundaryValue;

export type ImportDecisionsInput = BoundaryValue;

export type ImportHandleInput = BoundaryValue;

export type ImportOccurrenceStatus = "new" | "identical" | "changed";

export interface ImportOccurrence {
  id: string;
  line: number;
  empty: boolean;
  status: ImportOccurrenceStatus;
  defaultAction: "add" | "skip";
  value: string;
}

export type ImportDecisionAction = "add" | "replace" | "skip";

export interface ImportDecision {
  key: string;
  occurrenceId: string | null;
  action: ImportDecisionAction;
}

export interface ImportPreviewEntry {
  key: string;
  occurrences: Omit<ImportOccurrence, "value">[];
  duplicate: boolean;
}

export interface ImportFailure {
  success: false;
  code: string;
  error: string;
  cancelled?: boolean;
  readonly [key: string]: BoundaryValue;
}

export interface CodedError extends Error {
  code?: string;
}

export type ImportPreviewResult =
  | (ImportFailure & { cancelled?: boolean })
  | {
      success: true;
      handle: string | null;
      target: ReviewTarget | null;
      entries: ImportPreviewEntry[];
      diagnostics: { line: number; code: string; message: string }[];
    };

export type ImportCommitResult =
  | {
      success: true;
      count: number;
      added: number;
      replaced: number;
      skipped: number;
    }
  | ImportFailure;

export type ImportSecretSnapshot = string | { readonly value?: string } | null;

export interface ImportPreview {
  target: ReviewTargetBinding;
  projectName: string;
  projectIncarnation: string | null;
  environmentIncarnation: string | null;
  generation: number;
  selector: ReviewTargetSelector;
  secrets: Record<string, ImportSecretSnapshot>;
  entries: Map<string, ImportOccurrence[]>;
}

export interface FolderScanState {
  target: ReviewTargetBinding;
  selector: ReviewTargetSelector;
  contents: Map<string, string>;
}

export interface FolderScanResult {
  summary: Omit<FolderScanSummary, "scanId">;
  contents: Map<string, string>;
}

export interface FolderHandoff {
  scan?: FolderScanResult;
  directory: string;
  target: ReviewTargetBinding;
  expiresAt: number;
}

export interface ImportCoordinatorState {
  session: ReviewSession;
  previews: Map<string, ImportPreview>;
  targetBindings: Map<string, ReviewTargetBinding>;
  generation: number;
  folderHandoff: FolderHandoff | null;
  folderScans: Map<string, FolderScanState>;
}
