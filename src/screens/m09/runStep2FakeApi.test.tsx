// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run page reads the step rows as the service sends them (runs step 2e, review #283 P1-A's class of bug): a row's
 * items are under `outputs.<port>.items`, there is no `output` or `input`, and a row is named by its `id`. Where the
 * events do not carry a step's output, the step's Output tab and the header's Input row read it from the rows.
 */
import { focusManager } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { plantE1Run } from "../../api/fake.workflowRuns";
import { mapItems, stepsOf } from "../../api/fake.steps";
import { nodeOutputItems } from "../m08/runItems";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { chooseStep } from "./runPage.testing";
import { stepRowOf } from "./workflowRun";

const POLL = 5;
const WAIT = { timeout: 8000 };

test("a step row is read by the service's fields: its id, its seq and its items under outputs.<port>", () => {
  const row = stepRowOf({
    id: "stp_triage_2", run_id: "run_1", seq: 3, node_id: "triage", parent_step_id: null, item_index: null, attempt: 2,
    status: "succeeded", node_finished: true, port: null, outputs: { main: { count: 1, items: [{ answer: "urgent" }] } },
    skip_reason: null, started_at: null, ended_at: null,
  });
  expect(row).toMatchObject({ stepId: "stp_triage_2", seq: 3, attempt: 2, hasOutput: true, output: [{ answer: "urgent" }] });
  // The plain list of the row's port, as the service's run.step.succeeded event sends it; no items read as none.
  const ports = { main: { count: 1, items: [{ a: 1 }] }, true: { count: 1, items: [{ b: 2 }] } };
  expect(stepRowOf({ id: "s", node_id: "n", port: "true", outputs: ports }).output).toEqual([{ b: 2 }]);
  expect(stepRowOf({ id: "s", node_id: "n", port: null, outputs: ports }).output).toEqual([{ a: 1 }]);
  expect(stepRowOf({ id: "s", node_id: "n", port: null, outputs: { approved: { count: 1, items: [{ c: 3 }] } } }).output).toEqual([{ c: 3 }]);
  expect(stepRowOf({ id: "s", node_id: "n", port: null, outputs: {} })).toMatchObject({ hasOutput: false, output: undefined });
  // Summary-only, or not ended: no output.
  expect(stepRowOf({ id: "s", node_id: "n", outputs: null })).toMatchObject({ hasOutput: false, output: undefined });
  // Items kept by reference are named, not made up.
  const ref = { kind: "items_ref", file_id: "fil_1", count: 900, size_bytes: 5 };
  expect(stepRowOf({ id: "s", node_id: "n", outputs: { main: { count: 900, items: ref } } }).output).toEqual({ ref });
  // The old shortcut is not read.
  expect(stepRowOf({ id: "s", node_id: "n", output: [{ a: 1 }], outputs: null })).toMatchObject({ hasOutput: false, output: undefined });
});

test("a node's items for samples are read from outputs only, the old output shortcut not at all", () => {
  const rows = [
    { id: "stp_a", node_id: "intake", item_index: 0, attempt: 1, status: "succeeded", outputs: { main: { count: 1, items: [{ x: 1 }] } } },
    { id: "stp_b", node_id: "intake", item_index: 1, attempt: 1, status: "succeeded", outputs: { main: { count: 1, items: [{ x: 2 }] } } },
    { id: "stp_c", node_id: "intake", item_index: 2, attempt: 1, status: "succeeded", output: [{ x: 9 }] },
  ];
  expect(nodeOutputItems(rows, "intake")).toEqual([{ x: 1 }, { x: 2 }]);
});

test("where the events carry no output, a step's Output tab shows its items from the service's rows", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  const state = fake.runs.get(runId)!;
  state.events = state.events.map((e) => (e.type === "run.step.succeeded" ? { ...e, payload: { ...e.payload, output: undefined } } : e));
  // The rows as the service sends them, whatever the fake plants.
  const at = "2026-12-24T10:00:00Z";
  fake.runSteps.set(
    runId,
    stepsOf(
      runId,
      [
        { id: "stp_intake", node_id: "intake", status: "succeeded", items: [{ subject: "Refund now" }] },
        { id: "stp_triage", node_id: "triage", item_index: 0, status: "failed" },
        { id: "stp_triage", node_id: "triage", item_index: 0, attempt: 2, status: "succeeded", items: [{ answer: "urgent", data: { priority: "high" }, files: [], run: null }] },
      ],
      at,
    ),
  );
  window.history.replaceState(null, "", `/runs/${runId}`);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).not.toHaveTextContent(/Running|Queued/), WAIT);
  const panel = await chooseStep("triage");
  fireEvent.mouseDown(within(panel).getByRole("tab", { name: "Output" }), { button: 0 });
  await waitFor(() => expect(panel).toHaveTextContent("urgent"), WAIT);
});

test("the parent run and its steps, read once for the Back to step link, are not read again when the tab gets focus back (review #283 P3)", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { runId: workflowRunId } = plantE1Run(fake, { advance: true });
  const child = fake.plantTraceRun({ parentRunId: workflowRunId, awaited: true, steps: [{ type: "run.output.produced", payload: { answer: "urgent" } }] });
  for (const row of fake.runSteps.get(workflowRunId) ?? []) if (row.node_id === "triage" && row.status === "succeeded") mapItems(row, (item) => ({ ...item, run: child }));
  window.history.replaceState(null, "", `/runs/${child}`);
  await renderSignedIn(fake, () => <RunPage runId={child} pollMs={POLL} />);
  await screen.findByTestId("run-back-step", {}, WAIT);
  const reads = () => fake.requests.filter((r) => r.method === "GET" && (r.path === `/v1/runs/${workflowRunId}` || r.path === `/v1/runs/${workflowRunId}/steps`)).length;
  const before = reads();
  // Two minutes later, past the queries' freshness, the person comes back to the tab.
  const now = Date.now();
  const later = vi.spyOn(Date, "now").mockReturnValue(now + 120_000);
  try {
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await new Promise((done) => setTimeout(done, 300));
    expect(reads()).toBe(before);
  } finally {
    later.mockRestore();
    focusManager.setFocused(undefined);
  }
});
