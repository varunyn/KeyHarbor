# Shared UI controls

Editable shadcn/ui New York components, adapted from the official registry on October 2, 2026 (MIT): https://ui.shadcn.com/r/styles/new-york/ . Button, Input, Dialog, ModalDialog, Dropdown Menu, and Popover use local theme tokens and Radix primitives. Command uses cmdk for accessible search and keyboard navigation. Dialog close labels come from the caller's translations. No external assets or runtime network requests are needed.

The homepage, project secrets screen, Settings, Access Logs, and Vault reconciliation share these controls. The confirmation hook replaces blocking browser prompts with translated in-app decisions, starts focus on Cancel, and cancels pending requests when the Vault session changes or the page retires. Tailwind utilities omit Preflight so existing renderer defaults remain intact. Global shared styles live in `src/styles/common.css`, platform-aware light/dark theme tokens in `theme.css`, and Tailwind theme mappings and utilities in `ui.css`. Load them in that order, followed by page composition in `dashboard.css` or `project.css`. Import individual components rather than a barrel.

The shared Checkbox follows the current [shadcn/ui Radix Checkbox](https://ui.shadcn.com/docs/components/radix/checkbox) pattern, adapted on October 23, 2026 with `@radix-ui/react-checkbox` 1.4.1 and local theme tokens.

`ModalDialog` standardizes Radix Dialog chrome, autofocus, focus restoration, accessible title/descriptions, and footer actions across renderer screens.

The shared Select and Radio Group follow the shadcn/ui Radix patterns, adapted on October 23, 2026 with `@radix-ui/react-select` 2.4.1 and `@radix-ui/react-radio-group` 1.5.1. Select accepts typed string options and preserves controlled values; empty option lists are disabled. Settings and Project destination pickers share it. Duplicate import decisions use one Radio Group per key, with explicit occurrence or Skip Key selection.

`ActionMenu` uses Electron system menus on macOS for standard action lists, with the shared Radix dropdown elsewhere and as a fallback. Rich and searchable pickers use Popover and Command. Native menu IPC carries only bounded labels, action IDs, and a window-relative anchor; actions run through the original renderer handlers after selection.

Home, Project, Access Logs, and Settings use `workspace-sidebar.tsx` for their primary links, 208px expanded sidebar, 64px rail, and narrow drawer. The `vault-sidebar-entry.tsx` control shows the active Vault above navigation and opens the Vault menu on Projects. The shared `sidebar-toggle.tsx` updates the saved preference in `../use-sidebar-state.ts`. Counts sit beside expanded labels and appear in tooltips when collapsed. `../workspace-shell.tsx` composes the sidebar and `nav-bar.tsx` for Access Logs and Settings. `../window-chrome.tsx` handles native macOS framing.

`ui.css` defines pixel-based text sizes; `theme.css` fixes interface SVG sizes independently of the legacy 13px root. macOS uses the system interface font and native colors; other platforms use bundled Geist and the existing navy/cyan palette. JetBrains Mono remains bundled for credential material. Keep the shared page scale intact; native zoom is configured in `src/modules/workspace-navigation.ts` and must remain consistent across page navigation. See the root `DESIGN.md` for the current contract.
