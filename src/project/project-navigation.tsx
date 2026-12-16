import type { ComponentType } from "react";
import { useSyncExternalStore } from "react";

import { mountRenderer } from "../renderer/mount";
import { RendererProviders } from "../renderer/providers";

const PROJECT_CHANGED = "keyharbor:project-changed";

const readProjectName = () =>
  new URLSearchParams(window.location.search).get("name") || "";

const subscribe = (onChange: () => void) => {
  window.addEventListener("popstate", onChange);
  window.addEventListener(PROJECT_CHANGED, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(PROJECT_CHANGED, onChange);
  };
};

/**
 * Opens another Project without reloading the window, so the sidebar and
 * window chrome stay put and only the Project view is replaced.
 */
export const openProjectInPlace = (name: string) => {
  if (name === readProjectName()) {
    return;
  }
  window.history.pushState(
    null,
    "",
    `project.html?name=${encodeURIComponent(name)}`
  );
  window.dispatchEvent(new Event(PROJECT_CHANGED));
};

/**
 * Remounts the Project view whenever the Project in the URL changes. The
 * view's own teardown then runs exactly as when a page is left: pending work
 * is retired, reveals end, and KeyHarbor's clipboard contents are cleared.
 */
const InPlaceProject = ({ app: App }: { app: ComponentType }) => {
  const projectName = useSyncExternalStore(subscribe, readProjectName);
  return <App key={projectName} />;
};

export const mountProjectView = (app: ComponentType) => {
  const mount = document.querySelector<HTMLElement>("#project-root");
  if (mount) {
    mountRenderer(
      mount,
      <RendererProviders>
        <InPlaceProject app={app} />
      </RendererProviders>
    );
  }
};
