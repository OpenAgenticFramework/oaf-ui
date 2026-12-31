// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What was on screen when the address last changed**, for the focus the shell gives the new page's heading
 * (oaf-ui#95). Every route change, the router's own and the browser's Back and Forward, is announced by a `popstate`.
 * The record is taken in a listener registered when this module loads, before any component's: on a native event the
 * browser runs React's re-render between two listeners, so a listener a component registers later would see the
 * page already drawn.
 */
export interface RouteChange {
  /** The page headings shown as the address changed: the page being left. */
  headings: ReadonlySet<Element>;
  /** What had the focus as the address changed: it may be gone from the page by the time the shell looks. */
  focused: Element | null;
  /** The browser made the change (Back, Forward), not the app's own `navigate` or `redirect`, which dispatch their own event. */
  trusted: boolean;
}

let last: RouteChange = { headings: new Set(), focused: null, trusted: false };

if (typeof window !== "undefined") {
  window.addEventListener("popstate", (e) => void (last = { headings: new Set(document.querySelectorAll("#main h1")), focused: document.activeElement, trusted: e.isTrusted }), true);
}

export const lastRouteChange = (): RouteChange => last;
