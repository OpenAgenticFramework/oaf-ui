// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { KeyboardEvent } from "react";
import { useMediaQuery } from "./layoutShared";

/**
 * Where a chat box has a physical keyboard to speak of: a fine pointer and hover (a laptop or desktop). On a
 * phone or tablet the on-screen Return key has no Shift chord, so there Return keeps adding a line and Send is
 * the button (oaf-ui#381).
 */
export const ENTER_SENDS_QUERY = "(hover: hover) and (pointer: fine)";

/** Whether plain Enter sends in a chat box on this device (see `ENTER_SENDS_QUERY`). */
export function useEnterSends(): boolean {
  return useMediaQuery(ENTER_SENDS_QUERY);
}

/** The keys that send, for `aria-keyshortcuts`: only what applies on this device. */
export function sendShortcuts(enterSends: boolean): string {
  return enterSends ? "Enter Meta+Enter Control+Enter" : "Meta+Enter Control+Enter";
}

/**
 * The key rule of a chat box, shared by the agent chat and the assistant's chat (oaf-ui#381). With a fine
 * pointer and hover (`enterSends`), Enter sends and Shift+Enter adds a line, as Messages and most chat boxes
 * do. Without them (a phone, a tablet), Return adds a line and the button sends. Ctrl/Cmd+Enter sends
 * everywhere. Alt+Enter is left to the browser.
 *
 * Two presses never send: one that confirms an IME composition (the Enter that picks a candidate belongs to
 * the input method; Safari reports it as keyCode 229 after the composition ended), and one held down (a
 * repeat). An Enter that cannot send (empty box, a message on its way) does nothing at all, not even a line,
 * because the Send button says why (a disabled reason) and a stray blank line would only be in the way.
 *
 * `canSend` is the caller's own condition (not empty, not disabled, not busy).
 */
export function sendOnEnter(e: KeyboardEvent<HTMLElement>, canSend: boolean, send: () => void, enterSends: boolean): void {
  if (e.key !== "Enter" || e.shiftKey || e.altKey) return;
  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
  if (!enterSends && !(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  if (e.repeat || !canSend) return;
  send();
}
