import type { ProjectRecord } from "../project/bridge";
import { Button } from "../renderer/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../renderer/ui/dropdown-menu";
import { ProjectMonogram } from "../renderer/ui/project-monogram";
import { ProjectName } from "../renderer/ui/project-name";
import { cn } from "../renderer/ui/utils";
import { formatAccessTime, formatDate, Icon, t } from "./dashboard-display";

export const ProjectActions = ({
  project,
  favorite,
  isMenuOpen,
  onToggleFavorite,
  onOpenMenu,
  onDeleteProject,
}: {
  project: ProjectRecord;
  favorite: boolean;
  isMenuOpen: boolean;
  onToggleFavorite: (name: string) => void;
  onOpenMenu: (open: boolean) => void;
  onDeleteProject: (name: string) => void;
}) => (
  <span className="dash-card-actions relative z-10 flex shrink-0 items-center gap-1">
    <Button
      variant="ghost"
      size="icon"
      type="button"
      className={cn(
        "dash-icon-btn text-muted-foreground hover:bg-secondary hover:text-foreground size-8 rounded-lg transition-colors",
        favorite && "is-fav text-warning"
      )}
      aria-pressed={favorite}
      aria-label={t(
        favorite ? "project.removeFromFavorites" : "project.addToFavorites"
      )}
      title={t(
        favorite ? "project.removeFromFavorites" : "project.addToFavorites"
      )}
      onClick={() => onToggleFavorite(project.name)}
    >
      <Icon name="star" />
    </Button>
    <DropdownMenu open={isMenuOpen} onOpenChange={onOpenMenu}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          className="dash-icon-btn text-muted-foreground hover:bg-secondary hover:text-foreground size-8 rounded-lg"
          aria-label={t("dashboard.a11y.menuLabel")}
        >
          <Icon name="ellipsis" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-[140px] p-1"
        onClick={(event) => event.stopPropagation()}
      >
        <DropdownMenuItem
          className="text-destructive focus:text-destructive cursor-pointer rounded-md px-2.5 py-1.5 text-xs"
          onSelect={() => onDeleteProject(project.name)}
        >
          {t("dashboard.deleteProject.deleteBtn")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </span>
);

export const ProjectCard = ({
  project,
  access,
  now,
  favorite,
  isMenuOpen,
  onOpenProject,
  onToggleFavorite,
  onOpenMenu,
  onDeleteProject,
}: {
  project: ProjectRecord;
  access?: number;
  now: number;
  favorite: boolean;
  isMenuOpen: boolean;
  onOpenProject: (name: string) => void;
  onToggleFavorite: (name: string) => void;
  onOpenMenu: (open: boolean) => void;
  onDeleteProject: (name: string) => void;
}) => {
  const counts = [
    t(
      project.secretCount === 1
        ? "dashboard.secretCountOne"
        : "dashboard.secretCount",
      { count: project.secretCount }
    ),
    t(
      project.environmentCount === 1
        ? "dashboard.card.environmentOne"
        : "dashboard.card.environments",
      { count: project.environmentCount }
    ),
  ].join(" · ");

  return (
    <article
      className="dash-card group border-border/70 bg-card hover:bg-secondary/40 relative flex flex-col gap-3 rounded-xl border p-4 transition-colors duration-150"
      data-list-key={project.name}
    >
      <a
        className="absolute inset-0 z-0 rounded-[inherit]"
        href={`project.html?name=${encodeURIComponent(project.name)}`}
        aria-label={t("dashboard.card.openProject", { name: project.name })}
        title={project.name}
        onKeyDown={(event) => {
          if (event.key === " ") {
            event.preventDefault();
            onOpenProject(project.name);
          }
        }}
      >
        <span className="sr-only">
          {t("dashboard.card.openProject", { name: project.name })}
        </span>
      </a>
      <div className="dash-card-top flex items-center gap-3">
        <ProjectMonogram name={project.name} size="lg" />
        <ProjectName
          name={project.name}
          wrap
          className="dash-card-name text-foreground flex-1 text-sm font-semibold"
        />
        <ProjectActions
          project={project}
          favorite={favorite}
          isMenuOpen={isMenuOpen}
          onToggleFavorite={onToggleFavorite}
          onOpenMenu={onOpenMenu}
          onDeleteProject={onDeleteProject}
        />
      </div>
      <div className="dash-card-foot text-muted-foreground space-y-0.5 text-xs tabular-nums">
        <p className="dash-card-counts text-foreground/80">{counts}</p>
        <p>
          {t("dashboard.updated", {
            time: formatDate(project.updatedAt, now),
          })}
          {access !== undefined && (
            <span className="access-line">
              {" · "}
              {t("dashboard.card.lastAccessed", {
                time: formatAccessTime(access, now),
              })}
            </span>
          )}
        </p>
      </div>
    </article>
  );
};

export const ProjectRow = ({
  project,
  now,
  favorite,
  isMenuOpen,
  onOpenProject,
  onToggleFavorite,
  onOpenMenu,
  onDeleteProject,
}: {
  project: ProjectRecord;
  now: number;
  favorite: boolean;
  isMenuOpen: boolean;
  onOpenProject: (name: string) => void;
  onToggleFavorite: (name: string) => void;
  onOpenMenu: (open: boolean) => void;
  onDeleteProject: (name: string) => void;
}) => (
  <div
    className="dash-row group bg-card hover:bg-secondary/40 relative flex min-h-[52px] items-center gap-3 p-3.5 transition-colors"
    data-list-key={project.name}
  >
    <a
      className="absolute inset-0 z-0 rounded-[inherit]"
      href={`project.html?name=${encodeURIComponent(project.name)}`}
      aria-label={t("dashboard.card.openProject", { name: project.name })}
      title={project.name}
      onKeyDown={(event) => {
        if (event.key === " ") {
          event.preventDefault();
          onOpenProject(project.name);
        }
      }}
    >
      <span className="sr-only">
        {t("dashboard.card.openProject", { name: project.name })}
      </span>
    </a>
    <ProjectMonogram name={project.name} />
    <div className="row-main min-w-0 flex-1">
      <ProjectName
        name={project.name}
        wrap
        className="row-name text-foreground text-sm font-semibold"
      />
      <div className="row-sub text-muted-foreground truncate text-xs tabular-nums">
        {t("dashboard.updated", {
          time: formatDate(project.updatedAt, now),
        })}
      </div>
    </div>
    <div className="row-meta text-muted-foreground px-2 text-xs tabular-nums">
      {t(
        project.secretCount === 1
          ? "dashboard.secretCountOne"
          : "dashboard.secretCount",
        project.secretCount === 1 ? undefined : { count: project.secretCount }
      )}
    </div>
    <ProjectActions
      project={project}
      favorite={favorite}
      isMenuOpen={isMenuOpen}
      onToggleFavorite={onToggleFavorite}
      onOpenMenu={onOpenMenu}
      onDeleteProject={onDeleteProject}
    />
  </div>
);
