// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A word asked for before its catalogue is in** (oaf-ui#13). A screen's words live in `en.json`/`es.json` or
 * in a catalogue under `i18n/lazy/` that the module using them adds when it is evaluated (`i18n/lazy.ts`). A
 * module that names a key from a lazy catalogue it never adds shows the bare key wherever nothing else happened
 * to add it first. `test-setup.ts` watches the app-wide instance and fails the test that asked for such a key,
 * naming it. A key that no catalogue defines is not this guard's business.
 */
import en from "../i18n/en.json";
import { i18n } from "../i18n";

const lazy = import.meta.glob<{ default: { en: Record<string, unknown> } }>("../i18n/lazy/*.json", { eager: true });

function keysOf(obj: Record<string, unknown>, prefix = "", out = new Set<string>()): Set<string> {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    // i18next asks for a plural by its base key ("x_one" and "x_other" are both asked as "x").
    if (v !== null && typeof v === "object") keysOf(v as Record<string, unknown>, key, out);
    else out.add(key).add(key.replace(/_(zero|one|two|few|many|other)$/, ""));
  }
  return out;
}

const defined = keysOf(en);
for (const { default: catalogue } of Object.values(lazy)) keysOf(catalogue.en, "", defined);

const unloaded = new Set<string>();

export function watchUnloadedWords(): void {
  // Read, not saved: `saveMissing` would store the key as its own word, and the catalogue added later could not
  // replace it. What is shown stays what the app shows: the default the call gave, or else the key.
  i18n.options.parseMissingKeyHandler = (key: string, defaultValue?: string) => {
    if (defined.has(key)) unloaded.add(key);
    return defaultValue ?? key;
  };
}

/** The keys asked for since the last call whose catalogue was not in, and forget them. */
export function takeUnloadedWords(): string[] {
  const keys = [...unloaded].sort();
  unloaded.clear();
  return keys;
}

export function failOnUnloadedWords(): void {
  const keys = takeUnloadedWords();
  if (keys.length) throw new Error(`Words asked for before their catalogue was added (the screen shows the key): ${keys.join(", ")}`);
}
