import { useCallback, useEffect, useRef } from "react";

export interface UseTimedClipboardOptions {
  timeoutMs?: number;
}

// Marks a copied secret that still needs clearing. It survives navigation because an
// asynchronous clipboard write started during page unload does not finish.
const PENDING_CLEAR_KEY = "keyharbor.clipboardPendingClear";

const hasPendingClear = () =>
  window.sessionStorage.getItem(PENDING_CLEAR_KEY) !== null;

export const useTimedClipboard = (options: UseTimedClipboardOptions = {}) => {
  const { timeoutMs = 30_000 } = options;
  const clipboardTimer = useRef<number | null>(null);

  // Only a value KeyHarbor copied is cleared; anything else the user copied stays.
  const clearClipboard = useCallback(async () => {
    if (!hasPendingClear()) {
      return;
    }
    try {
      await navigator.clipboard.writeText("");
      window.sessionStorage.removeItem(PENDING_CLEAR_KEY);
    } catch {
      // Clipboard access can be unavailable after the window or session closes.
    }
  }, []);

  const copyWithAutoClear = useCallback(
    async (text: string) => {
      let copied = false;
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
        window.sessionStorage.setItem(PENDING_CLEAR_KEY, "1");
      } catch {
        copied = false;
      }
      if (clipboardTimer.current) {
        window.clearTimeout(clipboardTimer.current);
      }
      clipboardTimer.current = window.setTimeout(() => {
        void clearClipboard();
        clipboardTimer.current = null;
      }, timeoutMs);
      return copied;
    },
    [clearClipboard, timeoutMs]
  );

  useEffect(() => {
    // Finish a clear that an earlier page started but could not complete.
    void clearClipboard();
    return () => {
      if (clipboardTimer.current) {
        window.clearTimeout(clipboardTimer.current);
        clipboardTimer.current = null;
        void clearClipboard();
      }
    };
  }, [clearClipboard]);

  return {
    clearClipboard,
    copyWithAutoClear,
  };
};
