import React, { createContext, useContext, useEffect, useReducer } from "react";
import type { ReactNode } from "react";

import type { AppTheme, ThemeChangePayload } from "../project/bridge";
import { readBootTheme, saveBootTheme } from "./boot-cache";
import { i18n } from "./i18n";
import { NotificationViewport } from "./notifications";
import { ReconciliationLayer } from "./reconciliation";

const TranslationReady = createContext(0);
const translate = (key: string, vars?: Record<string, unknown>) =>
  i18n.t(key, vars);
export const useRendererTranslation = () => {
  useContext(TranslationReady);
  return { t: translate };
};

const applyThemeToDocument = (
  theme: AppTheme,
  shouldUseDarkColors?: boolean
) => {
  const isDark =
    theme === "dark" ||
    (theme !== "light" &&
      (shouldUseDarkColors ??
        window.matchMedia("(prefers-color-scheme: dark)").matches));
  const effectiveTheme = isDark ? "dark" : "light";
  document.documentElement.dataset.theme = effectiveTheme;
  document.body.dataset.theme = effectiveTheme;
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.classList.toggle("light", !isDark);
  document.body.classList.toggle("dark", isDark);
  document.body.classList.toggle("light", !isDark);
};

const HEX_COLOR = /^#[0-9a-f]{6}$/iu;

const applyWindowMaterial = (payload: ThemeChangePayload) => {
  const material = payload.macWindowMaterial;
  const accent = payload.systemAccentColor;
  if (accent && HEX_COLOR.test(accent)) {
    document.body.style.setProperty("--ui-system-accent", accent);
  } else {
    document.body.style.removeProperty("--ui-system-accent");
  }
  document.body.classList.toggle("mac-native-window", Boolean(material));
  document.body.dataset.windowMaterial = material ?? "none";
  document.body.classList.toggle("mac-opaque-window", material === "opaque");
  document.body.classList.toggle("bg-transparent", Boolean(material));
  document.body.classList.toggle("bg-background", !material);
  document.documentElement.classList.toggle(
    "bg-transparent",
    Boolean(material)
  );
};

// Paint the first frame with the previous page's theme and window material;
// the main process confirms or corrects them once the page has mounted.
const bootTheme = readBootTheme();
if (bootTheme) {
  applyThemeToDocument(bootTheme.theme, bootTheme.shouldUseDarkColors);
  applyWindowMaterial(bootTheme);
}
document.body.classList.add(`platform-${window.platform}`);

export const RendererProviders = ({ children }: { children: ReactNode }) => {
  const [revision, bump] = useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    let live = true;
    const unsubscribe = i18n.subscribe(() => {
      if (live) {
        bump();
      }
    });
    document.body.classList.add(
      `platform-${window.platform}`,
      "window-focused"
    );
    const removeFocus = window.keyharbor.onWindowFocusChanged((focused) => {
      document.body.classList.toggle("window-focused", focused);
      document.body.classList.toggle("window-blurred", !focused);
    });

    const removeTheme = window.keyharbor.theme?.onThemeChanged?.((payload) => {
      if (live) {
        applyThemeToDocument(payload.theme, payload.shouldUseDarkColors);
        applyWindowMaterial(payload);
        saveBootTheme(payload);
      }
    });

    const initTheme = async () => {
      try {
        const payload = await window.keyharbor.theme?.get();
        if (live && payload) {
          applyThemeToDocument(payload.theme, payload.shouldUseDarkColors);
          applyWindowMaterial(payload);
          saveBootTheme(payload);
        }
      } catch {
        if (live) {
          applyThemeToDocument("system");
        }
      }
    };
    void initTheme();

    i18n.init();
    return () => {
      live = false;
      unsubscribe();
      removeFocus();
      removeTheme?.();
      i18n.dispose();
    };
  }, []);
  return (
    <TranslationReady.Provider value={revision}>
      <NotificationViewport>
        <ReconciliationLayer>{children}</ReconciliationLayer>
      </NotificationViewport>
    </TranslationReady.Provider>
  );
};
