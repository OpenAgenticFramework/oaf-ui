// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Translations (ADR 0007 point 5): i18next with the English and Spanish catalogues. `useT` is the only
 * way a component shows a string. Placeholders use single braces (`{request_id}`), as M16 section 5 does.
 */
import i18next, { type i18n as I18n } from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import en from "./en.json";
import es from "./es.json";

export type Language = "en" | "es";
export const LANGUAGES: readonly Language[] = ["en", "es"];

export function pickLanguage(locale: string | undefined): Language {
  return locale?.toLowerCase().startsWith("es") ? "es" : "en";
}

/** A new instance. Only the app-wide one registers itself as react-i18next's default. */
export function createI18n(language: Language = pickLanguage(globalThis.navigator?.language), opts: { isDefault?: boolean } = {}): I18n {
  const instance = i18next.createInstance();
  if (opts.isDefault) instance.use(initReactI18next);
  void instance.init({
    resources: { en: { translation: en }, es: { translation: es } },
    lng: language,
    fallbackLng: "en",
    supportedLngs: LANGUAGES as Language[],
    interpolation: { escapeValue: false, prefix: "{", suffix: "}" },
    returnNull: false,
    initAsync: false,
  });
  return instance;
}

/** The app-wide instance. Tests may create their own with `createI18n`. */
export const i18n = createI18n(undefined, { isDefault: true });
if (typeof document !== "undefined") {
  document.documentElement.lang = i18n.language;
  i18n.on("languageChanged", (lng) => {
    document.documentElement.lang = lng;
  });
}

export type Translate = (key: string, vars?: Record<string, unknown>) => string;

/** M16: `useT()` — the only way to show a string. */
export function useT(): Translate {
  const { t } = useTranslation();
  return t as unknown as Translate;
}

/** Outside React (and in tests): translate in a given language. */
export function translate(lang: Language, key: string, vars: Record<string, unknown> = {}): string {
  return i18n.getFixedT(lang)(key, vars);
}
