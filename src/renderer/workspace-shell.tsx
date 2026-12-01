import type { ReactNode } from "react";
import { useEffect } from "react";

import { useRendererTranslation } from "./providers";
import { AppTopBar, CrumbSeparator, crumbsClass } from "./ui/nav-bar";
import { SidebarToggle } from "./ui/sidebar-toggle";
import { cn } from "./ui/utils";
import type { WorkspacePage } from "./ui/workspace-sidebar";
import { WorkspaceSidebar } from "./ui/workspace-sidebar";
import { closeNarrowSidebar, useSidebarState } from "./use-sidebar-state";
import { nativeWindowStyles } from "./window-chrome";

export const WorkspaceShell = ({
  activePage,
  title,
  actions,
  children,
  searchInputId,
}: {
  activePage: WorkspacePage;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  searchInputId?: string;
}) => {
  const { t } = useRendererTranslation();
  const { open, toggleSidebar, closeSidebar } = useSidebarState();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        return;
      }
      if (event.key === "Escape") {
        closeNarrowSidebar();
      } else if (
        searchInputId &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        document
          .querySelector<HTMLElement>(`#${CSS.escape(searchInputId)}`)
          ?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchInputId]);
  return (
    <div
      className={cn(
        "bg-background text-foreground flex h-dvh overflow-hidden font-sans",
        nativeWindowStyles.canvas
      )}
    >
      <WorkspaceSidebar
        activePage={activePage}
        open={open}
        onClose={closeSidebar}
      />
      <main className="bg-background flex min-w-0 flex-1 flex-col overflow-hidden">
        <AppTopBar
          left={
            <>
              <SidebarToggle expanded={open} onToggle={toggleSidebar} />
              <nav
                className={crumbsClass}
                aria-label={t("dashboard.a11y.crumbsLabel")}
              >
                <span className="shrink-0">{t("dashboard.crumbsVault")}</span>
                <CrumbSeparator />
                <span className="text-foreground truncate" aria-current="page">
                  {title}
                </span>
              </nav>
            </>
          }
          right={actions}
        />
        {children}
      </main>
    </div>
  );
};
