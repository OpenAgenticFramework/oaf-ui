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
  const heading = document.querySelector<HTMLElement>("#main h1") ?? document.querySelector<HTMLElement>("h1");
  if (heading) {
    // Focusable from code only: the heading is not a stop in the tab order.
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus();
    return;
  }
  document.querySelector<HTMLElement>("#main")?.focus();
}

/**
 * Keeps the focus off the body for a while after a dialog's action: `keep()` when the action is done, and
 * any render of the caller in the next `ms` that finds the focus on the body (its opener was taken away
 * meanwhile) sends it on with `returnFocus`. The dialog itself gives the focus back once it is gone (Radix's
 * `onCloseAutoFocus`, after its focus trap has let go): a timer of the caller's would run before React has
 * taken the dialog away, and the trap would pull the focus back into it.
 */
export function useFocusKeeper(opener: RefObject<HTMLElement | null>, ms = 5_000): { keep(): void } {
  const until = useRef(0);
  useEffect(() => {
    if (Date.now() > until.current) return;
    const at = document.activeElement;
    if (at === null || at === document.body) returnFocus(opener.current);
  });
  return { keep: () => void (until.current = Date.now() + ms) };
}
