import type {
  ActivityLog,
  BridgeResult,
  ProjectRecord,
  VaultListEntry,
} from "../project/bridge";
import type { AccessTimes } from "./dashboard-types";

export const isBridgeSuccess = <T extends object>(
  value: BridgeResult<T>
): value is Extract<BridgeResult<T>, { success: true }> => value.success;

export const selectActiveVault = (
  vaults: VaultListEntry[],
  activeVaultId: string | null
) =>
  vaults.find((vault) => vault.id === activeVaultId) ??
  vaults.find((vault) => vault.isActive) ??
  vaults[0] ??
  null;

/** Legacy access messages: `<action> - Project: <name>, [Environment: <env>, ]Key: <keys>`. */
const LEGACY_ACCESS_PROJECT =
  / - Project: (?<project>.*?), (?:Environment|Key): /u;

const accessedProject = (log: ActivityLog) =>
  log.target?.projectName ??
  LEGACY_ACCESS_PROJECT.exec(log.message)?.groups?.project;

export const collectAccessTimes = (
  nextProjects: ProjectRecord[],
  logResult: BridgeResult<{ data: ActivityLog[] }>
) => {
  // SAFETY: This null-prototype map starts empty; only finite timestamps are assigned below.
  const nextAccess: AccessTimes = Object.create(null) as AccessTimes;
  if (!isBridgeSuccess<{ data: ActivityLog[] }>(logResult)) {
    return nextAccess;
  }
  const names = new Set(nextProjects.map((project) => project.name));
  for (const log of logResult.data) {
    const name = log.category === "access" ? accessedProject(log) : undefined;
    const timestamp = Date.parse(log.timestamp);
    if (
      name !== undefined &&
      names.has(name) &&
      Number.isFinite(timestamp) &&
      (nextAccess[name] === undefined || timestamp > nextAccess[name])
    ) {
      nextAccess[name] = timestamp;
    }
  }
  return nextAccess;
};

export const requireProjectData = (
  result: BridgeResult<{ data: ProjectRecord[] }>
): ProjectRecord[] => {
  if (!isBridgeSuccess<{ data: ProjectRecord[] }>(result)) {
    throw new Error(result.error || "Unable to load projects");
  }
  return result.data;
};
