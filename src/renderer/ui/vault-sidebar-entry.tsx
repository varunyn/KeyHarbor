import { ChevronDown, Database } from "lucide-react";
import type { ComponentProps } from "react";
import { useEffect, useState } from "react";

import { useRendererTranslation } from "../providers";
import { Button } from "./button";
import { cn } from "./utils";

export const vaultMenuHash = "#vaults";

export const VaultSidebarEntry = ({
  open,
  vaultName,
  link,
  ...props
}: Omit<ComponentProps<typeof Button>, "children"> & {
  open: boolean;
  vaultName?: string;
  link?: boolean;
}) => {
  const { t } = useRendererTranslation();
  const label = vaultName
    ? t("vault.selector.activeVault", { name: vaultName })
    : t("vault.selector.buttonLabel");
  const content = open ? (
    <>
      <span className="min-w-0 flex-1">
        <small className="text-muted-foreground block text-[11px] leading-none font-semibold tracking-wider uppercase">
          {t("vault.selector.buttonLabel")}
        </small>
        <strong
          id="vault-dropdown-name"
          className="text-foreground mt-0.5 block truncate text-sm leading-tight font-semibold"
        >
          {vaultName || "—"}
        </strong>
      </span>
      <ChevronDown
        className="text-muted-foreground size-3.5"
        aria-hidden="true"
      />
    </>
  ) : (
    <Database className="text-foreground size-4.5" aria-hidden="true" />
  );
  return (
    <Button
      {...props}
      asChild={link}
      variant="ghost"
      type={link ? undefined : "button"}
      title={label}
      aria-label={
        link ? t("vault.selector.openManager", { vault: label }) : label
      }
      className={cn(
        "bg-secondary/50 hover:bg-secondary border-transparent no-underline hover:no-underline",
        open
          ? "h-auto min-h-[46px] w-full justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left"
          : "size-10 rounded-xl p-0"
      )}
    >
      {link ? (
        <a href={`dashboard.html${vaultMenuHash}`}>{content}</a>
      ) : (
        content
      )}
    </Button>
  );
};

export const WorkspaceVaultLink = ({ open }: { open: boolean }) => {
  const [vaultName, setVaultName] = useState<string>();
  useEffect(() => {
    let live = true;
    const readActiveVault = async () => {
      try {
        const result = await window.keyharbor.vault.list();
        if (live && result.success) {
          setVaultName(result.data.find((vault) => vault.isActive)?.name);
        }
      } catch {
        // The link remains available when Vault metadata cannot be loaded.
      }
    };
    void readActiveVault();
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void readActiveVault();
      }
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      live = false;
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);
  return <VaultSidebarEntry open={open} vaultName={vaultName} link />;
};
