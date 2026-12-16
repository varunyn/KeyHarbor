import { readdirSync } from "node:fs";
import path from "node:path";

import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const sourceRoot = import.meta.dirname;
const viewsRoot = path.join(sourceRoot, "src", "views");
const outputRoot = path.join(sourceRoot, "src", "renderer-build");
const htmlEntries = Object.fromEntries(
  readdirSync(viewsRoot)
    .filter((file) => file.endsWith(".html"))
    .map((file) => [`views/${file.slice(0, -5)}`, path.join(viewsRoot, file)])
);

/**
 * Each page's entry script draws the whole window in its first render, so let
 * it hold the first paint: navigating between pages then never shows an empty
 * window.
 */
const renderBlockingEntry = {
  name: "render-blocking-entry",
  transformIndexHtml: {
    handler: (html) =>
      html.replace(
        '<script type="module" ',
        '<script type="module" blocking="render" '
      ),
    order: "post",
  },
};

export default defineConfig({
  base: "./",
  build: {
    emptyOutDir: true,
    outDir: outputRoot,
    rollupOptions: { input: htmlEntries },
  },
  plugins: [tailwindcss(), renderBlockingEntry],
  publicDir: false,
  resolve: { alias: { "@": path.join(sourceRoot, "src") } },
  root: path.join(sourceRoot, "src"),
});
