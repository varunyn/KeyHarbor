import type { BoundaryValue } from "./env-text-import-types";
import type {
  ReviewSession,
  ReviewTargetBinding,
  ReviewTargetSelector,
} from "./review-contracts";

export type ConfigurationStatus = "Ready" | "Missing" | "Empty" | "Expired";

export interface BaselineIdentity {
  exists: boolean;
  revision: string | null;
}

export type ConfigTargetInput = BoundaryValue;

export type ConfigHandleInput = BoundaryValue;

export interface ConfigurationReview {
  target: ReviewTargetBinding;
  kind: "replace" | "clear";
  selector: ReviewTargetSelector;
  incarnation: string | null;
  environmentIncarnation: string | null;
  baselineIdentity: BaselineIdentity;
  secrets: Record<string, BoundaryValue>;
  requiredKeys: string[];
  changeCounts: {
    required: number;
    added: number;
    removed: number;
    unchanged: number;
  };
  generation: number;
}

export interface ConfigurationBinding {
  generation: number;
  target: ReviewTargetBinding;
  baselineIdentity: BaselineIdentity;
}

export interface ConfigurationFailure {
  success: false;
  code: string;
  error: string;
  readonly [key: string]: BoundaryValue;
}

export interface ConfigStoredSecret {
  value: string;
  expiresAt?: string | null;
  readonly [key: string]: BoundaryValue;
}

export interface TemplateDiagnostics {
  line: number;
  code: string;
  message: string;
}

export interface TemplateResult {
  requiredKeys: string[];
  duplicateNames: number;
  diagnostics: TemplateDiagnostics[];
}

export interface ConfigCoordinatorState {
  session: ReviewSession;
  now: () => Date;
  handles: Map<string, ConfigurationReview>;
  bindings: Map<string, ConfigurationBinding>;
  generation: number;
}
