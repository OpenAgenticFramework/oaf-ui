// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The runs pager says "Loading" only for a page read that takes longer than a blink (feedback states). */
import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import { LOADING_DELAY_MS } from "../../ds/patterns/Loading";
import { RunsPagerControls, type RunsPager } from "./RunsPager";

const i18n = createI18n("en");
const wrap = (node: ReactNode) => <I18nextProvider i18n={i18n}>{node}</I18nextProvider>;
const pager = { index: 0, hasPrevious: false, cursor: undefined, next: () => {}, previous: () => {}, reset: () => {} } as unknown as RunsPager;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("a quick refresh says nothing; a slow page read says Loading with the activity spinner", () => {
  const { rerender } = render(wrap(<RunsPagerControls pager={pager} pageSize={25} shown={25} nextCursor="c2" busy />));
  act(() => vi.advanceTimersByTime(LOADING_DELAY_MS - 50));
  expect(screen.queryByTestId("runs-pager-loading")).toBeNull();
  rerender(wrap(<RunsPagerControls pager={pager} pageSize={25} shown={25} nextCursor="c2" busy={false} />));
  rerender(wrap(<RunsPagerControls pager={pager} pageSize={25} shown={25} nextCursor="c2" busy />));
  act(() => vi.advanceTimersByTime(LOADING_DELAY_MS + 10));
  // The status is mounted empty and filled just after, so it is heard.
  act(() => vi.advanceTimersByTime(10));
  const label = screen.getByTestId("runs-pager-loading");
  expect(label.querySelector("[role=status]")).toHaveTextContent("Loading");
  expect(label.querySelector("svg")).toHaveClass("fb-spin");
});

test("the refresh of the page on screen never says Loading, however slow", () => {
  render(wrap(<RunsPagerControls pager={pager} pageSize={25} shown={25} nextCursor="c2" busy paging={false} />));
  act(() => vi.advanceTimersByTime(LOADING_DELAY_MS * 10));
  expect(screen.queryByTestId("runs-pager-loading")).toBeNull();
});
