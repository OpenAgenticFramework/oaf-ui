// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #285 P2-B: where the fakes still differed from the service (oaf-orchestrator 6946487, and the events and rows
 * read on the dev instance in reviews #284 and #285).
 *
 * - A `run.step.succeeded` event's `output` is always a list; a port kept by reference is named in `output_refs`. An
 *   agent step is never by reference (over the size limit it fails with `step.output_too_large`).
 * - A succeeded event carries `node_id` and `attempt` (and `port` when the step chose one), and never `duration_ms` or
 *   `tokens`: the service sends neither.
 * - An agent step also sends `run.step.waiting` (`kind: "children"`) while its agent runs work.
 * - A succeeded row with no items is `{<port>: {count: 0, items: []}}`; `{}` is for failed, skipped and cancelled rows.
 */
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
import { isStep, isStepEvent, stepOf, takeShapeFailures, type Step } from "./fake.steps";
import { lineRows, lineScript, plantE1Run, plantMultiItemRun, plantOneRowItemsRun } from "./fake.workflowRuns";
import { plantIntakeRun } from "./fake.workflowSamples";
import { SessionHolder } from "./session";

type Event = { id?: string; type: string; payload: Record<string, unknown> };

async function served(fake: FakeApi, runId: string): Promise<{ events: Event[]; rows: Step[] }> {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  const client = createApiClient(fake.baseUrl, session);
  const events: Event[] = [];
  for (let i = 0; i < 20; i++) {
    const { data } = await client.GET("/v1/runs/{run_id}/events", { params: { path: { run_id: runId } } });
    for (const e of (data?.items ?? []) as Event[]) if (!events.some((x) => x.id === e.id)) events.push(e);
  }
  const { data } = await client.GET("/v1/runs/{run_id}/steps", { params: { path: { run_id: runId } } });
  return { events, rows: (data?.items ?? []) as Step[] };
}

function plantAll(fake: FakeApi): string[] {
  const line = ["intake", "triage", "notify"];
  return [
    plantE1Run(fake, { advance: true }).runId,
    plantIntakeRun(fake, fake.workflows.draft("Leads").id, [{ name: "Ana" }]),
    fake.plantWorkflowRun({ workflowId: fake.workflows.draft("Line").id, version: 1, script: lineScript(line, { to: 2, end: "failed" }), steps: lineRows(line, { to: 2, failed: true }), advance: true }),
    plantMultiItemRun(fake, 2, "Batch intake").runId,
    plantOneRowItemsRun(fake).runId,
  ];
}

test("the fake's succeeded events carry node_id and attempt, a list as output, and no duration_ms or tokens", async () => {
  const fake = new FakeApi();
  for (const runId of plantAll(fake)) {
    const { events } = await served(fake, runId);
    const succeeded = events.filter((e) => e.type === "run.step.succeeded");
    expect(succeeded.length, runId).toBeGreaterThan(0);
    for (const e of succeeded) {
      const p = e.payload;
      expect(typeof p.node_id, JSON.stringify(e)).toBe("string");
      expect(typeof p.attempt, JSON.stringify(e)).toBe("number");
      expect(Array.isArray(p.output), JSON.stringify(e)).toBe(true);
      expect(p, JSON.stringify(e)).not.toHaveProperty("duration_ms");
      expect(p, JSON.stringify(e)).not.toHaveProperty("tokens");
    }
  }
  expect(takeShapeFailures()).toEqual([]);
});

test("an agent step sends run.step.waiting (kind children) between its start and its end", async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  const { events } = await served(fake, runId);
  const triage = events.filter((e) => e.payload.step_id === "stp_triage").map((e) => e.type);
  const waiting = events.find((e) => e.type === "run.step.waiting");
  expect(waiting?.payload).toEqual({ step_id: "stp_triage", node_id: "triage", kind: "children" });
  // Each attempt waits for its agent runs: a wait after each start, the last one before the step's end.
  expect(triage.filter((type) => type === "run.step.waiting")).toHaveLength(triage.filter((type) => type === "run.step.started").length);
  expect(triage.lastIndexOf("run.step.waiting")).toBeGreaterThan(triage.lastIndexOf("run.step.started"));
  expect(triage.lastIndexOf("run.step.waiting")).toBeLessThan(triage.indexOf("run.step.succeeded"));
});

test("the guard refuses a succeeded event with duration_ms or tokens, without node_id or attempt, or with a reference as output", () => {
  const ok = { type: "run.step.succeeded", payload: { step_id: "stp_1", node_id: "a", attempt: 1, output: [{ a: 1 }] } };
  expect(isStepEvent(ok)).toBe(true);
  expect(isStepEvent({ ...ok, payload: { ...ok.payload, duration_ms: 3 } })).toBe(false);
  expect(isStepEvent({ ...ok, payload: { ...ok.payload, tokens: 212 } })).toBe(false);
  expect(isStepEvent({ ...ok, payload: { step_id: "stp_1", attempt: 1, output: [] } })).toBe(false);
  expect(isStepEvent({ ...ok, payload: { step_id: "stp_1", node_id: "a", output: [] } })).toBe(false);
  const ref = { kind: "items_ref", file_id: "fil_1", count: 9, size_bytes: 5 };
  expect(isStepEvent({ ...ok, payload: { ...ok.payload, output: ref } })).toBe(false);
  expect(isStepEvent({ ...ok, payload: { ...ok.payload, output: [], output_refs: { main: ref } } })).toBe(true);
});

test("a succeeded row with no items keeps {main: {count: 0, items: []}}; {} only on failed, skipped and cancelled rows", () => {
  const at = "2026-12-24T10:00:00Z";
  const done = stepOf("run_1", 1, { id: "stp_1", node_id: "a", status: "succeeded" }, at);
  expect(done.outputs).toEqual({ main: { count: 0, items: [] } });
  expect(stepOf("run_1", 1, { id: "stp_1", node_id: "a", status: "succeeded", port: "true" }, at).outputs).toEqual({ true: { count: 0, items: [] } });
  expect(isStep(done)).toBe(true);
  expect(isStep({ ...done, outputs: {} })).toBe(false);
  for (const status of ["failed", "skipped", "cancelled"] as const) {
    const row = stepOf("run_1", 1, { id: "stp_1", node_id: "a", status }, at);
    expect(row.outputs, status).toEqual({});
    expect(isStep(row), status).toBe(true);
  }
});

test("the guard refuses a row that ran with no start, and one that ended with no end (review #286)", () => {
  const at = "2026-12-24T10:00:00Z";
  for (const status of ["succeeded", "failed", "skipped", "cancelled"] as const) {
    const row = stepOf("run_1", 1, { id: "stp_1", node_id: "a", status, took_ms: 21_000 }, at);
    expect(row.ended_at, status).toBe("2026-12-24T10:00:21.000Z");
    expect(isStep({ ...row, ended_at: null }), status).toBe(false);
  }
  for (const status of ["running", "waiting", "succeeded", "failed"] as const) {
    const row = stepOf("run_1", 1, { id: "stp_1", node_id: "a", status }, at);
    expect(isStep(row), status).toBe(true);
    expect(isStep({ ...row, started_at: null }), status).toBe(false);
  }
  // Queued: not started yet. Skipped or cancelled: may never have started.
  expect(isStep(stepOf("run_1", 1, { id: "stp_1", node_id: "a", status: "queued" }, at))).toBe(true);
  for (const status of ["skipped", "cancelled"] as const) expect(isStep({ ...stepOf("run_1", 1, { id: "stp_1", node_id: "a", status }, at), started_at: null }), status).toBe(true);
});
