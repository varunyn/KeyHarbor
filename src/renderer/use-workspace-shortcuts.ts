import { useEffect, useLayoutEffect, useRef } from "react";

import { closeNarrowSidebar } from "./use-sidebar-state";

/**
 * Workspace keyboard shortcuts shared by every page: Command/Ctrl+K focuses the page search,
 * and Escape dismisses the narrow sidebar drawer. Both stand aside while a dialog is open.
 */
export const useWorkspaceShortcuts = (
  searchInputId?: string,
  onEscape?: () => void
) => {
  const escapeHandler = useRef(onEscape);
  useLayoutEffect(() => {
    escapeHandler.current = onEscape;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        return;
      }
      if (event.key === "Escape") {
        escapeHandler.current?.();
        closeNarrowSidebar();
      } else if (
        searchInputId &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        document
          .querySelector<HTMLElement>(`#${CSS.escape(searchInputId)}`)
          ?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchInputId]);
};
