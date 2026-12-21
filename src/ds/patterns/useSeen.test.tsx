// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SEEN_AFTER_MS, parseCssTime, useSeen } from "./useSeen";

/** A controllable IntersectionObserver: `fire(true)` says the element came into view. */
let observers: { cb: IntersectionObserverCallback; el?: Element; disconnected: boolean }[] = [];
class FakeObserver {
  private entry: (typeof observers)[number];
  constructor(cb: IntersectionObserverCallback) {
    this.entry = { cb, disconnected: false };
    observers.push(this.entry);
  }
  observe(el: Element) {
    this.entry.el = el;
  }
  disconnect() {
    this.entry.disconnected = true;
  }
  unobserve() {}
  takeRecords() {
    return [];
  }
}
function fire(isIntersecting: boolean) {
  act(() => {
    for (const o of observers) if (!o.disconnected && o.el) o.cb([{ isIntersecting, target: o.el } as IntersectionObserverEntry], {} as IntersectionObserver);
  });
}
let visibility: DocumentVisibilityState = "visible";
function setVisibility(v: DocumentVisibilityState) {
  visibility = v;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  observers = [];
  visibility = "visible";
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function Probe({ enabled, afterMs }: { enabled?: boolean; afterMs?: number }) {
  const { ref, seen } = useSeen<HTMLSpanElement>({ enabled, afterMs });
  return (
    <span ref={ref} data-testid="probe" tabIndex={0}>
      {seen ? "seen" : "unseen"}
    </span>
  );
}

test("test_parse_css_time_reads_ms_and_s", () => {
  expect(parseCssTime("4800ms")).toBe(4800);
  expect(parseCssTime(" 4.8s ")).toBe(4800);
  expect(parseCssTime("")).toBeUndefined();
  expect(parseCssTime("fast")).toBeUndefined();
});

test("test_seen_after_the_wait_in_view_with_the_tab_visible", () => {
  render(<Probe />);
  const probe = screen.getByTestId("probe");
  fire(true);
  act(() => vi.advanceTimersByTime(SEEN_AFTER_MS - 1));
  expect(probe).not.toHaveAttribute("data-seen");
  act(() => vi.advanceTimersByTime(1));
  expect(probe).toHaveAttribute("data-seen");
  expect(probe).toHaveTextContent("seen");
});

test("test_not_seen_while_out_of_view_and_leaving_view_restarts_the_wait", () => {
  render(<Probe />);
  const probe = screen.getByTestId("probe");
  act(() => vi.advanceTimersByTime(SEEN_AFTER_MS * 3));
  expect(probe).not.toHaveAttribute("data-seen");
  fire(true);
  act(() => vi.advanceTimersByTime(SEEN_AFTER_MS - 100));
  fire(false);
  fire(true);
  act(() => vi.advanceTimersByTime(SEEN_AFTER_MS - 100));
  expect(probe).not.toHaveAttribute("data-seen");
  act(() => vi.advanceTimersByTime(100));
  expect(probe).toHaveAttribute("data-seen");
});

test("test_a_hidden_tab_pauses_the_wait", () => {
  render(<Probe />);
  const probe = screen.getByTestId("probe");
  fire(true);
  act(() => vi.advanceTimersByTime(1000));
  setVisibility("hidden");
  act(() => vi.advanceTimersByTime(SEEN_AFTER_MS * 2));
  expect(probe).not.toHaveAttribute("data-seen");
  setVisibility("visible");
  act(() => vi.advanceTimersByTime(SEEN_AFTER_MS));
  expect(probe).toHaveAttribute("data-seen");
});

test("test_pointer_or_focus_marks_it_seen_at_once", () => {
  const { unmount } = render(<Probe />);
  fireEvent.pointerEnter(screen.getByTestId("probe"));
  expect(screen.getByTestId("probe")).toHaveAttribute("data-seen");
  unmount();
  render(<Probe />);
  fireEvent.focusIn(screen.getByTestId("probe"));
  expect(screen.getByTestId("probe")).toHaveAttribute("data-seen");
});

test("test_seen_stops_watching", () => {
  render(<Probe />);
  fireEvent.pointerEnter(screen.getByTestId("probe"));
  expect(observers.every((o) => o.disconnected)).toBe(true);
});

test("test_disabled_never_marks_seen", () => {
  render(<Probe enabled={false} />);
  fire(true);
  fireEvent.pointerEnter(screen.getByTestId("probe"));
  act(() => vi.advanceTimersByTime(SEEN_AFTER_MS * 2));
  expect(screen.getByTestId("probe")).not.toHaveAttribute("data-seen");
});

test("test_after_ms_overrides_the_token", () => {
  render(<Probe afterMs={100} />);
  fire(true);
  act(() => vi.advanceTimersByTime(100));
  expect(screen.getByTestId("probe")).toHaveAttribute("data-seen");
});

test("test_without_intersection_observer_it_counts_as_in_view", () => {
  vi.unstubAllGlobals();
  const had = "IntersectionObserver" in globalThis;
  const saved = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  try {
    render(<Probe />);
    act(() => vi.advanceTimersByTime(SEEN_AFTER_MS));
    expect(screen.getByTestId("probe")).toHaveAttribute("data-seen");
  } finally {
    if (had) (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = saved;
  }
});
