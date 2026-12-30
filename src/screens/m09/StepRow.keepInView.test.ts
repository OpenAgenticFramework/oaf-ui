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
  scrollPageTo(0);
  pageHeight(0);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Where the page is scrolled to, as a scroll event finds it. */
function scrollPageTo(y: number) {
  Object.defineProperty(window, "scrollY", { configurable: true, value: y });
}

/** How tall the page is: the browser keeps the scroll inside it. */
function pageHeight(h: number) {
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: h });
}

/** The row's list is a pane of its own that scrolls, this far down the screen. */
function paneOf(top: number, bottom: number) {
  const pane = row.parentElement!;
  pane.style.overflowY = "auto";
  pane.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) });
}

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

test("a pane that shrinks and cuts the row off scrolls back to it, though the row is still inside the window", () => {
  paneOf(0, window.innerHeight);
  keepInView(row);
  paneOf(0, rowTop + 10);
  resized?.();
  expect(scrolls).toBe(1);
});

test("the row's own scroll, told late, does not stop it when the page has not moved since", () => {
  keepInView(row);
  // The panel above grew before the browser told of the scroll: the row moved, the page did not.
  rowTop += 49;
  window.dispatchEvent(new Event("scroll"));
  pushOffScreen();
  expect(scrolls).toBe(1);
});

test("a scroll that takes the row away from the middle (the scrollbar dragged) stops it", () => {
  keepInView(row);
  scrollPageTo(300);
  rowTop -= 300;
  window.dispatchEvent(new Event("scroll"));
  pushOffScreen();
  expect(scrolls).toBe(0);
});

test("a scroll that brings the row nearer (its own, smooth) does not stop it", () => {
  rowTop = window.innerHeight + 100;
  keepInView(row);
  scrollPageTo(150);
  rowTop = window.innerHeight - 50;
  window.dispatchEvent(new Event("scroll"));
  pushOffScreen();
  expect(scrolls).toBe(1);
});

test("a page that gets shorter and cuts the scroll back to its end does not stop it (oaf-ui#342)", () => {
  // The first scroll went to the row with the page still its full height (the run's workbench not yet sized).
  pageHeight(2300);
  scrollPageTo(1500);
  keepInView(row);
  // The workbench takes its height: the page is now 130 px taller than the window, and the browser cuts the
  // scroll back to that end, which carries the row far below the middle.
  pageHeight(window.innerHeight + 130);
  scrollPageTo(130);
  rowTop += 1370;
  window.dispatchEvent(new Event("scroll"));
  pushOffScreen();
  expect(scrolls).toBe(1);
});

test("a scroll back up that stops short of the page's end is still the person's", () => {
  pageHeight(window.innerHeight + 2000);
  scrollPageTo(1500);
  keepInView(row);
  scrollPageTo(1200);
  rowTop += 300;
  window.dispatchEvent(new Event("scroll"));
  pushOffScreen();
  expect(scrolls).toBe(0);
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
