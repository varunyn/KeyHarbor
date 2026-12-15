import { cn } from "./utils";

const MONOGRAM_TONES = [
  "bg-sky-500/15 text-sky-700 in-[.dark]:text-sky-300",
  "bg-success/15 text-success",
  "bg-warning/15 text-warning",
  "bg-purple-500/15 text-purple-700 in-[.dark]:text-purple-300",
  "bg-teal-500/15 text-teal-700 in-[.dark]:text-teal-300",
  "bg-muted text-muted-foreground",
];

/** Stable initials and tone for a Project, shared by Home and the sidebar. */
export const monogram = (name: string) => {
  const clean = name.replaceAll(/[^A-Za-z0-9]/gu, "").toUpperCase();
  let hash = 0;
  // Split UTF-16 units to keep existing project colors stable for all names.
  for (const character of name.split("")) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 4_294_967_296;
  }
  return {
    initials: (clean.slice(0, 2) || "?").padEnd(2, "·"),
    tone: hash % MONOGRAM_TONES.length,
  };
};

const SIZES = {
  lg: "size-9 rounded-lg text-xs",
  md: "size-8 rounded-md text-xs",
  rail: "size-6 rounded-md text-[10px]",
  sm: "size-5 rounded-[5px] text-[11px]",
} as const;

export const ProjectMonogram = ({
  name,
  size = "md",
  className,
}: {
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}) => {
  const mark = monogram(name);
  return (
    <span
      className={cn(
        "monogram flex shrink-0 items-center justify-center font-semibold tracking-wide",
        SIZES[size],
        MONOGRAM_TONES[mark.tone],
        className
      )}
      aria-hidden="true"
    >
      {size === "sm" ? mark.initials[0] : mark.initials}
    </span>
  );
};
