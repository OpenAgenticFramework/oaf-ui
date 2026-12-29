// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * An agent run's Events (run-9): a step's name shows on its first row only, and again whenever the step changes, so
 * a step with several events is named once per run of rows, not on every row.
 */
import { render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import type { RunEvent } from "../../api/runs";
import { createI18n } from "../../i18n";
import { RawTimeline } from "./RawTimeline";

function event(id: string, seq: number): RunEvent {
  return { id, type: "run.log.appended", payload: { line: `line ${id}` }, time: "2026-12-25T15:00:00Z", run_id: "run_1", seq, epoch: 1 } as unknown as RunEvent;
}

test("a step's name shows on the first of its rows and again where the step changes, never on every row", () => {
  // Three rows of step A, one of B, then A again.
  const events = [event("e1", 1), event("e2", 2), event("e3", 3), event("e4", 4), event("e5", 5)];
  const stepIds: Record<string, string> = { e1: "a", e2: "a", e3: "a", e4: "b", e5: "a" };
  const stepOf = (e: RunEvent) => ({ id: stepIds[e.id], label: stepIds[e.id] === "a" ? "Thinking" : "Used web.fetch" });
  render(
    <I18nextProvider i18n={createI18n("en")}>
      <RawTimeline run={undefined} events={events} error={false} stepOf={stepOf} selected="a" onSelect={() => {}} />
    </I18nextProvider>,
  );
  const rows = within(screen.getByTestId("run-events")).getAllByRole("listitem");
  const named = rows.map((row) => within(row).queryByTestId("event-step")?.textContent ?? null);
  expect(named).toEqual(["Thinking", null, null, "Used web.fetch", "Thinking"]);
  // The chosen step is marked where it is named: twice, once per run of its rows.
  expect(screen.getAllByTestId("event-step").filter((b) => b.getAttribute("aria-current") === "true")).toHaveLength(2);
});
