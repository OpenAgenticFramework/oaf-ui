// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Feedback states on a run's badge (approved 2026-12-20): Queued and Starting in the activity tone,
 * Timed out a warning of its own, Needs you the solid pill, and an outcome that arrives on screen drawn
 * in with one ring.
 */
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { WaitAwareBadge } from "./conversationRun";
import { LOOK_OF, RunStatusBadge } from "./runStatus";

const i18n = createI18n("en");
const wrap = (node: ReactNode) => <I18nextProvider i18n={i18n}>{node}</I18nextProvider>;
const badge = () => document.querySelector("[data-state]") as HTMLElement;
const icon = () => badge().querySelector("[data-icon]")!;

test("queued turns its hourglass slowly in the activity tone, not a still grey clock", () => {
  render(wrap(<RunStatusBadge status="queued" />));
  expect(badge()).toHaveAttribute("data-look", "queued");
  expect(badge()).toHaveClass("bg-run-queued-bg");
  expect(badge()).not.toHaveClass("bg-status-waiting-bg");
  expect(icon()).toHaveClass("fb-spin-slow");
  expect(icon()).toHaveClass("lucide-hourglass");
  expect(badge()).toHaveTextContent("Queued");
});

test("starting turns its spinner in the activity tone", () => {
  render(wrap(<RunStatusBadge status="starting" />));
  expect(badge()).toHaveAttribute("data-look", "starting");
  expect(badge()).toHaveClass("bg-run-starting-bg");
  expect(icon()).toHaveClass("fb-spin");
  expect(badge()).toHaveTextContent("Starting");
});

test("running is Working in the activity tone with a turning spinner", () => {
  render(wrap(<RunStatusBadge status="running" />));
  expect(badge()).not.toHaveAttribute("data-look");
  expect(badge()).toHaveClass("bg-status-running-bg");
  expect(icon()).toHaveClass("fb-spin");
  expect(badge()).toHaveTextContent("Working");
});

test("timed out is a warning of its own, not a failure", () => {
  render(wrap(<RunStatusBadge status="timed_out" />));
  expect(badge()).toHaveAttribute("data-look", "timed_out");
  expect(badge()).toHaveClass("bg-run-timed-out-bg");
  expect(badge()).not.toHaveClass("bg-status-failed-bg");
  expect(icon()).toHaveClass("lucide-timer-off");
  expect(badge()).toHaveTextContent("Timed out");
});

test("timed out that arrives on screen tilts its icon once", () => {
  render(wrap(<RunStatusBadge status="timed_out" arrived />));
  expect(icon()).toHaveClass("fb-tilt-once");
  expect(badge()).toHaveAttribute("data-arrived");
});

test("a run waiting on a person is the solid Needs you pill with its attention ring", () => {
  render(wrap(<RunStatusBadge status="waiting" />));
  expect(badge()).toHaveClass("bg-needs-you", "text-fg-on-needs-you", "fb-ring-attention");
  expect(badge()).toHaveTextContent("Needs you");
});

test("done and failed draw their mark in with one ring when they arrive, and stay still otherwise", () => {
  const { unmount } = render(wrap(<RunStatusBadge status="succeeded" arrived />));
  expect(badge()).toHaveClass("fb-ring-once");
  expect(badge().querySelector("[data-draw-icon]")).toHaveClass("fb-draw");
  unmount();
  render(wrap(<RunStatusBadge status="failed" />));
  expect(badge()).not.toHaveClass("fb-ring-once");
  expect(badge().querySelector("[data-draw-icon]")).toBeNull();
});

test("a finished run's badge plays its arrival when the status changes while it is shown", () => {
  const { rerender } = render(wrap(<RunStatusBadge status="running" />));
  rerender(wrap(<RunStatusBadge status="succeeded" />));
  expect(badge()).toHaveClass("fb-ring-once");
  expect(badge().querySelector("[data-draw-icon]")).toHaveClass("fb-draw");
});

test("only queued, starting and timed out have a finer look", () => {
  expect(LOOK_OF).toEqual({ queued: "queued", starting: "starting", timed_out: "timed_out" });
});

test("a run waiting on one of its steps reads Working with a turning spinner", () => {
  render(wrap(<WaitAwareBadge status="waiting" waitOn="step" />));
  expect(badge()).toHaveClass("bg-status-running-bg");
  expect(icon()).toHaveClass("fb-spin");
  expect(badge()).toHaveTextContent("Working");
});

test("Finishing keeps the working tone with a check that does not turn", () => {
  render(wrap(<WaitAwareBadge status="running" waitOn={undefined} answered />));
  expect(badge()).toHaveTextContent("Finishing");
  expect(icon()).not.toHaveClass("fb-spin");
  expect(screen.getByText("Finishing").closest("[data-answered]")).not.toBeNull();
});
