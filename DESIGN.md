# KeyHarbor UI guide

KeyHarbor is a local secrets workspace. Keep the interface compact, consistent across pages, accessible, and clear about what each action does.

## Reuse components first

- Start with the components in [src/renderer/ui](src/renderer/ui/README.md) and existing workspace patterns.
- If a control is missing, adapt shadcn/ui with Radix primitives and the app's theme tokens. Use cmdk for searchable command lists.
- Use Tailwind utilities for layout and styling. Use custom CSS only when existing utilities and components cannot express the requirement clearly; explain the reason when introducing it.
- Add reusable controls to the shared library. Do not create page-specific copies of buttons, menus, dialogs, or navigation.
- Use the shared Radix Select for compact option pickers and Radio Group for mutually exclusive import decisions. Preserve explicit selections and Environment IDs when changing controls.
- Use the existing native macOS action menus and window framing where supported.

## Keep pages consistent

Home, Project, Access Logs, and Settings use the same sidebar. The active Vault appears below the KeyHarbor logo, above Projects, Activity, and Settings. Selecting the Vault on any page opens its management menu on Projects. Project pages show their secret views below the primary navigation. Page headings use 24px, controls and navigation 13px, secondary text 12px, and interface icons default to 16px. Reuse shared classes instead of inventing a scale for each page.

Use open page layouts with a clear heading and restrained dividers rather than nested cards around every section. The Project heading identifies the Project, keeps primary actions beside it, and groups Environment selection with the real summary. Search and filters precede the table; required configuration follows it. The Project heading, toolbar, table, and configuration section fill the available workspace width with consistent edge padding; only forms such as Settings use a bounded content width. Settings uses the shared workspace navigation and separate Appearance, App behavior, Privacy and security, and Vault sections. Use theme colors for identity, active selection, and section icons; status colors must continue to reflect real data.

Folder-derived Project names show the parent path above the final folder name on Project cards, list rows, and the Project switcher so long parent names do not hide the folder being identified. Full names remain available in hover titles and accessible navigation labels.

Sidebar expansion is one saved preference. Navigation, reload, history, and resizing preserve it; the toggle, Command/Ctrl+B, or explicit drawer dismissal changes it. Counts sit beside expanded labels and stay in tooltips when collapsed. Native zoom applies consistently across main workspace pages.

macOS uses the system interface font and native materials with accessibility fallbacks. Other platforms use bundled Geist and the shared theme. JetBrains Mono is available for credential material. Support both light and dark mode using semantic theme classes rather than hard-coded colors.

## Preserve trustworthy interactions

- Keep secrets masked by default. Preserve explicit approval, reveal timers, blur handling, clipboard clearing, and main-process security checks.
- Show real Vault data. Do not invent identities, deployment status, integrations, or credential validity.
- Label icon controls, preserve keyboard navigation and visible focus, and respect reduced motion and transparency preferences.
- Use shared dialogs and menus for focus management. Confirmations initially focus Cancel.
- Route user-facing text through `i18n.t()`. Keep fonts and assets local.
- Folder imports use one multi-select dialog with editable Project destinations, followed by a separate masked review for each Project. A sole discovered folder is preselected. Show progress and a Next Project action; closing review abandons the remaining sequence. Keep Environment selection explicit and never change source files or Git ignore rules.

## Where the details live

| Concern | Source of truth |
| --- | --- |
| Colors, platform themes, sidebar width, icon scale | [theme.css](src/styles/theme.css) |
| Text sizes and Tailwind theme mappings | [ui.css](src/styles/ui.css) |
| Shared controls and menus | [renderer/ui](src/renderer/ui/README.md) |
| Workspace navigation | [workspace-sidebar.tsx](src/renderer/ui/workspace-sidebar.tsx), [workspace-shell.tsx](src/renderer/workspace-shell.tsx), [nav-bar.tsx](src/renderer/ui/nav-bar.tsx) |
| Saved sidebar state | [use-sidebar-state.ts](src/renderer/use-sidebar-state.ts) |
| Native window framing | [window-chrome.tsx](src/renderer/window-chrome.tsx) |
| Shared native zoom | [workspace-navigation.ts](src/modules/workspace-navigation.ts) |

Load `common.css`, `theme.css`, `ui.css`, then page CSS. Keep exact values in code. When changing shared UI, verify Home, Project, Access Logs, and Settings at normal and narrow widths in both themes.
