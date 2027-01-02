// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import en from "./en.json";
import es from "./es.json";
import { pickLanguage, translate } from "./index";
import { addCatalogue } from "./lazy";
import assistantScreen from "./lazy/assistantScreen.json";
import runsScreen from "./lazy/runsScreen.json";
import type { components } from "../api/schema";

function flatten(obj: Record<string, unknown>, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === "object") Object.assign(out, flatten(v as Record<string, unknown>, key));
    else out[key] = String(v);
  }
  return out;
}

test("test_en_and_es_catalogues_have_same_keys", () => {
  const enKeys = Object.keys(flatten(en)).sort();
  expect(enKeys.length).toBeGreaterThan(50);
  expect(Object.keys(flatten(es)).sort()).toEqual(enKeys);
  // Placeholders match too: a translation that drops {request_id} would hide the reference.
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
  const esFlat = flatten(es);
  for (const [k, v] of Object.entries(flatten(en))) expect(holes(esFlat[k]), k).toEqual(holes(v));
});

// Catalogues that load with their screen (`lazy.ts`): the same rules, and no key twice.
const lazy = import.meta.glob<{ default: Record<"en" | "es", Record<string, unknown>> }>("./lazy/*.json", { eager: true });

test("lazy catalogues have the same keys and placeholders in both languages, and none of en.json's", () => {
  expect(Object.keys(lazy).length).toBeGreaterThan(0);
  const main = new Set(Object.keys(flatten(en)));
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
  for (const [file, { default: catalogue }] of Object.entries(lazy)) {
    const enFlat = flatten(catalogue.en);
    const esFlat = flatten(catalogue.es);
    expect(Object.keys(esFlat).sort(), file).toEqual(Object.keys(enFlat).sort());
    for (const [k, v] of Object.entries(enFlat)) {
      expect(holes(esFlat[k]), `${file} ${k}`).toEqual(holes(v));
      expect(main.has(k), `${file} ${k} is also in en.json`).toBe(false);
    }
  }
});

// Every pending action kind the contract names has a badge in both languages (a kind without one shows its raw key).
const PENDING_KINDS = {
  tool_approval: true,
  workflow_approval: true,
  form: true,
  assistant_change: true,
  unknown_outcome: true,
  host_access: true,
} satisfies Record<components["schemas"]["PendingAction"]["kind"], true>;

test("every pending action kind in the contract has a label in en and es", () => {
  // The kinds are read on the pending action screens, which load these words with them.
  for (const kind of Object.keys(PENDING_KINDS)) {
    expect(flatten(runsScreen.en)[`runs.pending.kind.${kind}`], `en ${kind}`).toBeTruthy();
    expect(flatten(runsScreen.es)[`runs.pending.kind.${kind}`], `es ${kind}`).toBeTruthy();
  }
});

test("picks Spanish for es-* locales and English otherwise", () => {
  expect(pickLanguage("es-CL")).toBe("es");
  expect(pickLanguage("en-US")).toBe("en");
  expect(pickLanguage("fr-FR")).toBe("en");
});

test("the M16 client error codes carry the contract's exact text", () => {
  // DS-9 replaced the contract's "Something went wrong" for the unknown error (writing.md › Best practices).
  expect(translate("en", "ui.unknown_error_key", { request_id: "req_1" })).toBe("This could not be completed. ID: req_1");
  expect(translate("es", "ui.unknown_error_key", { request_id: "req_1" })).toBe("No se pudo completar. ID: req_1");
  expect(translate("en", "ui.session_expired")).toBe("Your session has ended. Sign in again to continue.");
  expect(translate("es", "ui.stream_interrupted")).toBe("Las actualizaciones en vivo se interrumpieron. Reconectando…");
});

test("an id is called an ID, and the assistant's own actions are counted as actions, not steps (oaf-ui#382)", () => {
  // "Reference" reads as an explanation and gives only an id; "3 steps" beside a reply reads as three workflow steps.
  const flat = { en: flatten(en as Record<string, unknown>), es: flatten(es as Record<string, unknown>) };
  expect(flat.en["ds.error.show_reference"]).toBe("Show ID");
  expect(flat.es["ds.error.show_reference"]).toBe("Mostrar ID");
  expect(flat.en["ds.error.reference"]).toBe("ID: {request_id}");
  expect(flat.es["ds.error.reference"]).toBe("ID: {request_id}");
  for (const key of ["ui.unknown_error_next", "ui.unknown_error_next_restart", "ui.unknown_error_next_setup"]) {
    expect(flat.en[key]).not.toMatch(/reference/i);
    expect(flat.es[key]).not.toMatch(/referencia/i);
  }
  // The chat's words load with the assistant.
  addCatalogue(assistantScreen);
  expect(translate("en", "assistant.chat.steps", { count: 1 })).toBe("1 action");
  expect(translate("en", "assistant.chat.steps", { count: 3 })).toBe("3 actions");
  expect(translate("es", "assistant.chat.steps", { count: 1 })).toBe("1 acción");
  expect(translate("es", "assistant.chat.steps", { count: 3 })).toBe("3 acciones");
  expect(translate("en", "assistant.chat.steps_show_label", { count: 3 })).toBe("Show in the log the 3 actions behind this reply");
  expect(translate("es", "assistant.chat.steps_show_label", { count: 3 })).toBe("Ver en el registro las 3 acciones de esta respuesta");
  const canvas = Object.values(lazy).map((m) => m.default).find((c) => "builder_canvas" in c.en);
  const words = (lang: "en" | "es", key: string) => flatten(canvas![lang] as Record<string, unknown>)[key];
  expect(words("en", "builder_canvas.steps_other")).toBe("{count} actions");
  expect(words("es", "builder_canvas.steps_other")).toBe("{count} acciones");
  expect(words("en", "builder_canvas.steps_one")).toBe("{count} action");
  expect(words("es", "builder_canvas.steps_one")).toBe("{count} acción");
});

test("interpolates parameters", () => {
  expect(translate("en", "health.unreachable", { url: "http://x" })).toBe("Can't reach the server at http://x");
  expect(translate("es", "health.unreachable", { url: "http://x" })).toContain("http://x");
});

test("provider.unreachable names the egress allowlist, not only the address", () => {
  // The address the operator typed is usually the one thing that is right: what is missing is an
  // egress allowlist entry (rulings RA2 — the runner refuses an IPv6 destination unless an entry
  // names it, and a private address needs one too). A message that says only "check its address"
  // sends them to re-read a correct host name, and every retype fails identically. Both surfaces
  // that render this key — setup step 4 and the connections provider form — depend on it, so the
  // assertion is on the text and not on "the string changed": a rewording that still only points
  // at the address would tick that.
  const english = translate("en", "errors.provider.unreachable");
  expect(english).toContain("allowlist");
  expect(english).toContain("key_test");
  const spanish = translate("es", "errors.provider.unreachable");
  // Resolved, not the key name echoed back by a missing translation.
  expect(spanish).not.toBe("errors.provider.unreachable");
  expect(spanish).toContain("lista permitida de salida");
  expect(spanish).toContain("key_test");
  // Neither locale may claim IPv6 is the only cause: a private address needs an entry as well.
  for (const text of [english, spanish]) expect(text).toMatch(/private|privada/i);
});
