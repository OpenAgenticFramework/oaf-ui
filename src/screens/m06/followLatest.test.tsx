// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The conversation follows its latest answer while the person is at its end** (oaf-ui#145, N4): the
 * panel's view scrolls to the end when the conversation grows, unless the person scrolled up; sending
 * brings them back to the end. jsdom lays nothing out, so the view's sizes and the growth are stubbed.
 */
import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useFollowLatest } from "./followLatest";

let grow: (() => void) | null = null;
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        grow = callback;
      }
      observe() {}
      disconnect() {
        grow = null;
      }
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  grow = null;
});

/** A conversation in the panel's view; its Send button calls `follow`, as the composer's send does. */
function Conversation() {
  const box = useRef<HTMLDivElement>(null);
  const { follow } = useFollowLatest(box);
  return (
    <div className="oaf-panel-view" data-testid="view">
      <div ref={box} />
      <button type="button" onClick={follow}>
        Send
      </button>
    </div>
  );
}

/** A view `client` px tall over `content` px, scrolled to `top`. */
function size(view: HTMLElement, content: number, client = 400, top = view.scrollTop) {
  Object.defineProperty(view, "scrollHeight", { configurable: true, value: content });
  Object.defineProperty(view, "clientHeight", { configurable: true, value: client });
  view.scrollTop = top;
}

function setup() {
  const { getByTestId, getByRole } = render(<Conversation />);
  return { view: getByTestId("view"), send: () => getByRole("button", { name: "Send" }).click() };
}

test("a conversation that grows while the person is at its end keeps its end in view", () => {
  const { view } = setup();
  // Nothing to scroll yet: at the end. Then the answer comes in and the conversation grows.
  size(view, 1000);
  act(() => grow?.());
  expect(view.scrollTop).toBe(1000);
  // Still at the end (within a fraction of a line: 590 of 600), it grows again: followed again.
  size(view, 1000, 400, 590);
  view.dispatchEvent(new Event("scroll"));
  size(view, 1600);
  act(() => grow?.());
  expect(view.scrollTop).toBe(1600);
});

test("a person who scrolled up to read stays where they are when the conversation grows, until they send", () => {
  const { view, send } = setup();
  // At the end, then the person scrolls up to the first answer.
  size(view, 1000, 400, 600);
  view.dispatchEvent(new Event("scroll"));
  size(view, 1000, 400, 100);
  view.dispatchEvent(new Event("scroll"));
  size(view, 1600);
  act(() => grow?.());
  expect(view.scrollTop).toBe(100);
  // Sending is a choice to see the reply: to the end, and followed from there.
  act(() => send());
  expect(view.scrollTop).toBe(1600);
  size(view, 2200);
  act(() => grow?.());
  expect(view.scrollTop).toBe(2200);
});

test("its own scroll, heard after the conversation grew again, does not stop the following", () => {
  const { view } = setup();
  size(view, 1000);
  act(() => grow?.());
  expect(view.scrollTop).toBe(1000);
  // jsdom does not clamp: as a browser would, the view sits at its last line, 600 of 1000.
  size(view, 1000, 400, 600);
  view.dispatchEvent(new Event("scroll"));
  // The answer grows before the scroll event of the hook's next move is heard: not at the end, but not moved up.
  size(view, 1300, 400, 600);
  view.dispatchEvent(new Event("scroll"));
  size(view, 1500);
  act(() => grow?.());
  expect(view.scrollTop).toBe(1500);
});
