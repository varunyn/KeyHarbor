import { Clock, LayoutGrid, Lock, Settings } from "lucide-react";
import type { ReactNode } from "react";

import { i18n } from "../i18n";
import { notificationManager } from "../notifications";
import { useRendererTranslation } from "../providers";
import type { WorkspaceProjects } from "../use-workspace-projects";
import { useWorkspaceProjects } from "../use-workspace-projects";
import { nativeWindowStyles, TitlebarDragRegion } from "../window-chrome";
import { Button } from "./button";
import { ProjectMonogram } from "./project-monogram";
import { projectLeafName } from "./project-name";
import { SidebarLink, sidebarIconClass } from "./sidebar-row";
import { cn } from "./utils";
import { WorkspaceVaultMenu } from "./vault-menu";

export type WorkspacePage = "projects" | "project" | "activity" | "settings";

const lockActiveVault = async () => {
  try {
    const result = await window.keyharbor.vault.lock();
    if (!result.success) {
      notificationManager.error(
        result.error ||
          i18n.t("dashboard.notifications.lockError", { error: "" })
      );
    }
  } catch (error) {
    notificationManager.error(
      i18n.t("dashboard.notifications.lockError", {
        error: error instanceof Error ? error.message : "",
      })
    );
  }
};

const SidebarProjects = ({
  open,
  names,
  activeProject,
  onOpenProject,
}: {
  open: boolean;
  names: readonly string[];
  activeProject?: string;
  onOpenProject?: (name: string) => void;
}) => {
  const { t } = useRendererTranslation();
  const heading = t("dashboard.sidebar.projectsSection");
  return (
    <section
      aria-label={heading}
      className={cn(
        "mt-4 flex min-h-0 w-full flex-1 flex-col",
        !open && "mt-2 items-center"
      )}
    >
      {open ? (
        <h2 className="text-muted-foreground mb-1 px-2 text-[11px] font-semibold">
          {heading}
        </h2>
      ) : (
        <div
          className="border-border/60 mb-2 w-6 border-t"
          aria-hidden="true"
        />
      )}
      <div
        className={cn(
          "-mx-1 flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-1",
          !open && "items-center"
        )}
      >
        {names.map((name) => {
          const selected = name === activeProject;
          return (
            <SidebarLink
              key={name}
              open={open}
              href={`project.html?name=${encodeURIComponent(name)}`}
              label={projectLeafName(name)}
              title={name}
              selected={selected}
              onNavigate={onOpenProject && (() => onOpenProject(name))}
              icon={<ProjectMonogram name={name} size={open ? "sm" : "rail"} />}
            />
          );
        })}
        {open && names.length === 0 && (
          <p className="text-muted-foreground px-2 py-1 text-xs">
            {t("dashboard.sidebar.noProjects")}
          </p>
        )}
      </div>
    </section>
  );
};

/**
 * The same sidebar on every workspace page: who (Vault), where (overview,
 * activity, each Project), and the two Vault-wide actions (Settings, Lock).
 */
export const WorkspaceSidebar = ({
  activePage,
  activeProject,
  open,
  onClose,
  onLock = lockActiveVault,
  onOpenProject,
  projects,
  vaultControl,
}: {
  activePage: WorkspacePage;
  activeProject?: string;
  open: boolean;
  onClose: () => void;
  onLock?: () => void | Promise<void>;
  /** Opens a Project without reloading the window, when the page supports it. */
  onOpenProject?: (name: string) => void;
  projects?: WorkspaceProjects;
  vaultControl?: ReactNode;
}) => {
  const { t } = useRendererTranslation();
  const names = useWorkspaceProjects(projects);
  const lockLabel = t("dashboard.lock");
  const navigation = [
    {
      Icon: LayoutGrid,
      href: "dashboard.html",
      label: t("dashboard.sidebar.navAllProjects"),
      page: "projects",
    },
    {
      Icon: Clock,
      href: "logs.html",
      label: t("dashboard.sidebar.navActivity"),
      page: "activity",
    },
  ] as const;
  const settingsSelected = activePage === "settings";
  return (
    <>
      <aside
        id="indexPanel"
        aria-label={t("dashboard.a11y.indexLabel")}
        className={cn(
          "bg-secondary/30 border-border/60 max-[861px]:bg-card relative z-50 flex h-full shrink-0 flex-col border-r pt-2 pb-2 transition-[width,transform] duration-200 ease-out motion-reduce:transition-none max-[861px]:fixed max-[861px]:inset-y-0 max-[861px]:left-0 max-[861px]:shadow-2xl",
          nativeWindowStyles.sidebar,
          open
            ? "w-[var(--ui-sidebar-width)] px-2"
            : cn(
                "w-[64px] items-center px-2 max-[861px]:invisible max-[861px]:-translate-x-full",
                nativeWindowStyles.sidebarRail
              )
        )}
      >
        <TitlebarDragRegion />
        <div className={cn("mb-3 w-full", !open && "flex justify-center")}>
          {vaultControl ?? <WorkspaceVaultMenu open={open} />}
        </div>
        <nav
          aria-label={t("dashboard.a11y.primaryNav")}
          className={cn("flex w-full flex-col gap-px", !open && "items-center")}
        >
          {navigation.map(({ href, Icon, label, page }) => (
            <SidebarLink
              key={page}
              open={open}
              href={href}
              label={label}
              selected={activePage === page}
              icon={
                <Icon
                  className={sidebarIconClass(activePage === page)}
                  aria-hidden="true"
                />
              }
            />
          ))}
        </nav>
        <SidebarProjects
          open={open}
          names={names}
          activeProject={activeProject}
          onOpenProject={onOpenProject}
        />
        <div
          className={cn(
            "border-border/60 mt-2 flex w-full shrink-0 gap-1 border-t pt-2",
            open ? "items-center" : "flex-col items-center"
          )}
        >
          <SidebarLink
            open={open}
            href="settings.html"
            className={open ? "w-auto min-w-0 flex-1" : undefined}
            label={t("dashboard.sidebar.navSettings")}
            selected={settingsSelected}
            icon={
              <Settings
                className={sidebarIconClass(settingsSelected)}
                aria-hidden="true"
              />
            }
          />
          <Button
            variant="ghost"
            size="icon"
            type="button"
            id="lock-btn"
            className={cn(
              "text-muted-foreground hover:text-foreground hover:bg-foreground/5 shrink-0 rounded-md",
              open ? "size-7" : "size-9"
            )}
            aria-label={lockLabel}
            title={lockLabel}
            onClick={() => {
              void onLock();
            }}
          >
            <Lock className="size-4" aria-hidden="true" />
          </Button>
        </div>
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
