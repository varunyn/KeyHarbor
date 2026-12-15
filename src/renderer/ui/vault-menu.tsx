import { CircleAlert, Ellipsis, Folder, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { VaultListEntry } from "../../project/bridge";
import { useRendererTranslation } from "../providers";
import { readSnapshotVaults, saveSnapshotVaults } from "../sidebar-snapshot";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { cn } from "./utils";
import { VaultSidebarEntry } from "./vault-sidebar-entry";

export interface VaultMenuActions {
  onSwitch: (vault: VaultListEntry) => void;
  onRename: (vault: VaultListEntry) => void;
  onRemove: (vault: VaultListEntry) => void;
  onCreate: () => void;
  onImport: () => void;
}

/**
 * The Vault menu every sidebar shows. It always opens in place; each page
 * decides what its actions do.
 */
export const VaultMenu = ({
  sidebarOpen,
  open,
  onOpenChange,
  vaults,
  preventCloseFocus,
  onSwitch,
  onRename,
  onRemove,
  onCreate,
  onImport,
}: VaultMenuActions & {
  sidebarOpen: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vaults: readonly VaultListEntry[];
  preventCloseFocus?: () => boolean;
}) => {
  const { t } = useRendererTranslation();
  // Until this page reads the Vaults, draw the ones the sidebar showed last.
  const lastShown = useMemo(() => readSnapshotVaults(), []);
  const shown = vaults.length > 0 ? vaults : lastShown;
  useEffect(() => {
    if (vaults.length > 0) {
      saveSnapshotVaults(vaults);
    }
  }, [vaults]);
  const activeVault = shown.find((vault) => vault.isActive);
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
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
          if (preventCloseFocus?.() || !document.hasFocus()) {
            event.preventDefault();
          }
        }}
      >
        <div
          id="vault-dropdown-list"
          className="dash-vault-list max-h-[260px] space-y-0.5 overflow-y-auto"
        >
          {shown.map((vault) => (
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
                  "dash-vault-item min-w-0 flex-1 rounded-lg px-2.5 py-2 text-xs",
                  vault.isActive && "active text-primary font-medium"
                )}
                disabled={vault.status === "offline"}
                onSelect={() => onSwitch(vault)}
              >
                {vault.status === "offline" && (
                  <CircleAlert
                    className="text-warning size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="dropdown-item-name truncate">
                  {vault.name}
                </span>
              </DropdownMenuItem>
              {!vault.isSystem && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger
                    className="text-muted-foreground hover:text-foreground flex size-8 items-center justify-center rounded-lg p-0 [&>svg:last-child]:hidden"
                    aria-label={`${vault.name} ${t("dashboard.a11y.menuLabel")}`}
                  >
                    <Ellipsis className="size-4" aria-hidden="true" />
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="dash-vault-context-menu bg-card border-border min-w-[140px] rounded-xl border p-1 shadow-xl">
                    <DropdownMenuItem
                      className="px-2.5 py-1.5 text-xs"
                      onSelect={() => onRename(vault)}
                    >
                      {t("vault.context.rename")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive px-2.5 py-1.5 text-xs"
                      onSelect={() => onRemove(vault)}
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
          className="dash-vault-item gap-1.5 rounded-lg px-2.5 py-2 text-xs"
          onSelect={onCreate}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("vault.selector.newVault")}
        </DropdownMenuItem>
        <DropdownMenuItem
          id="vault-import-btn"
          className="dash-vault-item gap-1.5 rounded-lg px-2.5 py-2 text-xs"
          onSelect={onImport}
        >
          <Folder className="size-4" aria-hidden="true" />
          {t("vault.selector.importVault")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** A Vault action another page hands to Home, which owns Vault dialogs. */
export type VaultIntent =
  | { action: "create" | "import" }
  | { action: "switch" | "rename" | "remove"; vaultId: string };

const INTENT_PREFIX = "#vault-";

const vaultIntentHref = (intent: VaultIntent) =>
  `dashboard.html${INTENT_PREFIX}${intent.action}${
    "vaultId" in intent ? `:${encodeURIComponent(intent.vaultId)}` : ""
  }`;

/** Reads and clears a Vault action passed to Home in the URL hash. */
export const takeVaultIntent = (): VaultIntent | null => {
  const { hash, pathname, search } = window.location;
  if (!hash.startsWith(INTENT_PREFIX)) {
    return null;
  }
  window.history.replaceState(window.history.state, "", pathname + search);
  const [action, rawId] = hash.slice(INTENT_PREFIX.length).split(":", 2);
  if (action === "create" || action === "import") {
    return { action };
  }
  if (
    (action === "switch" || action === "rename" || action === "remove") &&
    rawId
  ) {
    return { action, vaultId: decodeURIComponent(rawId) };
  }
  return null;
};

const goToHome = (intent: VaultIntent) => {
  window.location.href = vaultIntentHref(intent);
};

/** The Vault list, or null when it cannot be read; the menu still offers New and Import. */
const readVaults = async () => {
  try {
    const result = await window.keyharbor.vault.list();
    return result.success ? result.data : null;
  } catch {
    return null;
  }
};

/**
 * The Vault menu on pages other than Home: it opens in place, and only an
 * action that needs Home (switching changes every Project) goes there.
 */
export const WorkspaceVaultMenu = ({ open }: { open: boolean }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [vaults, setVaults] = useState<VaultListEntry[]>([]);
  const loadVaults = useCallback(async () => {
    const data = await readVaults();
    if (data) {
      setVaults(data);
    }
  }, []);
  useEffect(() => {
    let live = true;
    const refresh = async () => {
      const data = await readVaults();
      if (live && data) {
        setVaults(data);
      }
    };
    void refresh();
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void refresh();
      }
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      live = false;
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);
  return (
    <VaultMenu
      sidebarOpen={open}
      open={menuOpen}
      onOpenChange={(next) => {
        if (next) {
          void loadVaults();
        }
        setMenuOpen(next);
      }}
      vaults={vaults}
      onSwitch={(vault) => {
        if (!vault.isActive) {
          goToHome({ action: "switch", vaultId: vault.id });
        }
      }}
      onRename={(vault) => goToHome({ action: "rename", vaultId: vault.id })}
      onRemove={(vault) => goToHome({ action: "remove", vaultId: vault.id })}
      onCreate={() => goToHome({ action: "create" })}
      onImport={() => goToHome({ action: "import" })}
    />
  );
};
