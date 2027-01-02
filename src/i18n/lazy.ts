// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Catalogues that load with their screen** (OpenAgenticFramework#601), not with the first page.
 *
 * `en.json` and `es.json` load before the first render, one language per page (oaf-ui#13), and
 * `check:bundle-size` counts them in the first load (oaf-ui#107). A screen that is itself loaded lazily
 * can bring its own words: a file under `lazy/`
 * holds `{en: {...}, es: {...}}`, and the module that uses it calls `addCatalogue` when it is
 * evaluated, so the words are there before its first render. The same rules hold as for the main
 * catalogues: both languages, the same keys and placeholders (`i18n.test.ts`), and no forbidden word
 * (`check:catalogue-words`); a key here never also appears in `en.json`.
 *
 * The screens' words for each part of the app are in `lazy/<part>Screen.json` (agents, workflows, runs and so on),
 * added by every module that names one of their keys; the rest of `en.json` is what the first-load modules name,
 * what the API sends as a key, and the shared sections. A unit test that asks for a word before its catalogue is
 * added fails, naming the key (`testing/unloadedWords.ts`).
 */
import { i18n, LANGUAGES, type Language } from "./index";

export type LazyCatalogue = Record<Language, Record<string, unknown>>;

export function addCatalogue(catalogue: LazyCatalogue): void {
  for (const lang of LANGUAGES) i18n.addResourceBundle(lang, "translation", catalogue[lang], true, false);
}
