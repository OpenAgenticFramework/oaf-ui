// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { isEmptyOutput, ranEmpty } from "./emptyOutput";
import RunPage from "./RunPage";

const POLL = 5;

test.each([null, undefined, "", "  ", [], {}, { items: [] }, { data: null, file_ids: [], answer: null }, { data: {} }])("%j is empty", (value) => {
  expect(isEmptyOutput(value)).toBe(true);
});

test.each([{ items: [{ title: "x" }] }, { data: { category: "politics" }, file_ids: [] }, { answer: "Done." }, { file_ids: ["fil_1"] }, { count: 0 }, { ok: false }])("%j is output", (value) => {
  expect(isEmptyOutput(value)).toBe(false);
});

test("only a succeeded run that kept its data is judged", () => {
  const run = { status: "succeeded", output: { items: [] }, summary_only: false, data_kept: true } as const;
  expect(ranEmpty(run)).toBe(true);
  expect(ranEmpty({ ...run, status: "failed" })).toBe(false);
  expect(ranEmpty({ ...run, output: null, summary_only: true })).toBe(false);
  expect(ranEmpty({ ...run, output: null, data_kept: false })).toBe(false);
});

/** A planted agent run whose last output is `payload`. */
function runProducing(fake: FakeApi, payload: Record<string, unknown>): string {
  const runId = fake.plantRun();
  for (const step of fake.runs.get(runId)!.script) {
    for (const e of step.events) if (e.type === "run.output.produced") e.payload = payload;
  }
  return runId;
}

test("a run that succeeded with no items says so beside Done", async () => {
  const fake = new FakeApi();
  const runId = runProducing(fake, { data: { items: [] } });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(within(screen.getByTestId("run-status")).getByTestId("run-empty-output")).toHaveTextContent("No output"));
  expect(screen.getByTestId("run-status")).toHaveTextContent("Done");
  expect(screen.queryByRole("region", { name: "Answer" })).toBeNull();
  expect(screen.queryByText("This run ended without an answer.")).toBeNull();
});

test("a run with an answer is not flagged", async () => {
  const fake = new FakeApi();
  const runId = runProducing(fake, { answer: "Two items.", data: { items: [{ title: "x" }] } });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  await screen.findByText("Two items.");
  expect(screen.queryByTestId("run-empty-output")).toBeNull();
});

test("a summary-only run, whose output is not kept, is not flagged", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ summaryOnly: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  expect(screen.queryByTestId("run-empty-output")).toBeNull();
});

test("a saved file with no content says it is empty", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  fake.plantRunFile(runId, { name: "items.json", size: 0 });
  fake.plantRunFile(runId, { name: "report.md", size: 2048 });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const files = await screen.findByRole("region", { name: "Files" });
  const empty = (await within(files).findByText("items.json")).closest("li")!;
  expect(within(empty).getByTestId("artifact-empty")).toHaveTextContent("Empty file");
  const full = within(files).getByText("report.md").closest("li")!;
  expect(within(full).queryByTestId("artifact-empty")).toBeNull();
});
