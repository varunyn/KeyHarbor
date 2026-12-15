import { ChevronsUpDown } from "lucide-react";
import type { ComponentProps } from "react";
import { useEffect, useState } from "react";

import logoUrl from "../../assets/icon.png";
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
  const logo = (
    <img
      src={logoUrl}
      alt=""
      draggable={false}
      className={cn("shrink-0", open ? "size-7" : "size-8")}
    />
  );
  const content = open ? (
    <>
      {logo}
      <span className="min-w-0 flex-1">
        <strong
          id="vault-dropdown-name"
          className="text-foreground block truncate text-[13px] leading-tight font-semibold"
        >
          {vaultName || "—"}
        </strong>
        <small className="text-muted-foreground block text-[11px] leading-tight">
          {t("vault.selector.buttonLabel")}
        </small>
      </span>
      <ChevronsUpDown
        className="text-muted-foreground size-3.5 shrink-0"
        aria-hidden="true"
      />
    </>
  ) : (
    logo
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
        "hover:bg-foreground/5 data-[state=open]:bg-foreground/10 border-transparent no-underline hover:no-underline",
        open
          ? "h-11 w-full justify-start gap-2 rounded-lg px-1.5 text-left"
          : "size-10 rounded-lg p-0"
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
