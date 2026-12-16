import React from "react";

import { mountRenderer } from "../renderer/mount";
import { RendererProviders } from "../renderer/providers";
import { SetupScreen } from "../renderer/setup-screen";
import { clearSidebarSnapshot } from "../renderer/sidebar-snapshot";

// A locked or new Vault must not leave its names behind for the next sidebar.
clearSidebarSnapshot();

const mount = document.querySelector<HTMLElement>("#setup-root");
if (!mount) {
  throw new Error("Missing setup root element");
}
mountRenderer(
  mount,
  <RendererProviders>
    <SetupScreen />
  </RendererProviders>
);
