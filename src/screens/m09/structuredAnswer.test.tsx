// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run page shows a structured answer as fields and a table, not only raw JSON
 * (OpenAgenticFramework#601).
 */
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import RunPage, { structuredOf } from "./RunPage";

const POLL = 5;

/** The run answers as an agent with an output schema does: `data`, and no text `answer`. */
function answersWith(fake: FakeApi, runId: string, data: unknown) {
  for (const step of fake.runs.get(runId)!.script)
    for (const e of step.events) if (e.type === "run.output.produced") e.payload = { data, file_ids: [] };
}

test("a structured answer reads as fields and a table, with its JSON one click away", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  answersWith(fake, runId, { repos: [{ name: "semclone-core", stars: 120 }, { name: "semclone-ui", stars: 7, archived: true }], total: 127, note: "<b>x</b>" });
  // The page is about the answer of an ended run, not about the run getting there one poll at a time.
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded"));

  const answer = screen.getByRole("region", { name: "Answer" });
  const fields = within(answer).getByTestId("structured-value");
  expect(within(fields).getByText("total")).toBeVisible();
  expect(within(fields).getByText("127")).toBeVisible();
  const table = within(fields).getByRole("table", { name: "repos" });
  expect(within(table).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["name", "stars", "archived"]);
  expect(within(table).getAllByRole("row")).toHaveLength(3);
  expect(within(table).getByText("Yes")).toBeVisible();
  // The agent's text is text, never markup.
  expect(within(fields).getByText("<b>x</b>")).toBeVisible();
  expect(answer.querySelector("b")).toBeNull();
  expect(within(answer).getByText("Show the JSON")).toBeInTheDocument();
  expect(screen.queryByText("This run ended without an answer.")).toBeNull();
});

test("only data with no text answer is a structured answer; an interim pull request alone under data is not", () => {
  const run = (output: Record<string, unknown> | null) => ({ output }) as never;
  const produced = (payload: Record<string, unknown>) => [{ type: "run.output.produced", payload } as never];
  expect(structuredOf(run({ data: { total: 1 } }), [])).toEqual({ total: 1 });
  expect(structuredOf(run({ answer: "Done", data: { pull_request: { url: "https://x" } } }), [])).toBeUndefined();
  // A run's own output with no text is a schema agent's, even when its one field is `pull_request`.
  expect(structuredOf(run({ data: { pull_request: { url: "https://x" } } }), [])).toEqual({ pull_request: { url: "https://x" } });
  // The same shape as an interim event is a schema-less agent's pull request, its text still to come.
  expect(structuredOf(run(null), produced({ data: { pull_request: { url: "https://x" } } }))).toBeUndefined();
  expect(structuredOf(run({ data: null }), [])).toBeUndefined();
  expect(structuredOf(run(null), produced({ data: [1, 2] }))).toEqual([1, 2]);
});
