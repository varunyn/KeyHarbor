import React from "react";

import { LockScreen } from "../renderer/lock-screen";
import { mountRenderer } from "../renderer/mount";
import { RendererProviders } from "../renderer/providers";
import { clearSidebarSnapshot } from "../renderer/sidebar-snapshot";

// A locked or new Vault must not leave its names behind for the next sidebar.
clearSidebarSnapshot();

const mount = document.querySelector<HTMLElement>("#lock-root");
if (!mount) {
  throw new Error("Missing lock root element");
}
mountRenderer(
  mount,
  <RendererProviders>
    <LockScreen />
  </RendererProviders>
);
