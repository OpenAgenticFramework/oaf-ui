// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, fireEvent, render, screen } from "@testing-library/react";
import { CheckCircle2, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import { ARRIVAL_MS, StatusBadge } from "./StatusBadge";
import { SEEN_AFTER_MS } from "./useSeen";

const i18n = createI18n("en");
// The feedback-state words come with ds-notices' catalogue change; until then the test brings them
// (without overwriting the catalogue's own once it has them).
i18n.addResourceBundle("en", "translation", { status: { starting: "Starting", queued: "Queued", timed_out: "Timed out" } }, true, false);

const wrap = (node: ReactNode) => <I18nextProvider i18n={i18n}>{node}</I18nextProvider>;
const badge = () => screen.getByText((_, el) => el?.hasAttribute("data-state") ?? false);
const icon = () => badge().querySelector("[data-icon]")!;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("test_existing_states_keep_their_words_and_classes", () => {
  render(wrap(<StatusBadge state="done" />));
  expect(badge()).toHaveTextContent("Done");
  expect(badge()).toHaveClass("bg-status-done-bg");
  expect(badge()).not.toHaveClass("fb-ring-once");
  expect(icon()).not.toHaveClass("fb-draw");
});

test("test_running_spins_its_loader", () => {
  render(wrap(<StatusBadge state="running" />));
  expect(icon()).toHaveClass("fb-spin");
  expect(badge()).toHaveClass("bg-status-running-bg");
});

test("test_running_with_another_icon_does_not_spin_it", () => {
  // "Finishing" keeps the running colours with a check: a turning check reads as broken.
  render(wrap(<StatusBadge state="running" icon={CheckCircle2} label="Finishing" />));
  expect(icon()).not.toHaveClass("fb-spin");
});

test("test_starting_spins_in_the_activity_tone", () => {
  render(wrap(<StatusBadge state="waiting" look="starting" />));
  expect(badge()).toHaveTextContent("Starting");
  expect(badge()).toHaveAttribute("data-look", "starting");
  expect(badge()).toHaveClass("bg-run-starting-bg", "text-run-starting-fg");
  expect(icon()).toHaveClass("fb-spin");
});

test("test_starting_with_an_explicit_loader_icon_spins", () => {
  render(wrap(<StatusBadge state="running" look="starting" icon={LoaderCircle} label="Starting…" />));
  expect(icon()).toHaveClass("fb-spin");
});

test("test_queued_turns_its_hourglass_slowly", () => {
  render(wrap(<StatusBadge state="waiting" look="queued" />));
  expect(badge()).toHaveTextContent("Queued");
  expect(badge()).toHaveClass("bg-run-queued-bg");
  expect(icon()).toHaveClass("fb-spin-slow");
  expect(icon()).not.toHaveClass("fb-spin");
  expect(icon()).toHaveClass("lucide-hourglass");
});

test("test_timed_out_is_its_own_warning_look", () => {
  render(wrap(<StatusBadge state="failed" look="timed_out" />));
  expect(badge()).toHaveTextContent("Timed out");
  expect(badge()).toHaveClass("bg-run-timed-out-bg", "text-run-timed-out-fg");
  expect(badge()).not.toHaveClass("bg-status-failed-bg");
  expect(icon()).toHaveClass("lucide-timer-off");
  expect(icon()).not.toHaveClass("fb-tilt-once");
});

test("test_timed_out_arriving_tilts_once_and_rings", () => {
  render(wrap(<StatusBadge state="failed" look="timed_out" arrived />));
  expect(icon()).toHaveClass("fb-tilt-once");
  expect(badge()).toHaveClass("fb-ring-once");
});

test("test_needs_you_is_a_solid_pill_with_an_attention_ring_that_stops_once_seen", () => {
  render(wrap(<StatusBadge state="waiting_for_person" label="Needs you" />));
  expect(badge()).toHaveClass("bg-needs-you", "text-fg-on-needs-you", "fb-ring-attention");
  expect(icon()).toHaveClass("lucide-hand");
  expect(badge()).not.toHaveAttribute("data-seen");
  // jsdom has no IntersectionObserver: in view from the start.
  act(() => vi.advanceTimersByTime(SEEN_AFTER_MS));
  expect(badge()).toHaveAttribute("data-seen");
});

test("test_needs_you_is_seen_at_once_on_pointer", () => {
  render(wrap(<StatusBadge state="waiting_for_person" />));
  fireEvent.pointerEnter(badge());
  expect(badge()).toHaveAttribute("data-seen");
});

test("test_done_arriving_on_change_draws_its_check_and_rings_once_for_four_seconds", () => {
  const { rerender } = render(wrap(<StatusBadge state="running" />));
  rerender(wrap(<StatusBadge state="done" />));
  expect(badge()).toHaveClass("fb-ring-once");
  expect(badge()).toHaveAttribute("data-arrived");
  expect(icon()).toHaveClass("fb-draw");
  expect(icon().querySelector("path")).toHaveAttribute("pathLength", "1");
  act(() => vi.advanceTimersByTime(ARRIVAL_MS));
  expect(badge()).not.toHaveClass("fb-ring-once");
  expect(icon()).not.toHaveClass("fb-draw");
});

test("test_failed_arriving_draws_its_x", () => {
  render(wrap(<StatusBadge state="failed" arrived />));
  expect(icon()).toHaveClass("fb-draw", "lucide-circle-x");
  expect(badge()).toHaveClass("fb-ring-once");
});

test("test_a_working_state_never_rings", () => {
  const { rerender } = render(wrap(<StatusBadge state="waiting" look="queued" />));
  rerender(wrap(<StatusBadge state="running" />));
  expect(badge()).not.toHaveClass("fb-ring-once");
});

test("test_still_shows_the_look_without_motion", () => {
  const { rerender } = render(wrap(<StatusBadge state="running" still />));
  expect(icon()).not.toHaveClass("fb-spin");
  rerender(wrap(<StatusBadge state="waiting_for_person" still />));
  expect(badge()).toHaveClass("bg-needs-you");
  expect(badge()).not.toHaveClass("fb-ring-attention");
  rerender(wrap(<StatusBadge state="waiting" look="queued" still />));
  expect(icon()).not.toHaveClass("fb-spin-slow");
  rerender(wrap(<StatusBadge state="done" still />));
  expect(badge()).not.toHaveClass("fb-ring-once");
});
