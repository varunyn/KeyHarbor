import type React from "react";
import { useEffect, useRef } from "react";

import type { ProjectRecord, VaultListEntry } from "../project/bridge";
import type { VaultIntent } from "../renderer/ui/vault-menu";
import { takeVaultIntent, VaultMenu } from "../renderer/ui/vault-menu";
import { WorkspaceSidebar } from "../renderer/ui/workspace-sidebar";
import type { DialogForm, DialogKind } from "./dashboard-types";

const vaultMenuTrigger = () =>
  document.querySelector<HTMLElement>("#vault-dropdown-btn");

/**
 * Other pages hand Vault actions to Home through the URL hash. Run the action
 * once the Vault list has loaded, so it targets a real Vault.
 */
const useVaultIntent = (
  vaults: readonly VaultListEntry[],
  run: (intent: VaultIntent, vault?: VaultListEntry) => void
) => {
  const intentRef = useRef<VaultIntent | null | undefined>(undefined);
  if (intentRef.current === undefined) {
    intentRef.current = takeVaultIntent();
  }
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });
  useEffect(() => {
    const intent = intentRef.current;
    if (!intent || vaults.length === 0) {
      return;
    }
    intentRef.current = null;
    const vault =
      "vaultId" in intent
        ? vaults.find((entry) => entry.id === intent.vaultId)
        : undefined;
    if ("vaultId" in intent && !vault) {
      return;
    }
    runRef.current(intent, vault);
  }, [vaults]);
};

interface DashboardSidebarProps {
  sidebarOpen: boolean;
  menu: string | null;
  setMenu: React.Dispatch<React.SetStateAction<string | null>>;
  loadVaults: () => void;
  vaults: VaultListEntry[];
  switchVault: (vault: VaultListEntry) => void;
  openDialog: (
    kind: Exclude<DialogKind, null>,
    trigger?: HTMLElement | null,
    initial?: Partial<DialogForm>
  ) => void;
  removeVault: (vault: VaultListEntry) => void;
  openCreateVault: (trigger?: HTMLElement | null) => void;
  openImportVault: (trigger?: HTMLElement | null) => void;
  projects: ProjectRecord[];
  /** False until Home has read its Projects; the sidebar shows its last list meanwhile. */
  projectsReady: boolean;
  favorites: string[];
  lock: () => Promise<void>;
  closeSidebar: () => void;
  dialogStateRef: React.MutableRefObject<DialogKind>;
}

export const DashboardSidebar = ({
  sidebarOpen,
  projects,
  projectsReady,
  favorites,
  lock,
  closeSidebar,
  menu,
  setMenu,
  loadVaults,
  vaults,
  switchVault,
  openDialog,
  removeVault,
  openCreateVault,
  openImportVault,
  dialogStateRef,
}: DashboardSidebarProps) => {
  const renameVault = (vault: VaultListEntry) =>
    openDialog("rename-vault", vaultMenuTrigger(), {
      renameVaultId: vault.id,
      vaultName: vault.name,
    });
  const runIntent = (intent: VaultIntent, vault?: VaultListEntry) => {
    if (intent.action === "create") {
      openCreateVault(vaultMenuTrigger());
    } else if (intent.action === "import") {
      openImportVault(vaultMenuTrigger());
    } else if (vault && intent.action === "switch") {
      switchVault(vault);
    } else if (vault && intent.action === "rename") {
      renameVault(vault);
    } else if (vault) {
      removeVault(vault);
    }
  };
  useVaultIntent(vaults, runIntent);
  return (
    <WorkspaceSidebar
      activePage="projects"
      open={sidebarOpen}
      onClose={closeSidebar}
      onLock={lock}
      projects={projectsReady ? { favorites, projects } : undefined}
      vaultControl={
        <VaultMenu
          sidebarOpen={sidebarOpen}
          open={menu === "vaults"}
          onOpenChange={(open) => {
            if (open) {
              loadVaults();
            }
            setMenu(open ? "vaults" : null);
          }}
          vaults={vaults}
          preventCloseFocus={() => dialogStateRef.current !== null}
          onSwitch={switchVault}
          onRename={renameVault}
          onRemove={removeVault}
          onCreate={() => openCreateVault(vaultMenuTrigger())}
          onImport={() => openImportVault(vaultMenuTrigger())}
        />
      }
    />
  );
};
