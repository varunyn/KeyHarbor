import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";

export const mountRenderer = (element: HTMLElement, view: ReactNode) => {
  let root: Root | null = null;
  const render = () => {
    const next = createRoot(element);
    root = next;
    // Commit the first render now, while the entry script still holds the
    // first paint, so a page never shows an empty window between loads.
    flushSync(() => next.render(view));
  };
  const unmount = () => {
    root?.unmount();
    root = null;
  };
  const onPagehide = () => unmount();
  const onPageshow = (event: PageTransitionEvent) => {
    if (event.persisted && !root) {
      render();
    }
  };
  render();
  window.addEventListener("pagehide", onPagehide);
  window.addEventListener("pageshow", onPageshow);
  return () => {
    window.removeEventListener("pagehide", onPagehide);
    window.removeEventListener("pageshow", onPageshow);
    unmount();
  };
};
