// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import "@testing-library/jest-dom/vitest";
import { configure, getConfig } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { afterTest } from "./testing/afterTest";
import { settleLazyLoads, trackLoad } from "./testing/lazyLoads";
import { failOnUnloadedWords, watchUnloadedWords } from "./testing/unloadedWords";
import { LANGUAGES, loadLanguage } from "./i18n";

// jsdom has no matchMedia; the theme and reduced-motion hooks read it. Tests override per case.
// Width queries answer for jsdom's own viewport (1024 px wide: the shell docks its drawer, no phone
// sheet); every other query is false.
function widthMatches(query: string): boolean {
  // A desktop by default (a fine pointer with hover): plain Enter sends in a chat box. A test of a phone or
  // tablet stubs this query as false.
  if (query === "(hover: hover) and (pointer: fine)") return true;
  const min = /^\(min-width:\s*(\d+)px\)$/.exec(query);
  if (min) return window.innerWidth >= Number(min[1]);
  const max = /^\(max-width:\s*(\d+)px\)$/.exec(query);
  return max !== null && window.innerWidth <= Number(max[1]);
}
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: widthMatches(query),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

// jsdom lacks the pointer-capture and scrolling calls Radix makes when a select opens.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

// jsdom has no ResizeObserver; the canvas (React Flow) measures its pane and nodes with one. Nothing
// is ever resized under jsdom, so an observer that never reports is what jsdom would report anyway.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Every lazy screen's load is recorded, so the render helpers can wait for the modules a render asked for
// (see `testing/lazyLoads.ts`). The real `lazyRoute` still does the loading, and its reload-once recovery.
vi.mock("./lazyRoute", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lazyRoute")>();
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    lazyRoute: (load: () => Promise<{ default: any }>) => actual.lazyRoute(() => trackLoad(load())),
  };
});

// A `waitFor`, a `findBy` or a user action starts its clock when it starts, and the second it gives is
// meant for the screen's own reads, not for modules a loaded runner has yet to transform. So each waits
// first for the lazy screens already asked for, and after for the ones it asked for, as a person's
// next look at the page would find them loaded. Nothing is added to a wait's budget.
const { asyncWrapper } = getConfig();
configure({
  asyncWrapper: async (callback) => {
    await settleLazyLoads();
    try {
      return await asyncWrapper(callback);
    } finally {
      await settleLazyLoads();
    }
  },
});

// Both languages' catalogues, before any test file is imported: tests render in either, switch between them and
// create their own instances (`createI18n`), all without waiting for a fetch as the app does (oaf-ui#13).
await Promise.all(LANGUAGES.map(loadLanguage));

// A word a screen shows before its catalogue is in fails the test that showed it, naming the key (oaf-ui#13).
watchUnloadedWords();

afterEach(afterTest);
afterEach(failOnUnloadedWords);
