// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * One language per page load (oaf-ui#13): the main catalogues are not in the module that starts the app,
 * a page fetches only the language it shows, and switching fetches the new one before the words change.
 * `test-setup.ts` loads both languages for every other test, so each case here takes a fresh copy of the
 * module, as a page load would find it.
 */
import { afterEach, expect, test, vi } from "vitest";

async function freshModule() {
  vi.resetModules();
  return import("./index");
}

afterEach(() => {
  vi.doUnmock("./es.json");
  vi.resetModules();
});

test("the app-wide instance starts with no catalogue: the words are fetched, not bundled with the start", async () => {
  const { i18n } = await freshModule();
  expect(i18n.hasResourceBundle("en", "translation")).toBe(false);
  expect(i18n.hasResourceBundle("es", "translation")).toBe(false);
  expect(i18n.t("ds.retry")).toBe("ds.retry");
});

test("loading a language brings its words and leaves the other language unfetched", async () => {
  const { i18n, loadLanguage } = await freshModule();
  await i18n.changeLanguage("en");
  await loadLanguage("en");
  expect(i18n.t("ds.retry")).toBe("Try again");
  expect(i18n.hasResourceBundle("es", "translation")).toBe(false);
});

test("switching language fetches the new catalogue before the words change", async () => {
  const { i18n, loadLanguage } = await freshModule();
  await loadLanguage("en");
  await i18n.changeLanguage("en");
  await i18n.changeLanguage("es");
  expect(i18n.language).toBe("es");
  expect(i18n.t("ds.retry")).toBe("Intentar de nuevo");
});

test("a catalogue that fails to load keeps the page in its language, whole, says so to the caller, and is tried again next time", async () => {
  vi.doMock("./es.json", () => {
    throw new Error("offline");
  });
  const { i18n, loadLanguage } = await freshModule();
  await loadLanguage("en");
  await i18n.changeLanguage("en");
  await expect(i18n.changeLanguage("es")).rejects.toThrow();
  expect(i18n.language).toBe("en");
  expect(i18n.t("ds.retry")).toBe("Try again");

  vi.doUnmock("./es.json");
  await i18n.changeLanguage("es");
  expect(i18n.language).toBe("es");
  expect(i18n.t("ds.retry")).toBe("Intentar de nuevo");
});

test("two switches in a row: the last one asked for wins, whichever catalogue arrives first", async () => {
  const { i18n, loadLanguage } = await freshModule();
  await loadLanguage("en");
  await i18n.changeLanguage("en");
  const toSpanish = i18n.changeLanguage("es");
  const backToEnglish = i18n.changeLanguage("en");
  await Promise.all([toSpanish, backToEnglish]);
  expect(i18n.language).toBe("en");
});

test("the page starts in the language last shown on this device, before the browser's", async () => {
  const first = await freshModule();
  await first.i18n.changeLanguage("es");
  expect(localStorage.getItem(first.KEPT_KEY)).toBe("es");

  const next = await freshModule();
  expect(next.i18n.language).toBe("es");
});

test("with nothing kept, the page starts in the browser's language", async () => {
  localStorage.clear();
  const { i18n, pickLanguage } = await freshModule();
  expect(i18n.language).toBe(pickLanguage(navigator.language));
});
