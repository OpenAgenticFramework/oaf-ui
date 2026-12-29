// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `focusComposerWhenReady`: Run or Try puts focus on the message box once it takes typing, but never takes focus from
 * where the person has gone meanwhile (rev-351 P3-4; HIG focus-and-selection.md: focus moves only by their doing).
 */
import { afterEach, expect, test } from "vitest";
import { focusComposerWhenReady } from "./ChatPanel";

afterEach(() => document.body.replaceChildren());

/** A conversation whose box is still disabled (its threads are being read), and another field on the page. */
function page() {
  document.body.innerHTML = `<input aria-label="Search" /><div id="root"><div data-testid="chat-published"><form data-testid="composer"><textarea disabled></textarea></form></div></div>`;
  return { root: document.getElementById("root")!, box: document.querySelector("textarea")!, other: document.querySelector("input")! };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test("the box takes focus as soon as it takes typing", async () => {
  const { root, box } = page();
  focusComposerWhenReady(root, "chat-published");
  box.disabled = false;
  await flush();
  expect(box).toHaveFocus();
});

test("a key pressed while it waits wins: the box does not take focus later", async () => {
  const { root, box, other } = page();
  focusComposerWhenReady(root, "chat-published");
  other.focus();
  other.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
  box.disabled = false;
  await flush();
  expect(other).toHaveFocus();
});

test("a press elsewhere while it waits wins too", async () => {
  const { root, box, other } = page();
  focusComposerWhenReady(root, "chat-published");
  other.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  other.focus();
  box.disabled = false;
  await flush();
  expect(other).toHaveFocus();
});
