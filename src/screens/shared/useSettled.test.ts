// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SEARCH_DELAY_MS, useSettled } from "./useSettled";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("a search term settles once typing stops, trimmed", () => {
  const { result, rerender } = renderHook(({ value }) => useSettled(value), { initialProps: { value: "" } });
  rerender({ value: "abc " });
  expect(result.current).toBe("");
  act(() => vi.advanceTimersByTime(SEARCH_DELAY_MS));
  expect(result.current).toBe("abc");
});

test("an emptied search settles at once, with no wait", () => {
  const { result, rerender } = renderHook(({ value }) => useSettled(value), { initialProps: { value: "abc" } });
  expect(result.current).toBe("abc");
  rerender({ value: "" });
  expect(result.current).toBe("");
  rerender({ value: "abc" });
  rerender({ value: "   " });
  expect(result.current).toBe("");
});

test("a term typed after clearing waits again, and does not bring back the old one", () => {
  const { result, rerender } = renderHook(({ value }) => useSettled(value), { initialProps: { value: "old" } });
  rerender({ value: "" });
  rerender({ value: "new" });
  expect(result.current).toBe("");
  act(() => vi.advanceTimersByTime(SEARCH_DELAY_MS));
  expect(result.current).toBe("new");
});
