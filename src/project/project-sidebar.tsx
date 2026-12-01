import { useRendererTranslation } from "../renderer/providers";
import { Button } from "../renderer/ui/button";
import { cn } from "../renderer/ui/utils";
import {
  sidebarItemClass,
  WorkspaceSidebar,
} from "../renderer/ui/workspace-sidebar";
import { Icon } from "./components";
import { relative } from "./secret-presentation";

export type ProjectView = "all" | "attention" | "recent" | "favorites";
interface ProjectSidebarProps {
  indexOpen: boolean;
  closeSidebar: () => void;
  view: ProjectView;
  setView: (view: ProjectView) => void;
  totalCount: number;
  attention: number;
  favoriteCount: number;
  syncAt: number;
}
const viewItems = [
  { icon: "list", label: "project.sidebar.viewAll", value: "all" },
  {
    icon: "circle-alert",
    label: "project.sidebar.viewAttention",
    value: "attention",
  },
  { icon: "clock", label: "project.sidebar.viewRecent", value: "recent" },
  { icon: "star", label: "project.sidebar.viewFavorites", value: "favorites" },
] as const;

interface ViewButtonProps {
  indexOpen: boolean;
  icon: string;
  tooltip: string;
  label: string;
  count: number | null;
  selected: boolean;
  onSelect: () => void;
}

const ViewButton = ({
  indexOpen,
  icon,
  tooltip,
  label,
  count,
  selected,
  onSelect,
}: ViewButtonProps) => (
  <Button
    variant="ghost"
    size="sm"
    type="button"
    className={sidebarItemClass(indexOpen, selected)}
    aria-pressed={selected}
    title={tooltip}
    aria-label={tooltip}
    onClick={onSelect}
  >
    <Icon name={icon} className={indexOpen ? "size-4" : "size-4.5"} />
    {indexOpen && (
      <>
        <span className="flex-1 truncate text-left">{label}</span>
        {count !== null && (
          <span
            className={cn(
              "rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold",
              selected ? "text-primary" : "text-muted-foreground"
            )}
          >
            {count}
          </span>
        )}
      </>
    )}
  </Button>
);

export const ProjectSidebar = ({
  indexOpen,
  closeSidebar,
  view,
  setView,
  totalCount,
  attention,
  favoriteCount,
  syncAt,
}: ProjectSidebarProps) => {
  const { t } = useRendererTranslation();
  const viewCounts: Record<ProjectView, number | null> = {
    all: totalCount,
    attention,
    favorites: favoriteCount,
    recent: null,
  };
  const syncedText = t("project.sidebar.synced", {
    time: relative(new Date(syncAt).toISOString()),
  });
  return (
    <WorkspaceSidebar
      activePage="projects"
      open={indexOpen}
      onClose={closeSidebar}
    >
      {indexOpen ? (
        <p className="text-muted-foreground mt-6 mb-2 px-2.5 text-[11px] font-semibold tracking-wider uppercase">
          {t("project.sidebar.viewsLabel")}
        </p>
      ) : (
        <div
          className="border-border/60 my-1 w-7 border-t"
          aria-hidden="true"
        />
      )}
      <section
        className={cn(
          "flex flex-col gap-1",
          indexOpen ? "w-full flex-1" : "w-full flex-1 items-center"
        )}
        id="viewsList"
        aria-label={t("project.a11y.viewsLabel")}
      >
        {viewItems.map(({ value: item, label, icon }) => (
          <ViewButton
            key={item}
            indexOpen={indexOpen}
            icon={icon}
            label={t(label)}
            tooltip={
              viewCounts[item] === null
                ? t(label)
                : `${t(label)} (${viewCounts[item]})`
            }
            count={viewCounts[item]}
            selected={view === item}
            onSelect={() => setView(item)}
          />
        ))}
      </section>
      <div
        className={cn(
          "text-muted-foreground mt-auto flex items-center transition-colors",
          indexOpen ? "gap-2.5 p-2 text-xs" : "size-8 justify-center p-0"
        )}
        title={syncedText}
      >
        <span
          className="bg-success size-2 shrink-0 rounded-full"
          aria-hidden="true"
        />
        {indexOpen ? (
          <span id="syncLabel" className="truncate text-xs">
            {syncedText}
          </span>
        ) : (
          <span id="syncLabel" className="sr-only">
            {syncedText}
          </span>
        )}
      </div>
    </WorkspaceSidebar>
  );
};
