// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the run picker lists and what the canvas draws of a picked run (`recentRuns.ts`): the ten most
 * recent runs of one workflow, read again while one goes on; the address; each node's time; and a picked
 * run read with its pinned graph into node states.
 */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { e1Script, plantE1Run } from "../../api/fake.workflowRuns";
import type { RunSummary } from "../../api/runs";
import { renderSignedIn } from "../harness";
import { formatDuration, nodeDurationMs, pickerItems, RECENT_RUNS, runFromUrl, useRecentRuns, useRunForCanvas, writeRunToUrl } from "./recentRuns";
import { stepRowsMs, type NodeRun, type StepRow } from "./workflowRun";

afterEach(() => window.history.pushState(null, "", "/"));

function Recent({ workflowId, refreshMs }: { workflowId: string; refreshMs?: number }) {
  const runs = useRecentRuns({ workflowId }, { refreshMs });
  return <ol data-testid="recent">{runs.data?.map((r) => <li key={r.id} data-status={r.status}>{r.id}</li>)}</ol>;
}

test("the recent runs: only this workflow's, at most ten, newest first", async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  for (let i = 0; i < 11; i++) plantE1Run(fake, { advance: true, workflowId });
  plantE1Run(fake, { advance: true });
  await renderSignedIn(fake, () => <Recent workflowId={workflowId} />);
  await waitFor(() => expect(screen.getByTestId("recent").children).toHaveLength(RECENT_RUNS));
  const asked = fake.requestsTo("/v1/runs", "GET").at(-1)!;
  expect(asked.query.get("workflow_id")).toBe(workflowId);
  expect(asked.query.get("limit")).toBe("10");
  expect(asked.query.get("agent_id")).toBeNull();
});

test("the list is read again while one of its runs goes on, and no longer once all have ended", async () => {
  const fake = new FakeApi();
  const { workflowId, runId } = plantE1Run(fake);
  await renderSignedIn(fake, () => <Recent workflowId={workflowId} refreshMs={30} />);
  await screen.findByText(runId);
  const before = fake.requestsTo("/v1/runs", "GET").length;
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "GET").length).toBeGreaterThan(before + 1));
  // The run plays to its end.
  const state = fake.runs.get(runId)!;
  state.position = state.script.length;
  await waitFor(() => expect(screen.getByText(runId)).toHaveAttribute("data-status", "succeeded"));
  const settled = fake.requestsTo("/v1/runs", "GET").length;
  await new Promise((r) => setTimeout(r, 150));
  expect(fake.requestsTo("/v1/runs", "GET").length).toBe(settled);
});

test("the address names the run drawn, and taking it out leaves the rest", () => {
  window.history.pushState(null, "", "/workflows/wf_1?tab=runs");
  expect(runFromUrl(window.location.search)).toBeNull();
  writeRunToUrl("run_9");
  expect(window.location.search).toBe("?tab=runs&run=run_9");
  expect(runFromUrl(window.location.search)).toBe("run_9");
  writeRunToUrl(null);
  expect(window.location.search).toBe("?tab=runs");
});

const attempt = (over: Partial<NodeRun["attempts"][number]>): NodeRun["attempts"][number] => ({
  stepId: "s1",
  itemIndex: null,
  attempt: 1,
  state: "done",
  startedAt: "2026-12-16T10:00:00.000Z",
  endedAt: "2026-12-16T10:00:16.000Z",
  errorCode: null,
  errorMessage: null,
  willRetry: false,
  input: undefined,
  output: undefined,
  ...over,
});
const row = (state: NodeRun["state"], attempts: NodeRun["attempts"]): NodeRun => ({ nodeId: "n", state, attempts, logs: [], skipReason: null });

test("a node's time without its rows: its events' end less their start; a working one counts to now", () => {
  const now = Date.parse("2026-12-16T10:00:12.000Z");
  expect(nodeDurationMs(undefined, now)).toBeNull();
  expect(nodeDurationMs(row("done", [attempt({})]), now)).toBe(16_000);
  expect(nodeDurationMs(row("running", [attempt({ state: "running", endedAt: null })]), now)).toBe(12_000);
  // Two attempts (a retry): from the first start to the last end.
  expect(nodeDurationMs(row("failed", [attempt({ state: "failed" }), attempt({ state: "failed", startedAt: "2026-12-16T10:00:20.000Z", endedAt: "2026-12-16T10:00:23.000Z" })]), now)).toBe(23_000);
  // Cut by the run's end with no end of its own: unknown, not made up.
  expect(nodeDurationMs(row("failed", [attempt({ state: "failed", endedAt: null })]), now)).toBeNull();
});

const stepRow = (startedAt: string | null, endedAt: string | null): StepRow => ({
  stepId: "s1",
  nodeId: "n",
  itemIndex: null,
  attempt: 1,
  status: endedAt ? "succeeded" : "running",
  output: undefined,
  hasOutput: false,
  startedAt,
  endedAt,
});

test("a node's time with its rows is their own timing only, never its events' (review #285 P2-C)", () => {
  const now = Date.parse("2026-12-16T10:00:12.000Z");
  const done = row("done", [attempt({})]);
  expect(nodeDurationMs(done, now, [stepRow("2026-12-16T10:00:00.000Z", "2026-12-16T10:00:21.000Z")])).toBe(21_000);
  // Rows with no timing: no time, though the events have theirs.
  expect(nodeDurationMs(done, now, [stepRow(null, null)])).toBeNull();
  expect(nodeDurationMs(done, now, [])).toBeNull();
  // Over its attempts and items: the first row's start to the last row's end.
  const rows = [stepRow("2026-12-16T10:00:00.000Z", "2026-12-16T10:00:05.000Z"), stepRow("2026-12-16T10:00:07.000Z", "2026-12-16T10:00:30.000Z")];
  expect(nodeDurationMs(done, now, rows)).toBe(30_000);
  // A row still open counts to now while the step works, and is unknown once it does not.
  const open = [stepRow("2026-12-16T10:00:02.000Z", null)];
  expect(nodeDurationMs(row("running", [attempt({ state: "running", endedAt: null })]), now, open)).toBe(10_000);
  expect(stepRowsMs(open, now, false)).toBeNull();
});

test("durations read short, the same in both languages", () => {
  expect(formatDuration(400)).toBe("0.4 s");
  expect(formatDuration(3_000, "es")).toBe("3 s");
  expect(formatDuration(2_500, "es")).toBe("2,5 s");
  expect(formatDuration(16_000)).toBe("16 s");
  expect(formatDuration(184_000)).toBe("3 min 4 s");
  expect(formatDuration(120_000)).toBe("2 min");
  expect(formatDuration(3_720_000)).toBe("1 h 2 min");
});

test("the picker's options: the recent runs, with the run drawn first when it is not among them", () => {
  const summary = (id: string, over: Partial<RunSummary> = {}): RunSummary =>
    ({ id, kind: "workflow", status: "succeeded", test: false, started_at: "2026-12-16T10:00:00Z", ended_at: null, parent_run_id: null, trigger_id: null, definition: { kind: "workflow", id: "wf", version: 3 }, ...over }) as RunSummary;
  const recent = [summary("run_2"), summary("run_1", { test: true, definition: { kind: "workflow", id: "wf", version: null, test_snapshot_id: "snap" } })];
  expect(pickerItems(recent, undefined).map((r) => [r.id, r.version, r.test])).toEqual([
    ["run_2", 3, false],
    ["run_1", null, true],
  ]);
  expect(pickerItems(recent, summary("run_0")).map((r) => r.id)).toEqual(["run_0", "run_2", "run_1"]);
  expect(pickerItems(recent, summary("run_1")).map((r) => r.id)).toEqual(["run_2", "run_1"]);
});

function Drawn({ runId }: { runId: string }) {
  const run = useRunForCanvas(runId);
  return (
    <div data-testid="drawn" data-over={run.over || undefined} data-graph={run.graph ? run.graph.nodes.length : undefined}>
      {Object.entries(run.states).map(([id, state]) => (
        <span key={id} data-node={id} data-state={state} data-ms={run.timing[id]} />
      ))}
    </div>
  );
}

test("a picked run is read with its pinned graph into each node's state and time", async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  await renderSignedIn(fake, () => <Drawn runId={runId} />);
  await waitFor(() => expect(screen.getByTestId("drawn")).toHaveAttribute("data-over"));
  await waitFor(() => expect(screen.getByTestId("drawn")).toHaveAttribute("data-graph", "6"));
  const state = (id: string) => document.querySelector(`[data-node="${id}"]`)?.getAttribute("data-state");
  expect(state("intake")).toBe("done");
  expect(state("reply")).toBe("skipped");
  // The time between its events: a step's events carry no duration_ms (review #285 P2-B).
  expect(document.querySelector('[data-node="intake"]')?.getAttribute("data-ms")).toMatch(/^\d+$/);
  // Read from the run's own version.
  expect(fake.requestsTo(`/v1/workflows/${fake.runs.get(runId)!.run.definition.id}/versions/1`, "GET").length).toBeGreaterThan(0);
});

test("a run still going on: the node at work counts up", async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake);
  fake.runs.get(runId)!.script = e1Script("pact_x").slice(0, 3);
  await renderSignedIn(fake, () => <Drawn runId={runId} />);
  await waitFor(() => expect(document.querySelector('[data-node="intake"]')).toHaveAttribute("data-state", "running"), { timeout: 5_000 });
  expect(Number(document.querySelector('[data-node="intake"]')?.getAttribute("data-ms"))).toBeGreaterThanOrEqual(0);
});
