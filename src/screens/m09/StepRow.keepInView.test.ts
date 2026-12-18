// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `keepInView` (the row "Show in timeline" went to stays in view while the page above it settles): it
 * scrolls back to the row when something around it changes size, and stops for good at the first sign the
 * person is moving the page, or after `SETTLE_MS`.
 */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { keepInView, SETTLE_MS } from "./StepRow";

let resized: (() => void) | null = null;
let rowTop = 0;
let row: HTMLElement;
let scrolls = 0;

beforeEach(() => {
  vi.useFakeTimers();
  resized = null;
  scrolls = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect() {
        resized = null;
      }
    },
  );
  const list = document.createElement("ul");
  row = document.createElement("li");
  list.append(row);
  document.body.append(list);
  // A row 20 px tall whose top the test moves; jsdom has no layout.
  rowTop = window.innerHeight / 2 - 10;
  row.getBoundingClientRect = () => ({ top: rowTop, bottom: rowTop + 20, left: 0, right: 0, width: 0, height: 20, x: 0, y: rowTop, toJSON: () => ({}) });
  row.scrollIntoView = () => {
    scrolls += 1;
    rowTop = window.innerHeight / 2 - 10;
  };
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Something above the row grows and pushes it below the screen. */
function pushOffScreen() {
  rowTop = window.innerHeight + 200;
  resized?.();
}

test("a size change that pushes the row off screen scrolls back to it", () => {
  keepInView(row);
  pushOffScreen();
  expect(scrolls).toBe(1);
  pushOffScreen();
  expect(scrolls).toBe(2);
});

for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) {
  test(`after a ${type} the page is the person's: a size change no longer scrolls`, () => {
    keepInView(row);
    window.dispatchEvent(new Event(type));
    pushOffScreen();
    expect(scrolls).toBe(0);
  });
}

test("a scroll that takes the row away from the middle (the scrollbar dragged) stops it", () => {
  keepInView(row);
  rowTop -= 300;
  window.dispatchEvent(new Event("scroll"));
  pushOffScreen();
  expect(scrolls).toBe(0);
});

test("a scroll that brings the row nearer (its own, smooth) does not stop it", () => {
  rowTop = window.innerHeight + 100;
  keepInView(row);
  rowTop = window.innerHeight - 50;
  window.dispatchEvent(new Event("scroll"));
  pushOffScreen();
  expect(scrolls).toBe(1);
});

test(`it lets go after ${SETTLE_MS} ms`, () => {
  keepInView(row);
  vi.advanceTimersByTime(SETTLE_MS);
  pushOffScreen();
  expect(scrolls).toBe(0);
});

test("what it returns undoes it", () => {
  const stop = keepInView(row);
  stop();
  pushOffScreen();
  expect(scrolls).toBe(0);
});
