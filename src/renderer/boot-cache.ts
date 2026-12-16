import * as z from "zod/mini";

import type { ThemeChangePayload } from "../project/bridge";

/**
 * The theme and translations the previous page used, so the next page can
 * paint its first frame correctly instead of waiting on the main process.
 * Each page still asks for fresh values right after. Neither holds Vault data.
 */
const THEME_KEY = "keyharbor.boot.theme";
const TRANSLATIONS_KEY = "keyharbor.boot.translations";

const BootTheme = z.object({
  macWindowMaterial: z.optional(
    z.nullable(z.enum(["glass", "vibrancy", "opaque"]))
  ),
  shouldUseDarkColors: z.boolean(),
  systemAccentColor: z.optional(z.nullable(z.string())),
  theme: z.enum(["light", "dark", "system"]),
});

interface TranslationTree {
  [key: string]: string | TranslationTree;
}

const TranslationTreeSchema: z.ZodMiniType<TranslationTree> = z.record(
  z.string(),
  z.union([z.string(), z.lazy(() => TranslationTreeSchema)])
);

const BootTranslations = z.object({
  locale: z.string(),
  translations: TranslationTreeSchema,
});

const readStored = <T>(key: string, schema: z.ZodMiniType<T>): T | null => {
  try {
    const parsed = schema.safeParse(
      JSON.parse(window.sessionStorage.getItem(key) ?? "null")
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

const store = (
  key: string,
  value: ThemeChangePayload | z.infer<typeof BootTranslations>
) => {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Without storage the next page simply waits for the main process.
  }
};

export const readBootTheme = (): ThemeChangePayload | null =>
  readStored(THEME_KEY, BootTheme);

export const saveBootTheme = (payload: ThemeChangePayload) =>
  store(THEME_KEY, payload);

export const readBootTranslations = () =>
  readStored(TRANSLATIONS_KEY, BootTranslations);

/** Saves translations only once they parse, so a bad payload is never reused. */
export const saveBootTranslations = (
  data: Awaited<ReturnType<typeof window.keyharbor.i18n.getTranslations>>
) => {
  const parsed = BootTranslations.safeParse(data);
  if (parsed.success) {
    store(TRANSLATIONS_KEY, parsed.data);
  }
};
