// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import "@testing-library/jest-dom/vitest";
import { cleanup, configure, getConfig } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { resetConfigCache } from "./api/config";
import { takeShapeFailures } from "./api/fake.steps";
import { resetNetworkStatus } from "./api/networkStatus";
import { settleLazyLoads, trackLoad } from "./testing/lazyLoads";

// jsdom has no matchMedia; the theme and reduced-motion hooks read it. Tests override per case.
// Width queries answer for jsdom's own viewport (1024 px wide: the shell docks its drawer, no phone
// sheet); every other query is false.
function widthMatches(query: string): boolean {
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

afterEach(() => {
  // A row or event the fake refused fails the test with the guard's message, even when the screen only showed an
  // error and the test passed through it (review #284 P2-B).
  const refused = takeShapeFailures();
  if (refused.length) throw new Error(`The fake refused a shape the API never sends:\n${refused.join("\n")}`);
  cleanup();
  resetConfigCache();
  // A test that cut the fake's network (or reported a failed read) must not leave the next one offline.
  resetNetworkStatus();
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.className = "";
  // The run page's selection lives in the address (`?step=`, `?io=`): one test's choice is not the next one's.
  const url = new URL(window.location.href);
  if (url.searchParams.has("step") || url.searchParams.has("io")) {
    url.searchParams.delete("step");
    url.searchParams.delete("io");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }
});
