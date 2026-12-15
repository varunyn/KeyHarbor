import type { ReactNode } from "react";

import { cn } from "./utils";

/** One row style for every sidebar destination, expanded or in the rail. */
export const sidebarRowClass = (open: boolean, selected = false) =>
  cn(
    "focus-visible:ring-ring flex shrink-0 items-center rounded-md text-[13px] no-underline transition-colors outline-none hover:no-underline focus-visible:ring-2",
    open ? "h-7 w-full gap-2 px-2" : "size-9 justify-center",
    selected
      ? "bg-foreground/10 text-foreground font-medium"
      : "text-foreground/80 hover:bg-foreground/5 hover:text-foreground"
  );

export const sidebarIconClass = (selected: boolean) =>
  cn("size-4 shrink-0", selected ? "text-primary" : "text-muted-foreground");

export const SidebarLink = ({
  open,
  href,
  label,
  title,
  selected,
  icon,
  className,
  onNavigate,
}: {
  open: boolean;
  href: string;
  label: string;
  title?: string;
  selected: boolean;
  icon: ReactNode;
  className?: string;
  /** Handles a plain click in place of a page load; modified clicks still navigate. */
  onNavigate?: () => void;
}) => (
  <a
    href={href}
    className={cn(sidebarRowClass(open, selected), className)}
    aria-current={selected ? "page" : undefined}
    aria-label={open ? undefined : (title ?? label)}
    title={title ?? label}
    onClick={(event) => {
      if (event.currentTarget.href === window.location.href) {
        event.preventDefault();
      } else if (
        onNavigate &&
        !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      ) {
        event.preventDefault();
        onNavigate();
      }
    }}
  >
    {icon}
    {open && <span className="min-w-0 flex-1 truncate text-left">{label}</span>}
  </a>
);
