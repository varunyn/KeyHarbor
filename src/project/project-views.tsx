import { i18n } from "../renderer/i18n";
import { Button } from "../renderer/ui/button";
import {
  segmentedGroupClass,
  segmentedItemClass,
} from "../renderer/ui/segmented";
import { cn } from "../renderer/ui/utils";

export type ProjectView = "all" | "attention" | "recent" | "favorites";
export type ProjectViewCounts = Record<Exclude<ProjectView, "recent">, number>;

const viewItems = [
  ["all", "project.sidebar.viewAll"],
  ["attention", "project.sidebar.viewAttention"],
  ["recent", "project.sidebar.viewRecent"],
  ["favorites", "project.sidebar.viewFavorites"],
] as const;

/** Views narrow the secrets table, so they sit with search, not in navigation. */
export const ProjectViews = ({
  view,
  setView,
  counts,
}: {
  view: ProjectView;
  setView: (view: ProjectView) => void;
  counts: ProjectViewCounts;
}) => (
  <fieldset
    id="viewsList"
    aria-label={i18n.t("project.a11y.viewsLabel")}
    className={cn(segmentedGroupClass, "max-w-full overflow-x-auto")}
  >
    {viewItems.map(([value, label]) => {
      const count = value === "recent" ? null : counts[value];
      return (
        <Button
          key={value}
          variant="ghost"
          size="sm"
          type="button"
          aria-pressed={view === value}
          className={cn(segmentedItemClass(view === value), "gap-1.5")}
          onClick={() => setView(value)}
        >
          {i18n.t(label)}
          {count !== null && (
            <span
              className={cn(
                "tabular-nums",
                value === "attention" && count > 0
                  ? "text-warning"
                  : "text-muted-foreground"
              )}
            >
              {count}
            </span>
          )}
        </Button>
      );
    })}
  </fieldset>
);
