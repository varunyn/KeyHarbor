import type { ReconciliationConflict } from "../project/bridge";
import { i18n } from "./i18n";

const t = i18n.t.bind(i18n);

/** Structural conflict codes from the Vault merge that have no secret key to display. */
const CONFLICT_REASONS = new Set([
  "default_environment_deleted",
  "default_environment_divergent",
  "environment_deleted_favorite_changed",
  "environment_name_collision",
  "environment_rename_divergent",
  "favorites_divergent",
  "last_environment_deleted",
  "local_deleted_environment_remote_changed",
  "local_deleted_project_remote_changed",
  "remote_deleted_environment_local_changed",
  "remote_deleted_project_local_changed",
]);

const reasonLabel = (reason: string) =>
  t(
    CONFLICT_REASONS.has(reason)
      ? `vault.merge.conflictReason.${reason}`
      : "vault.merge.conflictReason.other"
  );

const summarize = (keys: string[] | null | undefined) => {
  if (keys === null || keys === undefined) {
    return t("vault.merge.notConfigured");
  }
  if (!keys.length) {
    return t("vault.merge.noRequiredKeys");
  }
  const names = keys.slice(0, 8).join(", ");
  const remainder = keys.length - 8;
  const more =
    remainder > 0
      ? `, ${t("vault.merge.requiredKeysMore", { count: remainder })}`
      : "";
  return t("vault.merge.requiredKeysValue", {
    count: keys.length,
    keys: `${names}${more}`,
  });
};

const candidate = (name: string | undefined, id: string | undefined) =>
  name
    ? `${name}${id ? ` (${id.slice(0, 8)})` : ""}`
    : t("vault.merge.defaultSelection");

const environmentLabel = (conflict: ReconciliationConflict) => {
  if (conflict.kind === "environment_default") {
    return t("vault.merge.defaultCandidates", {
      disk: conflict.diskEnvironmentName || t("vault.merge.defaultSelection"),
      session:
        conflict.sessionEnvironmentName || t("vault.merge.defaultSelection"),
    });
  }
  if (conflict.reason === "environment_name_collision") {
    return t("vault.merge.conflictCandidates", {
      disk: candidate(conflict.diskEnvironmentName, conflict.diskEnvironmentId),
      session: candidate(
        conflict.sessionEnvironmentName,
        conflict.sessionEnvironmentId
      ),
    });
  }
  return (
    conflict.environmentName ||
    conflict.environmentId ||
    t("vault.merge.projectLevel")
  );
};

const COLUMNS = [
  "colProject",
  "colEnvironment",
  "colSecret",
  "colSession",
  "colDisk",
];

export const ReconciliationTable = ({
  conflicts,
}: {
  conflicts: ReconciliationConflict[];
}) => (
  <div className="lk-vault-merge-table-scroll">
    <table className="lk-vault-merge-table">
      <thead>
        <tr>
          {COLUMNS.map((key) => (
            <th key={key} scope="col">
              {t(`vault.merge.${key}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {conflicts.map((conflict, index) => {
          const configuration = conflict.kind === "configurationBaseline";
          const environment = environmentLabel(conflict);
          let detail = conflict.key || reasonLabel(conflict.reason);
          if (configuration) {
            detail = t("vault.merge.requiredKeysLabel");
          }
          return (
            <tr
              className="lk-vault-merge-row-conflict"
              key={`${conflict.project || ""}:${environment}:${conflict.key || index}`}
            >
              <td>{conflict.project || "—"}</td>
              <td>{environment}</td>
              <td>{detail}</td>
              <td>
                <code>
                  {configuration
                    ? summarize(conflict.sessionRequiredKeys)
                    : conflict.sessionPreview || "—"}
                </code>
              </td>
              <td>
                <code>
                  {configuration
                    ? summarize(conflict.diskRequiredKeys)
                    : conflict.diskPreview || "—"}
                </code>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
