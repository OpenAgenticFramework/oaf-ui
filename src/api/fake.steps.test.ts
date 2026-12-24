// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The fake's `listRunSteps` rows have the real `Step` shape (oaf-api's document, `Step` in `schema.d.ts`; M09
 * section 2 *Models*, OpenAgenticFramework docs/architecture/contracts/M09-orchestrator.md): `id`, `run_id`,
 * `seq`, a node's items under `outputs.<port>` as `{count, items}`, and nothing else. Review #283 P1-A: the fake
 * planted an `output` the service never sends, so the run page's links passed every test and never showed on live
 * data. A row of another shape now fails here and in any test or harness run that lists it.
 */
import { expect, expectTypeOf, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
import { isStep, takeShapeFailures, type Step } from "./fake.steps";
import { lineRows, lineScript, plantE1Run } from "./fake.workflowRuns";
import { plantIntakeRun } from "./fake.workflowSamples";
import { SessionHolder } from "./session";

async function clientOf(fake: FakeApi) {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  return createApiClient(fake.baseUrl, session);
}

async function listed(fake: FakeApi, runId: string): Promise<unknown[]> {
  const client = await clientOf(fake);
  // Reading the run plays its script to the end, so every step it has started is listed.
  for (let i = 0; i < 20; i++) await client.GET("/v1/runs/{run_id}/events", { params: { path: { run_id: runId } } });
  const { data } = await client.GET("/v1/runs/{run_id}/steps", { params: { path: { run_id: runId } } });
  return (data?.items ?? []) as unknown[];
}

const LINE = ["intake", "triage", "notify"];

test("every step row the fake lists has exactly the real Step's fields, its items under outputs.<port>", async () => {
  const fake = new FakeApi();
  const e1 = plantE1Run(fake, { advance: true }).runId;
  const summary = plantE1Run(fake, { advance: true, summaryOnly: true }).runId;
  const intake = plantIntakeRun(fake, fake.workflows.draft("Leads").id, [{ name: "Ana" }]);
  const line = fake.plantWorkflowRun({ workflowId: fake.workflows.draft("Line").id, version: 1, script: lineScript(LINE, { to: 2, end: "failed" }), steps: lineRows(LINE, { to: 2, failed: true }), advance: true });
  for (const runId of [e1, summary, intake, line]) {
    const rows = await listed(fake, runId);
    expect(rows.length, runId).toBeGreaterThan(0);
    for (const row of rows) {
      expect(isStep(row), JSON.stringify(row)).toBe(true);
      expect(row).not.toHaveProperty("output");
      expect(row).not.toHaveProperty("input");
      expect(row).not.toHaveProperty("step_id");
    }
    const seqs = rows.map((r) => (r as Step).seq);
    expect(seqs, "seq strictly increasing from 1").toEqual(seqs.map((_, i) => i + 1));
  }
  // The agent step's item as the service sends it: `{count, items}` under its port.
  const triage = (await listed(fake, e1)).filter((r) => (r as Step).node_id === "triage" && (r as Step).status === "succeeded" && (r as Step).item_index !== null) as Step[];
  expect(triage[0].outputs).toEqual({ main: { count: 1, items: [{ answer: "urgent", data: { priority: "high" }, files: [], run: null }] } });
  // A summary-only run keeps no items: `outputs` is null.
  for (const row of (await listed(fake, summary)) as Step[]) expect(row.outputs).toBeNull();
});

test("a row planted in the old shape is refused when listed, not passed on to the screen", async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  const rows = fake.runSteps.get(runId)!;
  (rows[0] as unknown as Record<string, unknown>).output = [{ subject: "Refund now" }];
  // The client reports it as a network failure, the fake's error kept as its cause.
  const failure = await listed(fake, runId).then(
    () => null,
    (e: unknown) => e as { cause?: unknown },
  );
  expect(String((failure?.cause as Error | undefined)?.message)).toMatch(/this row is not a Step/);
  // Recorded too, and taken here: left, the test setup would fail this test (review #284 P2-B).
  expect(takeShapeFailures()).toHaveLength(1);
});

test("isStep checks the fields and their types, not only their names", () => {
  const row: Step = {
    id: "stp_1", run_id: "run_1", seq: 1, node_id: "intake", parent_step_id: null, item_index: null, attempt: 1,
    status: "succeeded", node_finished: true, port: null, outputs: { main: { count: 1, items: [{ a: 1 }] } },
    skip_reason: null, started_at: "2026-12-24T10:00:00Z", ended_at: "2026-12-24T10:00:01Z",
  };
  expect(isStep(row)).toBe(true);
  expect(isStep({ ...row, outputs: null })).toBe(true);
  expect(isStep({ ...row, outputs: { main: { count: 900, items: { kind: "items_ref", file_id: "fil_1", count: 900, size_bytes: 5 } } } })).toBe(true);
  expect(isStep({ ...row, output: [{ a: 1 }] })).toBe(false);
  expect(isStep({ ...row, outputs: { main: [{ a: 1 }] } })).toBe(false);
  expect(isStep({ ...row, seq: "1" })).toBe(false);
  expect(isStep({ ...row, status: "done" })).toBe(false);
  const noSeq: Record<string, unknown> = { ...row };
  delete noSeq.seq;
  expect(isStep(noSeq)).toBe(false);
});

test("the fake's rows are typed as the pinned document's Step", () => {
  expectTypeOf(new FakeApi().runSteps.get("run_1")).toEqualTypeOf<Step[] | undefined>();
});
