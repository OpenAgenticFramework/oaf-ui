// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { KeyboardEvent } from "react";

/**
 * The key rule of a chat box, shared by the agent chat and the assistant's chat (oaf-ui#381): Enter sends,
 * Shift+Enter adds a line (as Messages and most chat boxes do). Ctrl/Cmd+Enter still sends, so the habit of the
 * earlier rule keeps working. Alt+Enter is left to the browser.
 *
 * Two presses never send: one that confirms an IME composition (the Enter that picks a candidate belongs to
 * the input method; Safari reports it as keyCode 229 after the composition ended), and one held down (a
 * repeat). An Enter that cannot send (empty box, a message on its way) does nothing at all, not even a line,
 * because the Send button says why (a disabled reason) and a stray blank line would only be in the way.
 *
 * `canSend` is the caller's own condition (not empty, not disabled, not busy).
 */
export function sendOnEnter(e: KeyboardEvent<HTMLElement>, canSend: boolean, send: () => void): void {
  if (e.key !== "Enter" || e.shiftKey || e.altKey) return;
  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  if (e.repeat || !canSend) return;
  send();
}
