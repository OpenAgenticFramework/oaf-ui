// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { TechnicalLevelContext, type TechnicalLevel } from "../technicalLevel";
import { ActivityList } from "./ActivityList";
import { Disclosure } from "./Disclosure";

const i18n = createI18n("en");

function wrap(node: ReactNode, level: TechnicalLevel = "non-technical") {
  return (
    <I18nextProvider i18n={i18n}>
      <TechnicalLevelContext.Provider value={level}>{node}</TechnicalLevelContext.Provider>
    </I18nextProvider>
  );
}

test("test_activity_list_is_an_ordered_list_with_each_state_in_words", () => {
  render(
    wrap(
      <ActivityList
        aria-label="Activity"
        items={[
          { id: "1", state: "done", label: "Starting", time: "10:32", dateTime: "2026-12-12T10:32:00Z" },
          { id: "2", state: "current", label: "Thinking" },
          { id: "3", state: "pending", label: "Answer" },
        ]}
      />,
    ),
  );
  const list = screen.getByRole("list", { name: "Activity" });
  expect(list.tagName).toBe("OL");
  const items = within(list).getAllByRole("listitem");
  expect(items[0]).toHaveTextContent("Done: Starting10:32");
  expect(items[0].querySelector("time")).toHaveAttribute("datetime", "2026-12-12T10:32:00Z");
  expect(items[1]).toHaveAttribute("aria-current", "step");
  expect(items[1]).toHaveTextContent("Now: Thinking");
  expect(items[2]).toHaveTextContent("Not yet: Answer");
  expect(list).not.toHaveAttribute("aria-live");
});

test("test_disclosure_is_closed_by_default_and_the_readers_choice_wins_over_a_later_level", async () => {
  const user = userEvent.setup();
  const view = (level: TechnicalLevel) =>
    wrap(
      <Disclosure technical summary="Technical details" data-testid="d">
        <p>raw</p>
      </Disclosure>,
      level,
    );
  const { rerender } = render(view("non-technical"));
  const details = screen.getByTestId("d");
  expect(details).not.toHaveAttribute("open");
  expect(details).toHaveClass("border-t");
  await user.click(screen.getByText("Technical details"));
  expect(details).toHaveAttribute("open");
  await user.click(screen.getByText("Technical details"));
  expect(details).not.toHaveAttribute("open");
  // Closed by hand: the level arriving now does not reopen it.
  rerender(view("technical"));
  expect(details).not.toHaveAttribute("open");
});

test("test_disclosure_opens_at_the_technical_level_and_bare_drops_the_rule", () => {
  render(
    wrap(
      <Disclosure bare technical summary="Technical details" data-testid="d">
        <p>raw</p>
      </Disclosure>,
      "technical",
    ),
  );
  const details = screen.getByTestId("d");
  expect(details).toHaveAttribute("open");
  expect(details).not.toHaveClass("border-t");
});

test("test_activity_list_current_step_is_the_activity_tone_and_failed_icon_is_danger", () => {
  render(
    wrap(
      <ActivityList
        aria-label="Activity"
        items={[
          { id: "1", state: "current", label: "Thinking" },
          { id: "2", state: "failed", label: "Used files.list" },
        ]}
      />,
    ),
  );
  const [current, failed] = within(screen.getByRole("list", { name: "Activity" })).getAllByRole("listitem");
  expect(current).toHaveClass("text-activity");
  expect(current).not.toHaveClass("text-accent");
  const spinner = current.querySelector("svg")!;
  expect(spinner).toHaveClass("text-activity", "fb-spin");
  expect(spinner).not.toHaveClass("text-accent");
  expect(failed.querySelector("svg")).toHaveClass("text-danger");
});
