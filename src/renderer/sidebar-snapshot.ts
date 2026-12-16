import * as z from "zod/mini";

import type { VaultListEntry } from "../project/bridge";

/**
 * What the sidebar showed last, so the next page draws it complete in its
 * first frame and then refreshes. Holds names only, never Vault contents or
 * file paths; it lives in this window's session storage and is cleared when
 * the Vault locks.
 */
const VaultSummary = z.object({
  id: z.string(),
  isActive: z.boolean(),
  isSystem: z.boolean(),
  name: z.string(),
  status: z.string(),
});

const SidebarSnapshotSchema = z.object({
  projectNames: z.optional(z.array(z.string())),
  vaults: z.optional(z.array(VaultSummary)),
});

type SidebarSnapshot = z.infer<typeof SidebarSnapshotSchema>;

const KEY = "keyharbor.sidebar";

const read = (): SidebarSnapshot => {
  try {
    const parsed = SidebarSnapshotSchema.safeParse(
      JSON.parse(window.sessionStorage.getItem(KEY) ?? "{}")
    );
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
};

const write = (change: SidebarSnapshot) => {
  try {
    window.sessionStorage.setItem(
      KEY,
      JSON.stringify({ ...read(), ...change })
    );
  } catch {
    // Without storage the sidebar simply fills in after its first frame.
  }
};

export const readSnapshotProjects = () => read().projectNames ?? [];

export const saveSnapshotProjects = (projectNames: readonly string[]) =>
  write({ projectNames: [...projectNames] });

/** Vault rows for the menu; `path` is not kept, so it is blank here. */
export const readSnapshotVaults = (): VaultListEntry[] =>
  (read().vaults ?? []).map((vault) => ({ ...vault, path: "" }));

/** The active Vault's name as last shown, or "" until one has been read. */
export const readSnapshotVaultName = () =>
  read().vaults?.find((vault) => vault.isActive)?.name ?? "";

export const saveSnapshotVaults = (vaults: readonly VaultListEntry[]) =>
  write({
    vaults: vaults.map(({ id, name, isActive, isSystem, status }) => ({
      id,
      isActive,
      isSystem,
      name,
      status,
    })),
  });

export const clearSidebarSnapshot = () => {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
};
