import { ChevronsUpDown } from "lucide-react";
import type { ComponentProps } from "react";

import logoUrl from "../../assets/icon.png";
import { useRendererTranslation } from "../providers";
import { Button } from "./button";
import { cn } from "./utils";

export const VaultSidebarEntry = ({
  open,
  vaultName,
  ...props
}: Omit<ComponentProps<typeof Button>, "children"> & {
  open: boolean;
  vaultName?: string;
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
      variant="ghost"
      type="button"
      title={label}
      aria-label={label}
      className={cn(
        "hover:bg-foreground/5 data-[state=open]:bg-foreground/10 border-transparent no-underline hover:no-underline",
        open
          ? "h-11 w-full justify-start gap-2 rounded-lg px-1.5 text-left"
          : "size-10 rounded-lg p-0"
      )}
    >
      {content}
    </Button>
  );
};
