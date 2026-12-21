// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import { Hourglass } from "lucide-react";
import { expect, test } from "vitest";
import { ActivityLine, ReconnectingLine, RunCardState } from "./ActivityLine";

test("the_run_card_state_is_the_20_px_spinner_with_its_still_twin_and_the_gerund_with_dots", () => {
  const { container } = render(<RunCardState>Working</RunCardState>);
  const state = container.querySelector("[data-run-card-state]")!;
  expect(state).toHaveClass("text-activity");
  const spinner = state.querySelector("[data-spinner]")!;
  expect(spinner).toHaveClass("fb-spin");
  expect(spinner.getAttribute("class")).toContain("size-(--oaf-activity-spinner-size)");
  // Reduced motion: a still dashed circle of the same size takes the spinner's place.
  expect(state.querySelector("[data-static-twin]")).toHaveClass("motion-reduce:inline");
  expect(state.querySelector("[data-thinking-dots]")).not.toBeNull();
});

test("queued_turns_its_hourglass_slowly_and_a_word_that_is_not_a_gerund_has_no_dots", () => {
  const { container } = render(
    <RunCardState queued={Hourglass} gerund={false}>
      Queued
    </RunCardState>,
  );
  expect(container.querySelector("[data-hourglass]")).toHaveClass("fb-spin-slow");
  expect(container.querySelector("[data-spinner]")).toBeNull();
  expect(container.querySelector("[data-thinking-dots]")).toBeNull();
});

test("reconnecting_is_a_status_in_the_offline_look_and_paused_says_so_without_turning", () => {
  const { rerender, container } = render(<ReconnectingLine pollMs={2000} />);
  expect(screen.getByRole("status")).toHaveTextContent("Reconnecting");
  expect(container.querySelector("svg")).toHaveClass("text-offline", "fb-spin-slow");
  rerender(<ReconnectingLine paused pollMs={2000} />);
  // How often news is checked instead: the poll it fell back to, in whole seconds.
  expect(screen.getByRole("status")).toHaveTextContent("Live updates paused. Checking for news every 2 s.");
  expect(container.querySelector("svg")).not.toHaveClass("fb-spin-slow");
});

test("an_activity_line_is_a_polite_status_unless_its_region_speaks", () => {
  const { rerender } = render(<ActivityLine>Saving</ActivityLine>);
  expect(screen.getByRole("status")).toHaveTextContent("Saving...");
  rerender(<ActivityLine role={null}>Saving</ActivityLine>);
  expect(screen.queryByRole("status")).toBeNull();
});
