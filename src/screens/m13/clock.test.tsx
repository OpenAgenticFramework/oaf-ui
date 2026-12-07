// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { untilNextUtcDay, useUtcClock, utcDay } from "./clock";

afterEach(() => {
  vi.useRealTimers();
});

test("the next UTC midnight is counted from the instant given", () => {
  expect(untilNextUtcDay(new Date("2026-11-30T23:59:50Z"))).toBe(10_000);
  expect(untilNextUtcDay(new Date("2026-12-01T00:00:00Z"))).toBe(86_400_000);
});

test("the clock moves on at UTC midnight, into the next month", () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(new Date("2026-11-30T23:59:50Z"));
  const { result } = renderHook(() => useUtcClock());
  expect(utcDay(result.current)).toBe("2026-11-30");
  act(() => {
    vi.advanceTimersByTime(9_000);
  });
  expect(utcDay(result.current)).toBe("2026-11-30");
  act(() => {
    vi.advanceTimersByTime(2_500);
  });
  expect(utcDay(result.current)).toBe("2026-12-01");
});

test("a page shown again on another day catches up, and on the same day does not move", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
  const { result } = renderHook(() => useUtcClock());
  const first = result.current;
  vi.setSystemTime(new Date("2026-11-18T20:00:00Z"));
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(result.current).toBe(first);
  // The timer of a background tab never fired; coming back on the 19th is what moves it.
  vi.setSystemTime(new Date("2026-11-19T08:00:00Z"));
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
  expect(utcDay(result.current)).toBe("2026-11-19");
});
