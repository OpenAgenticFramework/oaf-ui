// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Translations (ADR 0007 point 5): i18next with the English and Spanish catalogues. `useT` is the only
 * way a component shows a string. Placeholders use single braces (`{request_id}`), as M16 section 5 does.
 *
 * **One language per page load (oaf-ui#13).** `en.json` and `es.json` are not in the first load: each is
 * its own chunk, and `loadLanguage` fetches the one a page needs. `main.tsx` waits for it before the
 * first render, so no screen ever paints a key; the app-wide instance's `changeLanguage` fetches the
 * new language before it switches, so the words change in one step. Both languages still keep the same
 * keys (`i18n.test.ts`), which is why the English fallback is never needed and may be absent.
 *
 * The page starts in the language last shown on this device (`KEPT_KEY`), and in the browser's only when
 * there is none: a person whose saved language is not the browser's gets their own from the first paint,
 * and the page fetches that one catalogue alone.
 */
import i18next, { type Callback, type i18n as I18n, type TFunction } from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";

export type Language = "en" | "es";
export const LANGUAGES: readonly Language[] = ["en", "es"];

type Catalogue = Record<string, unknown>;

const CATALOGUES: Record<Language, () => Promise<{ default: Catalogue }>> = {
  en: () => import("./en.json"),
  es: () => import("./es.json"),
};
const loading = new Map<Language, Promise<void>>();

function isLanguage(value: unknown): value is Language {
  return (LANGUAGES as readonly unknown[]).includes(value);
}

/** Fetch a language's main catalogue once and add it to the app-wide instance. A failed fetch is tried again next time. */
export function loadLanguage(language: Language): Promise<void> {
  let done = loading.get(language);
  if (!done) {
    done = CATALOGUES[language]().then(({ default: catalogue }) => {
      i18n.addResourceBundle(language, "translation", catalogue, true, false);
    });
    done.catch(() => loading.delete(language));
    loading.set(language, done);
  }
  return done;
}

export function pickLanguage(locale: string | undefined): Language {
  return locale?.toLowerCase().startsWith("es") ? "es" : "en";
}

/** Where the language last shown on this device is kept, for the next page load to start in. */
export const KEPT_KEY = "oaf.language";

function keptLanguage(): Language | null {
  try {
    const kept = globalThis.localStorage?.getItem(KEPT_KEY);
    return isLanguage(kept) ? kept : null;
  } catch {
    return null;
  }
}

function keepLanguage(language: string): void {
  try {
    if (isLanguage(language)) globalThis.localStorage?.setItem(KEPT_KEY, language);
  } catch {
    // Storage refused (private mode): the next load starts in the browser's language.
  }
}

let appWide: I18n | undefined;

/**
 * A new instance. Only the app-wide one registers itself as react-i18next's default. Any other reads the
 * app-wide one's words, as they stand and as they grow: the catalogues loaded and the screens' own.
 */
export function createI18n(language: Language = pickLanguage(globalThis.navigator?.language), opts: { isDefault?: boolean } = {}): I18n {
  const instance = i18next.createInstance();
  if (opts.isDefault) instance.use(initReactI18next);
  void instance.init({
    resources: appWide?.store.data ?? {},
    lng: language,
    fallbackLng: "en",
    supportedLngs: LANGUAGES as Language[],
    interpolation: { escapeValue: false, prefix: "{", suffix: "}" },
    returnNull: false,
    initAsync: false,
  });
  return instance;
}

/**
 * The app-wide instance. Tests may create their own with `createI18n`, once the languages they use are
 * loaded (`test-setup.ts` loads both).
 */
export const i18n = (appWide = createI18n(keptLanguage() ?? undefined, { isDefault: true }));

// Switching language fetches the new catalogue first, whoever asks for the switch. If the fetch fails the
// page keeps the language it has, whole, rather than showing keys, and the returned promise rejects so the
// caller can say so. When a second switch is asked for while the first one's words load, the last one asked
// for wins, whichever catalogue arrives first.
const switchTo = i18n.changeLanguage.bind(i18n);
let latestSwitch = 0;
i18n.changeLanguage = async (language?: string, callback?: Callback): Promise<TFunction> => {
  const call = ++latestSwitch;
  if (isLanguage(language)) {
    try {
      await loadLanguage(language);
    } catch (error) {
      callback?.(error, i18n.t);
      throw error;
    }
    if (call !== latestSwitch) return i18n.t;
  }
  return switchTo(language, callback);
};
i18n.on("languageChanged", keepLanguage);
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
