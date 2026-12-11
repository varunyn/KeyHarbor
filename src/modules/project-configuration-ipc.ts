import {
  isFileInput,
  isTextInput,
  validTarget,
} from "./environment-review-input";
import {
  createReviewWindowAdmission,
  failure,
  safeFailure,
  selectReviewFile,
} from "./review-ipc";

const validHandle = (handle: unknown): handle is string =>
  typeof handle === "string" && handle.length > 0 && handle.length <= 512;

const registerProjectConfigurationIpc = ({
  ipcMain,
  coordinator,
  dialog,
  getWindow,
  logger,
}) => {
  if (
    !ipcMain?.handle ||
    !coordinator ||
    !dialog?.showOpenDialog ||
    typeof getWindow !== "function"
  ) {
    throw new TypeError("Project configuration IPC dependencies are required");
  }
  const admission = createReviewWindowAdmission(
    getWindow,
    () => coordinator.clear(),
    () => coordinator.clear()
  );
  const { admitted, attachWindowCleanup } = admission;
  ipcMain.handle("projects:configurationGet", async (event, target) => {
    if (!admitted(event)) {
      return failure(
        "CONFIGURATION_INVALID_SENDER",
        "Configuration could not be loaded."
      );
    }
    if (!validTarget(target)) {
      return failure(
        "CONFIGURATION_INVALID_TARGET",
        "Choose a valid Project and Environment."
      );
    }
    return safeFailure(
      await coordinator.get(target),
      "CONFIGURATION_EVALUATION_FAILED",
      "Configuration could not be loaded."
    );
  });
  ipcMain.handle(
    "projects:configurationPreview",
    async (event, target, input) => {
      if (!admitted(event)) {
        return failure(
          "CONFIGURATION_INVALID_SENDER",
          "Configuration preview could not be opened."
        );
      }
      if (
        !validTarget(target) ||
        (!isTextInput(input) && !isFileInput(input))
      ) {
        return failure(
          "CONFIGURATION_INVALID_INPUT",
          "Choose text or a file to review."
        );
      }
      if (input.source === "text") {
        return safeFailure(
          await coordinator.preview(target, input),
          "CONFIGURATION_PREVIEW_FAILED",
          "Configuration preview could not be created."
        );
      }
      const captured = await coordinator.captureTarget(target);
      if (!captured?.success) {
        return safeFailure(
          captured,
          "CONFIGURATION_TARGET_UNAVAILABLE",
          "The selected Project is unavailable."
        );
      }
      try {
        const selection = await selectReviewFile(
          event,
          admission,
          getWindow,
          dialog,
          {
            buttonLabel: "Review",
            message: "Choose a UTF-8 template file to review.",
            title: "Choose a template file",
          }
        );
        if (selection.status !== "selected") {
          await coordinator.discard(captured.binding);
          return selection.status === "cancelled"
            ? { cancelled: true, success: false }
            : failure(
                "CONFIGURATION_PREVIEW_INVALID",
                "Configuration preview was closed."
              );
        }
        return safeFailure(
          await coordinator.preview(
            target,
            { filePath: selection.filePath, source: "file" },
            captured.binding
          ),
          "CONFIGURATION_PREVIEW_FAILED",
          "The selected file could not be reviewed."
        );
      } catch {
        await coordinator.discard(captured.binding);
        return failure(
          "CONFIGURATION_FILE_READ_FAILED",
          "The selected file could not be read."
        );
      }
    }
  );
  ipcMain.handle(
    "projects:configurationClearPreview",
    async (event, target) => {
      if (!admitted(event)) {
        return failure(
          "CONFIGURATION_INVALID_SENDER",
          "Configuration could not be cleared."
        );
      }
      if (!validTarget(target)) {
        return failure(
          "CONFIGURATION_INVALID_TARGET",
          "Choose a valid Project and Environment."
        );
      }
      return safeFailure(
        await coordinator.previewClear(target),
        "CONFIGURATION_CLEAR_PREVIEW_FAILED",
        "Clear review could not be created."
      );
    }
  );
  ipcMain.handle("projects:configurationCommit", async (event, handle) => {
    if (!admitted(event)) {
      return failure(
        "CONFIGURATION_INVALID_SENDER",
        "Configuration could not be saved."
      );
    }
    if (!validHandle(handle)) {
      return failure(
        "CONFIGURATION_PREVIEW_INVALID",
        "Review the configuration again before saving."
      );
    }
    const result = safeFailure(
      await coordinator.commit(handle),
      "CONFIGURATION_COMMIT_FAILED",
      "Configuration could not be saved."
    );
    if (result?.success) {
      try {
        logger?.logApp?.(
          `Project configuration ${result.kind === "clear" ? "cleared" : "saved"}: ${result.requiredCount} required, ${result.addedCount} added, ${result.removedCount} removed, ${result.unchangedCount} unchanged`
        );
      } catch {
        // Audit logging is best effort after the baseline has committed.
      }
    }
    return result;
  });
  ipcMain.handle("projects:configurationDiscard", (event, handle) => {
    if (!admitted(event)) {
      return failure(
        "CONFIGURATION_INVALID_SENDER",
        "Configuration review could not be closed."
      );
    }
    if (handle !== null && handle !== undefined && !validHandle(handle)) {
      return { success: true };
    }
    return coordinator.discard(handle);
  });
  attachWindowCleanup();
  return { attachWindowCleanup };
};

export = registerProjectConfigurationIpc;
