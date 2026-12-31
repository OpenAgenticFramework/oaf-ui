// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Where the focus goes when a dialog's action is done** (oaf-ui#155, review P2-1): back to the button that
 * opened it (COMPONENTS.md, Dialog: focus returns to the opener) while that button is still on the page and
 * can take it. An action may take its own opener away (Publish leaves nothing to publish), so the focus then
 * goes to the page's heading, which keyboard and screen-reader users start the page from, never to the body.
 */
import { useEffect, useRef, type RefObject } from "react";

export function returnFocus(opener: HTMLElement | null): void {
  if (opener?.isConnected && !opener.matches(":disabled")) {
    opener.focus();
    return;
  }
  if (focusPageHeading()) return;
  document.querySelector<HTMLElement>("#main")?.focus();
}

/**
 * Puts the focus on the page's heading (`#main h1`, else the first h1 anywhere) and says whether it landed on it,
 * which is the heading. The heading is focusable from code only: it is not a stop in the tab order. Shared by a
 * dialog's action that took its opener away and by the shell after a route change (oaf-ui#95), where a screen
 * reader announces the new page's title.
 *
 * - A heading the page keeps hidden (the previous page's, while the next one's code loads) cannot take the focus,
 *   so it does not count: the answer is `null` until a visible one is there.
 * - `skip`: headings that belong to the page being left. On a history traversal that page is still shown when the
 *   shell looks, and a focus given to it is lost when it goes.
 * - `preventScroll`: Back and Forward keep the scroll position the browser restores.
 */
export function focusPageHeading(options: { skip?: ReadonlySet<Element>; preventScroll?: boolean } = {}): HTMLElement | null {
  const inMain = document.querySelectorAll<HTMLElement>("#main h1");
  for (const heading of inMain.length > 0 ? inMain : document.querySelectorAll<HTMLElement>("h1")) {
    if (options.skip?.has(heading)) continue;
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: options.preventScroll });
    if (document.activeElement === heading) return heading;
  }
  return null;
}

/**
 * Whether the focus is at rest: on nothing (it fell to the body when what had it left the page) or on the page's
 * heading, where the shell and a dialog's fallback put it (it is focusable from code only). A control that asks for
 * the person's attention as it appears (a connection card) may take a focus that is at rest, and never one the
 * person has put somewhere.
 */
export function focusAtRest(): boolean {
  const at = document.activeElement;
  return at === null || at === document.body || (at instanceof HTMLElement && at.matches("#main h1[tabindex='-1']"));
}

/** Whether nothing has the focus: it fell to the body when what had it left the page. */
const lost = () => document.activeElement === null || document.activeElement === document.body;

/**
 * `returnFocus` on the next turn, only if the focus is lost then: a focus the person has moved meanwhile, even
 * to the body on purpose (a click on an empty part of the page), is left where it is.
 */
export function returnFocusIfLost(opener: () => HTMLElement | null): void {
  setTimeout(() => {
    if (lost()) returnFocus(opener());
  }, 0);
}

/**
 * Keeps the focus off the body after a dialog's action whose opener may leave the page a moment later:
 * `keep()` when the action is done. For the next `ms`, a render of the caller that finds the opener gone and
 * the focus lost sends it to the page's heading, once. While the opener is on the page the keeper never
 * moves the focus (a focus on the body then may be the person's own click on an empty part of the page), and
 * a focus anywhere but the opener, the body or the closing dialog was moved by the person, so it stops. Giving the
 * focus back to the opener itself is the dialog's (Radix's `onCloseAutoFocus`, once its focus trap has let go).
 */
export function useFocusKeeper(opener: RefObject<HTMLElement | null>, ms = 5_000): { keep(): void } {
  const until = useRef(0);
  useEffect(() => {
    if (Date.now() > until.current) return;
    const at = document.activeElement;
    const button = opener.current;
    if (button?.isConnected) {
      // Never moved while the opener is here; a focus the person took elsewhere ends the watch.
      if (!lost() && at !== button && !at?.closest('[role="dialog"]')) until.current = 0;
      return;
    }
    until.current = 0;
    if (lost()) returnFocus(null);
  });
  return { keep: () => void (until.current = Date.now() + ms) };
}
