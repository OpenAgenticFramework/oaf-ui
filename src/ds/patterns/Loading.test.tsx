// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import { LOADING_DELAY_MS, LOADING_SLOW_MS, Loading, LoadingBar, LoadingLabel, RouteFallback, Skeleton } from "./Loading";

const i18n = createI18n("en");
const wrap = (node: ReactNode) => <I18nextProvider i18n={i18n}>{node}</I18nextProvider>;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("test_loading_shows_nothing_for_300_ms_then_bar_label_and_skeleton", () => {
  const { container } = render(wrap(<Loading thing="agents" skeleton={<Skeleton className="h-3" />} />));
  const region = container.querySelector("[data-loading]")!;
  expect(region).toBeEmptyDOMElement();
  act(() => vi.advanceTimersByTime(LOADING_DELAY_MS - 1));
  expect(region).toBeEmptyDOMElement();
  act(() => vi.advanceTimersByTime(1));
  act(() => vi.advanceTimersByTime(0));
  expect(screen.getByRole("status")).toHaveTextContent("Loading agents");
  // The status is not inside a busy part (some screen readers hold back what changes there); the bar and
  // the skeleton are.
  expect(screen.getByRole("status").closest("[aria-busy]")).toBeNull();
  const busy = region.querySelector("[aria-busy=true]")!;
  expect(busy.querySelector("[data-loading-bar]")).not.toBeNull();
  expect(busy.querySelector("[data-skeleton]")).not.toBeNull();
  expect(region.querySelector("[data-loading-bar]")).toHaveClass("fb-bar-indeterminate", "absolute", "top-0");
  expect(region.querySelector("[data-loading-bar]")).toHaveAttribute("data-edge");
  expect(region.querySelector("[data-skeleton]")).toHaveAttribute("aria-hidden", "true");
});

test("test_loading_label_is_a_status_mounted_then_filled", () => {
  render(wrap(<LoadingLabel />));
  const status = screen.getByRole("status");
  expect(status).toBeEmptyDOMElement();
  act(() => vi.advanceTimersByTime(0));
  expect(status).toHaveTextContent("Loading");
  expect(status).toHaveClass("text-activity");
  expect(status.querySelector("svg")).toHaveClass("fb-spin");
  // Its still twin of another shape, shown only under reduced motion (where the turning one hides).
  expect(status.querySelector("[data-spinner]")).toHaveClass("motion-reduce:hidden");
  expect(status.querySelector("[data-static-twin]")).toHaveClass("hidden", "motion-reduce:inline");
});

test("test_loading_bar_is_decoration", () => {
  const { container } = render(<LoadingBar />);
  const bar = container.firstElementChild!;
  expect(bar).toHaveAttribute("aria-hidden", "true");
  expect(bar).toHaveClass("fb-bar-indeterminate");
  expect(bar).not.toHaveClass("absolute");
  expect(bar).not.toHaveAttribute("data-edge");
});

test("test_skeleton_is_neutral_with_sheen", () => {
  const { container } = render(<Skeleton className="h-3 w-1/2" />);
  expect(container.firstElementChild).toHaveClass("fb-sheen", "bg-skeleton", "h-3", "w-1/2");
});

test("test_loading_without_retry_never_shows_the_slow_notice", () => {
  render(wrap(<Loading thing="agents" />));
  act(() => vi.advanceTimersByTime(LOADING_SLOW_MS * 2));
  expect(screen.queryByText("This is taking longer than usual.")).toBeNull();
});

test("test_loading_after_ten_seconds_offers_try_again", async () => {
  const retry = vi.fn();
  render(wrap(<Loading thing="agents" onRetry={retry} />));
  act(() => vi.advanceTimersByTime(LOADING_SLOW_MS - 1));
  expect(screen.queryByText("This is taking longer than usual.")).toBeNull();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.getByText("This is taking longer than usual.")).toBeInTheDocument();
  vi.useRealTimers();
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
});

test("test_route_fallback_waits_then_shows_only_the_bar", () => {
  const { container } = render(wrap(<RouteFallback />));
  expect(container.querySelector("[data-loading-bar]")).toBeNull();
  act(() => vi.advanceTimersByTime(LOADING_DELAY_MS));
  expect(container.querySelector("[data-loading-bar]")).not.toBeNull();
  expect(screen.getByRole("status")).toHaveClass("sr-only");
});
