import type React from "react";

import { i18n } from "../renderer/i18n";
import { Button } from "../renderer/ui/button";
import { Icon } from "./icon";

const t = (key: string, vars?: Record<string, string | number>) =>
  i18n.t(key, vars);

export const LoadingSpinner = ({ label }: { label: string }) => (
  <output
    className="border-primary size-6 animate-spin rounded-full border-2 border-t-transparent"
    aria-label={label}
  />
);

const LoadingState = ({ label }: { label: string }) => (
  <div className="text-muted-foreground animate-delayed-in flex flex-col items-center justify-center gap-3 p-12 text-center text-xs">
    <LoadingSpinner label={label} />
    <p>{label}</p>
  </div>
);

const ErrorState = ({ label, retry }: { label: string; retry: () => void }) => (
  <div className="bg-destructive/10 border-destructive/20 text-destructive secrets-error-card mx-auto flex max-w-sm flex-col items-center justify-center gap-3 rounded-2xl border p-8 text-center">
    <Icon name="circle-alert" />
    <h2 className="text-sm font-semibold">{label}</h2>
    <Button variant="secondary" size="sm" type="button" onClick={retry}>
      {t("project.retry")}
    </Button>
  </div>
);

interface ProjectStateProps {
  environmentState: "loading" | "ready" | "error";
  loadState: "loading" | "ready" | "error";
  hasEntries: boolean;
  environmentName: string;
  projectName: string;
  targetAvailable: boolean;
  loadEnvironments: () => void;
  loadSecrets: () => void;
  openSecret: () => void;
}

export const ProjectState = ({
  environmentState,
  loadState,
  hasEntries,
  environmentName,
  projectName,
  targetAvailable,
  loadEnvironments,
  loadSecrets,
  openSecret,
}: ProjectStateProps) => {
  let content: React.ReactNode;
  if (environmentState === "loading") {
    content = <LoadingState label={t("project.environments.loading")} />;
  } else if (environmentState === "error") {
    content = (
      <ErrorState
        label={t("project.environments.loadFailed")}
        retry={loadEnvironments}
      />
    );
  } else if (loadState === "loading") {
    content = <LoadingState label={t("project.loadingSecrets")} />;
  } else if (loadState === "error") {
    content = <ErrorState label={t("project.loadError")} retry={loadSecrets} />;
  } else if (hasEntries) {
    content = (
      <>
        <Icon name="search" />
        <h2 className="text-foreground text-sm font-semibold">
          {t("project.emptyState.title")}
        </h2>
        <p className="text-muted-foreground text-xs">
          {t("project.table.noResults")}
        </p>
      </>
    );
  } else {
    content = (
      <>
        <Icon name="key" />
        <h2 className="text-foreground text-sm font-semibold">
          {t("project.emptyState.title")}
        </h2>
        <p className="text-muted-foreground max-w-sm text-xs">
          {t("project.environments.emptyState", {
            environment: environmentName,
            project: projectName,
          })}
        </p>
        <Button
          variant="default"
          size="sm"
          type="button"
          disabled={!targetAvailable}
          onClick={openSecret}
        >
          <Icon name="plus" />
          <span>{t("project.newSecret")}</span>
        </Button>
      </>
    );
  }
  return (
    <div className="text-muted-foreground secrets-state flex flex-col items-center justify-center gap-3 p-12 text-center text-xs">
      {content}
    </div>
  );
};

/**
 * The table keeps its header while a Project or Environment loads, so switching
 * Projects does not shift the page. With no Environment there is no table.
 */
export const tableLoadState = (
  hasTarget: boolean,
  environmentState: "loading" | "ready" | "error",
  loadState: "loading" | "ready" | "error"
) => (hasTarget || environmentState === "loading" ? loadState : "ready");
