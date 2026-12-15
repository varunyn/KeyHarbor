import { i18n } from "../renderer/i18n";
import { ActionMenu } from "../renderer/ui/action-menu";
import { Button } from "../renderer/ui/button";
import { cn } from "../renderer/ui/utils";
import { nativeWindowStyles } from "../renderer/window-chrome";
import type { SecretHistory, SecretRecord } from "./bridge";
import type { EnvironmentUsageEntry } from "./environment-usage";
import { Icon } from "./icon";
import { deriveType, formatDate, mask, relative } from "./secret-presentation";

const t = (key: string, vars?: Record<string, string | number>) =>
  i18n.t(key, vars);
const inspectorClassFor = (open: boolean, selected: string | null) =>
  open && selected ? "is-open" : "";

const Inspector = ({
  entry,
  vaultName,
  history,
  usage,
  reveal,
  onCopy,
  onReveal,
}: {
  entry: SecretRecord;
  vaultName: string;
  history: SecretHistory | null;
  usage: EnvironmentUsageEntry[];
  reveal: { key: string; remaining: number } | null;
  onCopy: () => void;
  onReveal: () => void;
}) => {
  const shown = Boolean(reveal);
  const audit = [
    ...(history?.history.slice(0, 4).map((item) => ({
      text: t("project.inspector.valueUpdated"),
      timestamp: item.changedAt,
    })) || []),
    {
      text: t("project.inspector.secretCreated"),
      timestamp: entry.createdAt || null,
    },
  ];
  return (
    <div className="space-y-6">
      <section aria-label={t("project.table.value")}>
        <div className="space-y-3">
          <div className="text-muted-foreground flex items-center gap-2 text-xs font-medium">
            <Icon name="lock" className="size-3.5" />
            <span>
              {t(
                shown
                  ? "project.inspector.visibleValue"
                  : "project.inspector.maskedValue"
              )}
            </span>
          </div>
          <div
            className="text-foreground bg-secondary/50 border-border/50 flex min-h-[48px] items-center rounded-lg border p-3 font-mono text-sm break-all select-text"
            id="inspectorValue"
          >
            {shown ? String(entry.value ?? "") : mask(entry.value)}
          </div>
          <div className="flex flex-col gap-2">
            <Button
              variant="default"
              type="button"
              className="w-full justify-center text-xs"
              id="inspectorCopy"
              onClick={onCopy}
            >
              <Icon name="clipboard" className="size-3.5" />
              <span>{t("project.copyValue")}</span>
            </Button>
            {!reveal && (
              <Button
                variant="secondary"
                type="button"
                className="w-full justify-center text-xs"
                id="inspectorReveal"
                onClick={onReveal}
              >
                <Icon name="eye" className="size-3.5" />
                <span>{t("project.inspector.reveal")}</span>
              </Button>
            )}
          </div>
          {reveal ? (
            <p
              className="text-warning text-xs tabular-nums"
              id="revealCountdown"
            >
              {t("project.inspector.hidesIn", { count: reveal.remaining })}
            </p>
          ) : (
            <p className="text-muted-foreground text-xs">
              {t("project.copiedDetail")}
            </p>
          )}
        </div>
      </section>
      {entry.description && (
        <section aria-label={t("project.inspector.description")}>
          <p className="text-foreground/90 text-[13px] leading-relaxed">
            {entry.description}
          </p>
        </section>
      )}
      <section
        className="space-y-2"
        aria-label={t("project.inspector.metadata")}
      >
        <h3 className="text-muted-foreground text-xs font-semibold">
          {t("project.inspector.metadata")}
        </h3>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs" id="metaGrid">
          <div>
            <dt className="text-muted-foreground">
              {t("project.inspector.created")}
            </dt>
            <dd className="text-foreground font-medium">
              {formatDate(entry.createdAt)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t("project.inspector.updated")}
            </dt>
            <dd className="text-foreground font-medium">
              {formatDate(entry.updatedAt)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t("project.inspector.version")}
            </dt>
            <dd id="metaVersion" className="text-foreground font-medium">
              {history?.totalVersions ?? "…"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t("project.inspector.expires")}
            </dt>
            <dd className="text-foreground font-medium">
              {entry.expiresAt
                ? formatDate(entry.expiresAt)
                : t("project.inspector.neverExpires")}
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-muted-foreground">
              {t("project.inspector.vault")}
            </dt>
            <dd className="text-foreground font-medium">{vaultName || "–"}</dd>
          </div>
        </dl>
      </section>
      <section className="space-y-2" aria-label={t("project.inspector.tags")}>
        <h3 className="text-muted-foreground text-xs font-semibold">
          {t("project.inspector.tags")}
        </h3>
        {entry.tags?.length ? (
          <div className="flex flex-wrap gap-1.5">
            {entry.tags.map((tag) => (
              <span
                className="bg-secondary text-muted-foreground rounded-full px-2 py-0.5 text-[11px]"
                key={tag}
              >
                #{tag}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-xs italic">
            {t("project.inspector.noTags")}
          </p>
        )}
      </section>
      <section className="space-y-2" aria-label={t("project.inspector.usage")}>
        <h3 className="text-muted-foreground text-xs font-semibold">
          {t("project.inspector.usage")}
        </h3>
        {usage.length ? (
          <ul className="divide-border/40 divide-y text-xs">
            {usage.map((item, index) => (
              <li
                key={`${item.timestamp}:${index}`}
                className="flex items-center justify-between py-2"
              >
                <span className="text-foreground font-medium">
                  {item.action}
                </span>
                <time className="text-muted-foreground">
                  {relative(item.timestamp)}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-xs italic">
            {t("project.inspector.noUsage")}
          </p>
        )}
      </section>
      <section className="space-y-2" aria-label={t("project.inspector.audit")}>
        <h3 className="text-muted-foreground text-xs font-semibold">
          {t("project.inspector.audit")}
        </h3>
        <ul className="divide-border/40 divide-y text-xs" id="auditList">
          {audit.map((item, index) => (
            <li
              key={`${item.timestamp}:${index}`}
              className="flex items-center justify-between py-2"
            >
              <span className="text-foreground font-medium">{item.text}</span>
              <time className="text-muted-foreground">
                {relative(item.timestamp)}
              </time>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

export type InspectorAction = "rotate" | "history" | "duplicate" | "delete";

interface InspectorPanelProps {
  selected: string | null;
  inspectorOpen: boolean;
  activeEntry: SecretRecord | undefined;
  menu: string | null;
  vaultName: string;
  history: SecretHistory | null;
  historyKey: string | null;
  usage: EnvironmentUsageEntry[];
  reveal: { key: string; remaining: number } | null;
  onMenuOpenChange: (open: boolean) => void;
  onAction: (action: InspectorAction) => void;
  onClose: () => void;
  onCopy: (key: string) => void;
  onReveal: (key: string) => void;
  /** While the first secrets load, keep the panel's space so the page does not reflow. */
  loading: boolean;
}

const panelClass = cn(
  nativeWindowStyles.inspector,
  "border-border bg-card/40 flex h-full w-[360px] shrink-0 flex-col border-l"
);

export const InspectorPanel = ({
  selected,
  inspectorOpen,
  activeEntry,
  menu,
  vaultName,
  history,
  historyKey,
  usage,
  reveal,
  onMenuOpenChange,
  onAction,
  onClose,
  onCopy,
  onReveal,
  loading,
}: InspectorPanelProps) =>
  loading && !selected ? (
    <aside
      aria-hidden="true"
      className={cn(panelClass, "max-[1100px]:hidden")}
    />
  ) : (
    <aside
      className={cn(
        panelClass,
        "secrets-inspector",
        inspectorClassFor(inspectorOpen, selected)
      )}
      id="inspector"
      aria-label={t("project.a11y.inspectorLabel")}
    >
      <div className="border-border/40 inspector-head flex items-center gap-3 border-b p-4">
        <span
          className="bg-secondary text-muted-foreground type-icon flex size-8 shrink-0 items-center justify-center rounded-lg"
          id="inspectorIcon"
        >
          <Icon
            name={
              activeEntry && deriveType(selected || "") === "secret"
                ? "lock"
                : "file-text"
            }
          />
        </span>
        <div className="inspector-title min-w-0 flex-1">
          <h2
            id="inspectorName"
            className="text-foreground truncate font-mono text-sm font-semibold"
          >
            {selected || "–"}
          </h2>
          <p
            id="inspectorSub"
            className="text-muted-foreground truncate text-xs"
          >
            {activeEntry
              ? `${t(deriveType(selected || "") === "secret" ? "project.inspector.secretIn" : "project.inspector.configIn")} · ${relative(activeEntry.updatedAt)}`
              : t("project.inspector.noSelection")}
          </p>
        </div>
        <ActionMenu
          open={menu === "inspector"}
          onOpenChange={onMenuOpenChange}
          items={[
            {
              label: t("project.inspector.rotateSecret"),
              onSelect: () => onAction("rotate"),
            },
            {
              label: t("project.viewHistory"),
              onSelect: () => onAction("history"),
            },
            {
              label: t("project.inspector.duplicateToProject"),
              onSelect: () => onAction("duplicate"),
            },
            { separator: true },
            {
              destructive: true,
              label: t("project.deleteSecret"),
              onSelect: () => onAction("delete"),
            },
          ]}
        >
          <Button
            variant="ghost"
            size="icon"
            type="button"
            className="text-muted-foreground hover:text-foreground row-action size-7 rounded-md"
            id="inspectorMenuBtn"
            aria-expanded={menu === "inspector"}
          >
            <Icon name="ellipsis" className="size-3.5" />
            <span className="sr-only">
              {t("project.inspector.secretActions")}
            </span>
          </Button>
        </ActionMenu>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          className="text-muted-foreground hover:text-foreground row-action size-7 rounded-md"
          id="inspectorClose"
          onClick={onClose}
        >
          <Icon name="x" className="size-3.5" />
          <span className="sr-only">{t("project.inspector.close")}</span>
        </Button>
      </div>
      <div
        className="inspector-body min-h-0 flex-1 overflow-y-auto p-4"
        id="inspectorBody"
      >
        {activeEntry && selected ? (
          <Inspector
            entry={activeEntry}
            vaultName={vaultName}
            history={historyKey === selected ? history : null}
            usage={usage}
            reveal={reveal?.key === selected ? reveal : null}
            onCopy={() => onCopy(selected)}
            onReveal={() => onReveal(selected)}
          />
        ) : (
          <div className="text-muted-foreground inspector-empty flex h-full items-center justify-center text-xs italic">
            {t("project.inspector.noSelection")}
          </div>
        )}
      </div>
    </aside>
  );
