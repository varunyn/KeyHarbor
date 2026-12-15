import { cn } from "./utils";

/** A macOS-style segmented control: one recessed track, the chosen segment raised. */
export const segmentedGroupClass =
  "bg-secondary border-border/60 m-0 inline-flex h-8 min-w-0 items-center gap-0.5 rounded-lg border p-0.5 in-data-[window-material=glass]:rounded-full";

export const segmentedItemClass = (active: boolean) =>
  cn(
    "h-full rounded-md px-3 text-xs font-medium transition-colors in-data-[window-material=glass]:rounded-full",
    active
      ? "bg-background text-foreground hover:bg-background shadow-xs"
      : "text-muted-foreground hover:text-foreground hover:bg-transparent"
  );
