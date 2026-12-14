// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { resetConfigCache } from "./api/config";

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

afterEach(() => {
  cleanup();
  resetConfigCache();
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.className = "";
});
