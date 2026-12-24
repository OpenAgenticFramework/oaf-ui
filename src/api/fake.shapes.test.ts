// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #284's open P2s on the fake's shapes (runs step 2f):
 *
 * 1. The `run.step.*` events in the real shape. M09's event table (OpenAgenticFramework
 *    docs/architecture/contracts/M09-orchestrator.md, `run.step.started` to `run.step.skipped`) names their fields; a
 *    `run.step.succeeded` `output` is the port's items as a list, as all 94 live events in review #284 were, not the
 *    fake's old `{main: [...]}`. They are checked as the rows are (`isStepEvent`).
 * 2. A shape-guard failure fails the test with the guard's message: the fake records it and the test setup's
 *    `afterEach` fails on it (`takeShapeFailures`), instead of the screen showing an error a test may pass through.
 * 3. An ended row with no items has `outputs: {}`, as the API sends it; `null` is a summary-only run's or a row that
 *    has not ended.
 * 4. An item row names its node row in `parent_step_id` (the kernel refuses an item row without one); the fake plants
 *    the node row, and a listing is checked across rows (`checkStepList`).
 */
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
import { checkStepList, isStep, isStepEvent, takeShapeFailures, type Step } from "./fake.steps";
import { lineRows, lineScript, plantE1Run, plantMultiItemRun } from "./fake.workflowRuns";
import { plantIntakeRun } from "./fake.workflowSamples";
import { SessionHolder } from "./session";

async function clientOf(fake: FakeApi) {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  return createApiClient(fake.baseUrl, session);
}

/** A run's events and step rows as the fake serves them, the run played to its end. */
async function served(fake: FakeApi, runId: string): Promise<{ events: { type: string; payload: Record<string, unknown> }[]; rows: Step[] }> {
  const client = await clientOf(fake);
  const events: { type: string; payload: Record<string, unknown> }[] = [];
  for (let i = 0; i < 20; i++) {
    const { data } = await client.GET("/v1/runs/{run_id}/events", { params: { path: { run_id: runId } } });
    for (const e of (data?.items ?? []) as { id: string; type: string; payload: Record<string, unknown> }[]) if (!events.some((x) => (x as { id?: string }).id === e.id)) events.push(e);
  }
  const { data } = await client.GET("/v1/runs/{run_id}/steps", { params: { path: { run_id: runId } } });
  return { events, rows: (data?.items ?? []) as Step[] };
}

function plantAll(fake: FakeApi): string[] {
  const line = ["intake", "triage", "notify"];
  return [
    plantE1Run(fake, { advance: true }).runId,
    plantE1Run(fake, { advance: true, summaryOnly: true }).runId,
    plantIntakeRun(fake, fake.workflows.draft("Leads").id, [{ name: "Ana" }]),
    fake.plantWorkflowRun({ workflowId: fake.workflows.draft("Line").id, version: 1, script: lineScript(line, { to: 2, end: "failed" }), steps: lineRows(line, { to: 2, failed: true }), advance: true }),
    plantMultiItemRun(fake, 2, "Batch intake").runId,
  ];
}

test("every run.step.* event the fake sends has the contract's fields, a succeeded step's output its items as a list (review #284 P2-A)", async () => {
  const fake = new FakeApi();
  for (const runId of plantAll(fake)) {
    const { events } = await served(fake, runId);
    const steps = events.filter((e) => e.type.startsWith("run.step."));
    expect(steps.length, runId).toBeGreaterThan(0);
    for (const e of steps) expect(isStepEvent(e), JSON.stringify(e)).toBe(true);
    for (const e of steps.filter((s) => s.type === "run.step.succeeded" && s.payload.output !== undefined && s.payload.output !== null))
      expect(Array.isArray(e.payload.output) || (e.payload.output as { kind?: unknown }).kind === "items_ref", JSON.stringify(e)).toBe(true);
  }
  expect(takeShapeFailures()).toEqual([]);
});

test("isStepEvent refuses the fake's old shapes and missing fields", () => {
  const ok = { type: "run.step.succeeded", payload: { step_id: "stp_1", output: [{ a: 1 }], duration_ms: 3 } };
  expect(isStepEvent(ok)).toBe(true);
  expect(isStepEvent({ ...ok, payload: { ...ok.payload, output: { main: [{ a: 1 }] } } })).toBe(false);
  expect(isStepEvent({ ...ok, payload: { ...ok.payload, output: { kind: "items_ref", file_id: "fil_1", count: 9, size_bytes: 5 } } })).toBe(true);
  expect(isStepEvent({ ...ok, payload: { output: [] } })).toBe(false);
  expect(isStepEvent({ type: "run.step.started", payload: { step_id: "stp_1", node_id: "a", attempt: 1 } })).toBe(true);
  expect(isStepEvent({ type: "run.step.started", payload: { step_id: "stp_1", node_id: "a" } })).toBe(false);
  expect(isStepEvent({ type: "run.step.failed", payload: { step_id: "stp_1", error: { code: "step.timeout" }, will_retry: false } })).toBe(true);
  expect(isStepEvent({ type: "run.step.failed", payload: { step_id: "stp_1", error: { code: "step.timeout" } } })).toBe(false);
  expect(isStepEvent({ type: "run.step.skipped", payload: { step_id: "stp_1", node_id: "a", reason: "branch_not_taken" } })).toBe(true);
  expect(isStepEvent({ type: "run.step.skipped", payload: { step_id: "stp_1", node_id: "a", reason: "bored" } })).toBe(false);
});

test("isStepEvent accepts the run.step.* events as the orchestrator sends them, with the fields M09's table leaves out", () => {
  // oaf-orchestrator interpreter.py `_started`, `_emit`, `report`, `_fail_at`, `_fail_loop`, `_park`; the keys every live
  // event on the dev instance had (review #285).
  const ref = { kind: "items_ref", file_id: "fil_1", count: 9, size_bytes: 5 };
  const live = [
    { type: "run.step.started", payload: { step_id: "stp_1", node_id: "a", attempt: 1, input: [{ a: 1 }] } },
    { type: "run.step.started", payload: { step_id: "stp_1", node_id: "a", attempt: 1, input: [], input_ref: ref } },
    { type: "run.step.succeeded", payload: { step_id: "stp_1", node_id: "a", attempt: 1, output: [{ a: 1 }] } },
    { type: "run.step.succeeded", payload: { step_id: "stp_1", node_id: "a", attempt: 2, output: [{ a: 1 }], port: "main" } },
    { type: "run.step.succeeded", payload: { step_id: "stp_1", node_id: "a", attempt: 1, output: [], output_refs: { main: ref } } },
    { type: "run.step.failed", payload: { step_id: "stp_1", node_id: "a", attempt: 1, error: { code: "step.timeout", message: "late" }, will_retry: true } },
    { type: "run.step.failed", payload: { step_id: "stp_1", attempt: 2, error: { code: "step.timeout" }, will_retry: false } },
    { type: "run.step.failed", payload: { step_id: null, error: { code: "loop.too_many" }, will_retry: false } },
    { type: "run.step.waiting", payload: { step_id: "stp_1", node_id: "a", kind: "children" } },
  ];
  for (const e of live) expect(isStepEvent(e), JSON.stringify(e)).toBe(true);
  expect(isStepEvent({ type: "run.step.waiting", payload: { step_id: "stp_1", node_id: "a" } })).toBe(false);
  expect(isStepEvent({ type: "run.step.succeeded", payload: { step_id: "stp_1", output: [], output_refs: { main: [] } } })).toBe(false);
  expect(isStepEvent({ type: "run.step.succeeded", payload: { step_id: "stp_1", output: [], port: 3 } })).toBe(false);
});

test("a shape-guard failure is recorded, so the test setup fails the test with the guard's message (review #284 P2-B)", async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  (fake.runSteps.get(runId)![0] as unknown as Record<string, unknown>).output = [{ subject: "Refund now" }];
  await served(fake, runId).catch(() => null);
  const failures = takeShapeFailures();
  expect(failures.length).toBeGreaterThan(0);
  expect(failures[0]).toMatch(/this row is not a Step/);
  // Taken: the test setup's afterEach sees none left, so this test passes.
  expect(takeShapeFailures()).toEqual([]);
});

test("an ended row with no items has outputs {}, as the API sends it; null only on a summary-only run (review #284 P2-C)", async () => {
  const fake = new FakeApi();
  const [e1, summary] = plantAll(fake);
  const rows = (await served(fake, e1)).rows;
  const failed = rows.find((r) => r.node_id === "triage" && r.status === "failed")!;
  expect(failed.outputs).toEqual({});
  for (const row of (await served(fake, summary)).rows) expect(row.outputs).toBeNull();
  // A row that has not ended keeps no outputs; one that has, keeps a map.
  const base = rows[0];
  expect(isStep({ ...base, status: "running", ended_at: null, outputs: {} })).toBe(false);
  expect(isStep({ ...base, status: "running", ended_at: null, outputs: null })).toBe(true);
});

test("every item row names its node row, listed before it; a node row names none (review #284 P2-C)", async () => {
  const fake = new FakeApi();
  for (const runId of plantAll(fake)) {
    const { rows } = await served(fake, runId);
    expect(checkStepList(rows), runId).toEqual([]);
    for (const item of rows.filter((r) => r.item_index !== null)) {
      const node = rows.find((r) => r.id === item.parent_step_id);
      expect(node, JSON.stringify(item)).toBeDefined();
      expect(node!.item_index).toBeNull();
      expect(node!.node_id).toBe(item.node_id);
      expect(node!.seq).toBeLessThan(item.seq);
      expect(item.node_finished).toBe(false);
    }
  }
  const row = (await served(fake, plantAll(fake)[0])).rows.find((r) => r.item_index !== null)!;
  expect(isStep({ ...row, parent_step_id: null })).toBe(false);
  expect(checkStepList([{ ...row, parent_step_id: "stp_nowhere" }])).toHaveLength(1);
});
