import { i18n } from "../renderer/i18n";
import { cn } from "../renderer/ui/utils";
import { ICON_MAP, isIconName } from "./icon-registry";

export const t = (key: string, vars?: Record<string, string | number>) =>
  i18n.t(key, vars);

export const Icon = ({
  name,
  className = "",
}: {
  name: string;
  className?: string;
}) => {
  const Comp = isIconName(name) ? ICON_MAP[name] : undefined;
  if (!Comp) {
    return (
      <span
        className={`lk-icon lk-icon-${name}${className ? ` ${className}` : ""}`}
        aria-hidden="true"
      />
    );
  }
  return (
    <Comp
      className={cn("inline-block size-4 shrink-0 align-middle", className)}
      aria-hidden="true"
    />
  );
};

export const formatDate = (value: string | undefined, now: number) => {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "—";
  }
  const days = Math.floor((now - date.getTime()) / 86_400_000);
  if (days <= 0) {
    return t("dashboard.time.today");
  }
  if (days === 1) {
    return t("dashboard.time.yesterday");
  }
  if (days < 7) {
    return t("dashboard.time.daysAgo", { count: days });
  }
  if (days < 30) {
    return t("dashboard.time.weeksAgo", { count: Math.floor(days / 7) });
  }
  return date.toLocaleDateString();
};

export const formatAccessTime = (timestamp: number, now: number) => {
  const minutes = Math.floor((now - timestamp) / 60_000);
  if (minutes < 1) {
    return t("dashboard.time.justNow");
  }
  if (minutes < 60) {
    return t("dashboard.time.minutesAgo", { count: minutes });
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return t("dashboard.time.hoursAgo", { count: hours });
  }
  return formatDate(new Date(timestamp).toISOString(), now);
};
