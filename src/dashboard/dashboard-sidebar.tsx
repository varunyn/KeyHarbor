import type React from "react";

import type { ProjectRecord, VaultListEntry } from "../project/bridge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "../renderer/ui/dropdown-menu";
import { cn } from "../renderer/ui/utils";
import {
  vaultMenuHash,
  VaultSidebarEntry,
} from "../renderer/ui/vault-sidebar-entry";
import { WorkspaceSidebar } from "../renderer/ui/workspace-sidebar";
import { Icon, t } from "./dashboard-display";
import type { DialogForm, DialogKind } from "./dashboard-types";

type VaultSwitcherProps = Pick<
  DashboardSidebarProps,
  | "sidebarOpen"
  | "menu"
  | "setMenu"
  | "loadVaults"
  | "activeVault"
  | "vaults"
  | "switchVault"
  | "openDialog"
  | "removeVault"
  | "openCreateVault"
  | "openImportVault"
  | "dialogStateRef"
>;

const VaultSwitcher = ({
  sidebarOpen,
  menu,
  setMenu,
  loadVaults,
  activeVault,
  vaults,
  switchVault,
  openDialog,
  removeVault,
  openCreateVault,
  openImportVault,
  dialogStateRef,
}: VaultSwitcherProps) => (
  <DropdownMenu
    open={menu !== null && (menu === "vaults" || menu.startsWith("vault:"))}
    onOpenChange={(open) => {
      if (open) {
        loadVaults();
      } else if (window.location.hash === vaultMenuHash) {
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname + window.location.search
        );
      }
      setMenu(open ? "vaults" : null);
    }}
  >
    <DropdownMenuTrigger asChild>
      <VaultSidebarEntry
        id="vault-dropdown-btn"
        open={sidebarOpen}
        vaultName={activeVault?.name}
      />
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align={sidebarOpen ? "start" : "center"}
      side="right"
      sideOffset={8}
      className="dash-vault-menu bg-card border-border min-w-[220px] rounded-xl border p-1.5 shadow-xl"
      id="vault-dropdown-menu"
      onCloseAutoFocus={(event) => {
        if (dialogStateRef.current !== null || !document.hasFocus()) {
          event.preventDefault();
        }
      }}
    >
      <div
        id="vault-dropdown-list"
        className="dash-vault-list max-h-[260px] space-y-0.5 overflow-y-auto"
      >
        {vaults.map((vault) => (
          <div
            key={vault.id}
            className={cn(
              "vault-dropdown-row group flex min-w-0 items-center rounded-lg",
              vault.isActive && "active bg-primary/10",
              vault.status === "offline" && "offline opacity-60"
            )}
          >
            <DropdownMenuItem
              className={cn(
                "dash-vault-item min-w-0 flex-1 cursor-pointer rounded-lg px-2.5 py-2 text-xs",
                vault.isActive && "active text-primary font-medium",
                vault.status === "offline" && "offline"
              )}
              disabled={vault.status === "offline"}
              onSelect={() => switchVault(vault)}
            >
              <span className="dropdown-item-left flex min-w-0 flex-1 items-center gap-2">
                {vault.status === "offline" && (
                  <Icon
                    name="circle-alert"
                    className="dropdown-item-icon status-offline text-warning size-3.5 shrink-0"
                  />
                )}
                <span
                  className={cn(
                    "dropdown-item-name truncate",
                    vault.isActive && "active text-primary font-medium"
                  )}
                >
                  {vault.name}
                </span>
              </span>
            </DropdownMenuItem>
            {!vault.isSystem && (
              <DropdownMenuSub
                open={menu === `vault:${vault.id}`}
                onOpenChange={(open) =>
                  setMenu((current) => {
                    if (open) {
                      return `vault:${vault.id}`;
                    }
                    return current === `vault:${vault.id}` ? "vaults" : current;
                  })
                }
              >
                <DropdownMenuSubTrigger
                  className="dropdown-item-context-btn text-muted-foreground hover:text-foreground flex size-8 items-center justify-center rounded-lg p-0"
                  aria-label={`${vault.name} ${t("dashboard.a11y.menuLabel")}`}
                >
                  <Icon name="ellipsis" />
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="dash-vault-context-menu bg-card border-border min-w-[140px] rounded-xl border p-1 shadow-xl">
                  <DropdownMenuItem
                    className="cursor-pointer px-2.5 py-1.5 text-xs"
                    onSelect={() => {
                      openDialog(
                        "rename-vault",
                        document.querySelector<HTMLElement>(
                          "#vault-dropdown-btn"
                        ),
                        {
                          renameVaultId: vault.id,
                          vaultName: vault.name,
                        }
                      );
                    }}
                  >
                    {t("vault.context.rename")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive cursor-pointer px-2.5 py-1.5 text-xs"
                    onSelect={() => removeVault(vault)}
                  >
                    {t("vault.context.remove")}
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
          </div>
        ))}
      </div>
      <DropdownMenuSeparator className="dash-vault-separator bg-border my-1" />
      <DropdownMenuItem
        id="vault-new-btn"
        className="dash-vault-item cursor-pointer gap-1.5 rounded-lg px-2.5 py-2 text-xs"
        onSelect={() =>
          openCreateVault(
            document.querySelector<HTMLElement>("#vault-dropdown-btn")
          )
        }
      >
        <Icon name="plus" />
        {t("vault.selector.newVault")}
      </DropdownMenuItem>
      <DropdownMenuItem
        id="vault-import-btn"
        className="dash-vault-item cursor-pointer gap-1.5 rounded-lg px-2.5 py-2 text-xs"
        onSelect={() =>
          openImportVault(
            document.querySelector<HTMLElement>("#vault-dropdown-btn")
          )
        }
      >
        <Icon name="folder" />
        {t("vault.selector.importVault")}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);

interface DashboardSidebarProps {
  sidebarOpen: boolean;
  menu: string | null;
  setMenu: React.Dispatch<React.SetStateAction<string | null>>;
  loadVaults: () => void;
  activeVault: VaultListEntry | null;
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
  favorites: string[];
  lock: () => Promise<void>;
  closeSidebar: () => void;
  dialogStateRef: React.MutableRefObject<DialogKind>;
}

export const DashboardSidebar = ({
  sidebarOpen,
  projects,
  favorites,
  lock,
  closeSidebar,
  ...switcher
}: DashboardSidebarProps) => (
  <WorkspaceSidebar
    activePage="projects"
    open={sidebarOpen}
    onClose={closeSidebar}
    onLock={lock}
    projects={{ favorites, projects }}
    vaultControl={<VaultSwitcher sidebarOpen={sidebarOpen} {...switcher} />}
  />
);
