/** IPC admission and native file selection shared by import and configuration reviews. */

interface ReviewWebContents {
  id: number;
  on: (event: string, listener: (...args: never[]) => void) => void;
}

export interface ReviewWindow {
  isDestroyed?: () => boolean;
  once?: (event: "closed", listener: () => void) => void;
  webContents: ReviewWebContents;
}

interface ReviewIpcEvent {
  sender?: { id?: number };
}

export interface ReviewFailureResult {
  code: string;
  error: string;
  success: false;
}

export const failure = (code: string, error: string): ReviewFailureResult => ({
  code,
  error,
  success: false,
});

/** Passes coordinator results through and replaces anything malformed with a safe failure. */
export const safeFailure = <T>(
  result: T,
  code: string,
  message: string
): T | ReviewFailureResult => {
  if (
    result &&
    typeof result === "object" &&
    "success" in result &&
    (result.success === true ||
      (result.success === false &&
        "code" in result &&
        typeof result.code === "string" &&
        "error" in result &&
        typeof result.error === "string"))
  ) {
    return result;
  }
  return failure(code, message);
};

export interface ReviewWindowAdmission {
  admitted: (event: ReviewIpcEvent) => boolean;
  attachWindowCleanup: () => void;
}

/**
 * Admits IPC only from the current main window and retires outstanding
 * reviews when that window navigates, crashes, or closes.
 */
export const createReviewWindowAdmission = (
  getWindow: () => ReviewWindow | null | undefined,
  clearOnNavigation: () => void,
  clear: () => void
): ReviewWindowAdmission => {
  const attachedContents = new WeakSet<ReviewWebContents>();
  const attachWindowCleanup = () => {
    const window = getWindow();
    if (!window || window.isDestroyed?.()) {
      return;
    }
    const contents = window.webContents;
    if (contents && !attachedContents.has(contents)) {
      attachedContents.add(contents);
      contents.on(
        "did-start-navigation",
        (_event: never, _url: never, _inPlace: never, isMainFrame: boolean) => {
          if (isMainFrame) {
            clearOnNavigation();
          }
        }
      );
      contents.on("render-process-gone", () => clear());
      window.once?.("closed", () => clear());
    }
  };
  const admitted = (event: ReviewIpcEvent) => {
    attachWindowCleanup();
    const window = getWindow();
    return Boolean(
      window &&
      !window.isDestroyed?.() &&
      event?.sender?.id === window.webContents?.id
    );
  };
  return { admitted, attachWindowCleanup };
};

interface OpenDialogResult {
  canceled?: boolean;
  filePaths?: string[];
}

export interface ReviewFileDialog {
  showOpenDialog: (
    window: ReviewWindow,
    options: {
      buttonLabel: string;
      message: string;
      properties: string[];
      title: string;
    }
  ) => Promise<OpenDialogResult | null | undefined>;
}

export type ReviewFileSelection =
  | { status: "selected"; filePath: string }
  | { status: "cancelled" }
  | { status: "closed" };

/**
 * Opens the native file picker attached to the admitted window. A selection
 * is accepted only while the same window still owns the request.
 */
export const selectReviewFile = async (
  event: ReviewIpcEvent,
  admission: ReviewWindowAdmission,
  getWindow: () => ReviewWindow | null | undefined,
  dialog: ReviewFileDialog,
  labels: { buttonLabel: string; message: string; title: string }
): Promise<ReviewFileSelection> => {
  const selectionWindow = getWindow();
  if (
    !selectionWindow ||
    selectionWindow.isDestroyed?.() ||
    !admission.admitted(event)
  ) {
    return { status: "closed" };
  }
  const properties = ["openFile"];
  if (process.platform !== "linux") {
    properties.push("showHiddenFiles");
  }
  const result = await dialog.showOpenDialog(selectionWindow, {
    ...labels,
    properties,
  });
  const filePath = Array.isArray(result?.filePaths)
    ? result.filePaths[0]
    : undefined;
  if (result?.canceled || !filePath) {
    return { status: "cancelled" };
  }
  if (
    !admission.admitted(event) ||
    getWindow() !== selectionWindow ||
    selectionWindow.isDestroyed?.()
  ) {
    return { status: "closed" };
  }
  return { filePath, status: "selected" };
};
