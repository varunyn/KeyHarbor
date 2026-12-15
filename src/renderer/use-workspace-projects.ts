import { useEffect, useMemo, useState } from "react";

import type { ProjectRecord } from "../project/bridge";
import { readSnapshotProjects, saveSnapshotProjects } from "./sidebar-snapshot";

export interface WorkspaceProjects {
  projects: readonly ProjectRecord[];
  favorites: readonly string[];
}

const byName = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: "base" });

/** Starred Projects first, then the rest, each alphabetically. */
export const orderSidebarProjects = ({
  projects,
  favorites,
}: WorkspaceProjects) => {
  const names = projects.map((project) => project.name);
  names.sort(
    (a, b) =>
      Number(favorites.includes(b)) - Number(favorites.includes(a)) ||
      byName(a, b)
  );
  return names;
};

/**
 * Pages that already hold Project data pass it in so the sidebar never shows a
 * stale list; other pages read it themselves and again when restored from
 * history. Until either arrives, the sidebar draws the names it showed last.
 */
export const useWorkspaceProjects = (provided?: WorkspaceProjects) => {
  const [loaded, setLoaded] = useState<readonly string[]>(readSnapshotProjects);
  const external = Boolean(provided);
  useEffect(() => {
    if (external) {
      return;
    }
    let live = true;
    const read = async () => {
      try {
        const [projectResult, favoriteResult] = await Promise.all([
          window.keyharbor.projects.get(),
          window.keyharbor.favorites.get(),
        ]);
        if (!live) {
          return;
        }
        setLoaded(
          orderSidebarProjects({
            favorites: favoriteResult.success
              ? favoriteResult.data.projects
              : [],
            projects: projectResult.success ? projectResult.data : [],
          })
        );
      } catch {
        // The sidebar keeps its navigation when Project metadata is unavailable.
      }
    };
    void read();
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void read();
      }
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      live = false;
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [external]);
  const names = useMemo(
    () => (provided ? orderSidebarProjects(provided) : loaded),
    [provided, loaded]
  );
  useEffect(() => saveSnapshotProjects(names), [names]);
  return names;
};
