import { Clock, Folder, Settings } from "lucide-react";
import type { ReactNode } from "react";

import logoUrl from "../../assets/icon.png";
import { useRendererTranslation } from "../providers";
import { nativeWindowStyles } from "../window-chrome";
import { Button } from "./button";
import { cn } from "./utils";
import { WorkspaceVaultLink } from "./vault-sidebar-entry";

const navigation = [
  {
    href: "dashboard.html",
    icon: Folder,
    label: "dashboard.sidebar.navProjects",
    page: "projects",
  },
  {
    href: "logs.html",
    icon: Clock,
    label: "dashboard.sidebar.navActivity",
    page: "activity",
  },
  {
    href: "settings.html",
    icon: Settings,
    label: "dashboard.sidebar.navSettings",
    page: "settings",
  },
] as const;

export type WorkspacePage = (typeof navigation)[number]["page"];

export const sidebarItemClass = (open: boolean, selected: boolean) =>
  cn(
    "flex rounded-lg transition-colors",
    open
      ? "h-9 w-full justify-start gap-2.5 px-2.5 text-sm"
      : "size-10 justify-center p-0",
    selected
      ? cn(
          "bg-primary/10 text-primary hover:bg-primary/15 font-semibold",
          nativeWindowStyles.selectedNavigation
        )
      : "text-muted-foreground hover:text-foreground hover:bg-secondary font-medium"
  );

export const WorkspaceSidebar = ({
  activePage,
  open,
  onClose,
  projectsCount,
  vaultControl,
  children,
}: {
  activePage: WorkspacePage;
  open: boolean;
  onClose: () => void;
  projectsCount?: number;
  vaultControl?: ReactNode;
  children?: ReactNode;
}) => {
  const { t } = useRendererTranslation();
  return (
    <>
      <aside
        id="indexPanel"
        aria-label={t("dashboard.a11y.indexLabel")}
        className={cn(
          nativeWindowStyles.sidebar,
          "bg-secondary/30 border-border/60 max-[861px]:bg-card relative z-50 flex h-full shrink-0 flex-col border-r transition-[width,transform] duration-200 ease-out motion-reduce:transition-none max-[861px]:fixed max-[861px]:inset-y-0 max-[861px]:left-0 max-[861px]:shadow-2xl",
          open
            ? "w-[var(--ui-sidebar-width)] p-3"
            : "w-[64px] items-center p-2 max-[861px]:invisible max-[861px]:-translate-x-full"
        )}
      >
        <div
          className={cn(
            "flex items-center gap-2",
            open ? "mb-3 w-full px-1 py-2" : "mb-1 py-0.5"
          )}
        >
          <img src={logoUrl} alt="" className="size-8 shrink-0 rounded-lg" />
          {open && (
            <span className="text-foreground flex-1 truncate text-sm font-semibold tracking-tight">
              {t("common.appName")}
            </span>
          )}
        </div>
        {!open && <div className="border-border/60 my-1 w-7 border-t" />}
        <div className={cn("mb-1.5 w-full", !open && "flex justify-center")}>
          {vaultControl ?? <WorkspaceVaultLink open={open} />}
        </div>
        <nav
          aria-label={t("dashboard.a11y.primaryNav")}
          className={cn(
            "my-1 flex w-full flex-col gap-1",
            !open && "items-center"
          )}
        >
          {navigation.map(({ href, icon: Icon, label, page }) => {
            const selected = activePage === page;
            const count = page === "projects" ? projectsCount : undefined;
            const name = t(label);
            const tooltip = count === undefined ? name : `${name} (${count})`;
            return (
              <Button
                key={page}
                variant="ghost"
                size="sm"
                asChild
                className={cn(
                  sidebarItemClass(open, selected),
                  "no-underline hover:no-underline"
                )}
              >
                <a
                  href={href}
                  title={tooltip}
                  aria-label={tooltip}
                  aria-current={selected ? "page" : undefined}
                  onClick={(event) => {
                    if (event.currentTarget.href === window.location.href) {
                      event.preventDefault();
                    }
                  }}
                >
                  <Icon
                    className={open ? "size-4" : "size-4.5"}
                    aria-hidden="true"
                  />
                  {open && (
                    <span className="flex-1 truncate text-left">{name}</span>
                  )}
                  {open && count !== undefined && (
                    <span className="bg-primary/15 text-primary rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold">
                      {count}
                    </span>
                  )}
                </a>
              </Button>
            );
          })}
        </nav>
        {children}
      </aside>
      <button
        type="button"
        className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs min-[861px]:hidden"
        hidden={!open}
        aria-label={t("project.sidebar.collapse")}
        onClick={onClose}
      />
    </>
  );
};
