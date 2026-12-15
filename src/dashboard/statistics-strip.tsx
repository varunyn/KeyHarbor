import type { ProjectStatistics } from "../project/bridge";
import { cn } from "../renderer/ui/utils";
import { t } from "./dashboard-display";
import { isToneName, TONE_CLASSES } from "./icon-registry";

export const StatisticsStrip = ({
  statistics,
}: {
  statistics: ProjectStatistics;
}) => {
  const expiring = statistics.expiringSecrets > 0;
  let expiryTone = "";
  if (expiring) {
    expiryTone = statistics.hasExpired ? "text-destructive" : "text-warning";
  }
  const expired = statistics.hasExpired;
  const metrics = [
    {
      label: t("dashboard.statistics.totalProjects"),
      tone: "",
      value: statistics.totalProjects,
    },
    {
      label: t("dashboard.statistics.totalSecrets"),
      tone: "",
      value: statistics.totalSecrets,
    },
    {
      label: t(
        expired
          ? "dashboard.statistics.expiringAndExpired"
          : "dashboard.statistics.expiringSecrets"
      ),
      tone: expiryTone,
      value: statistics.expiringSecrets,
    },
    {
      label: t("dashboard.statistics.recentAccess"),
      tone: "",
      value: statistics.recentAccessCount,
    },
  ];
  return (
    <div className="dash-strip-wrap" id="stripWrap">
      <section
        className="dash-strip border-border/60 flex flex-wrap items-end gap-x-10 gap-y-4 border-y py-4"
        id="overviewStrip"
        aria-label={t("dashboard.statistics.overview")}
      >
        {metrics.map((metric) => (
          <div className="dash-metric min-w-[96px]" key={metric.label}>
            <span
              className={cn(
                "m-value text-foreground block text-xl font-semibold tracking-tight tabular-nums",
                isToneName(metric.tone) ? TONE_CLASSES[metric.tone] : ""
              )}
            >
              {metric.value}
            </span>
            <span className="m-label text-muted-foreground block text-xs">
              {metric.label}
            </span>
          </div>
        ))}
        <p className="dash-stat-note text-muted-foreground ml-auto text-xs">
          {t("dashboard.statistics.scopeLabel")}
        </p>
      </section>
    </div>
  );
};
