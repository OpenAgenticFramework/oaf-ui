// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #286 P2: a fake agent step sends what a live one sends (runs step 2h).
 *
 * Every live agent step (20 of 20 runs read in reviews #285 and #286) also sends, around its `run.step.waiting`
 * (`kind: "children"`): `run.child.started` (`child_run_id`, `awaited`) before it; `run.run.waiting` (`wait_kind:
 * "child"`, naming the child) right after it, with the run `waiting` meanwhile; then `run.child.resolved` (the child's
 * end as its `outcome`) and `run.run.resumed` (`wait_kind: "child"`) before the step ends (oaf-orchestrator
 * `children.py`, `interpreter/store.py` `_waiting_event`, migration 0004f). The fakes sent only `run.step.waiting` and
 * kept the run `running`. Now they send all of it, and the guard (`checkAgentWaits`) refuses a stream that does not.
 */
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
import { checkAgentWaits, takeShapeFailures } from "./fake.steps";
import { e1Script, plantE1Run, plantLiveAgentStepRun, plantMultiItemRun, plantOneRowItemsRun } from "./fake.workflowRuns";
import { eventCursor, type RunEvent } from "./runs";
import { SessionHolder } from "./session";

type Ev = { type: string; payload: Record<string, unknown> };

async function client(fake: FakeApi) {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  return createApiClient(fake.baseUrl, session);
}

/** What a live agent step sends, step by step, read independently of the guard. */
function agentStepsOf(events: readonly Ev[]): { step: string; child: string }[] {
  const found: { step: string; child: string }[] = [];
  events.forEach((event, at) => {
    if (event.type !== "run.step.waiting" || event.payload.kind !== "children") return;
    const step = event.payload.step_id as string;
    const before = events.slice(0, at);
    expect(before.some((e) => e.type === "run.child.started" && typeof e.payload.child_run_id === "string" && e.payload.awaited === true)).toBe(true);
    const nextRun = events.slice(at + 1).find((e) => e.type.startsWith("run.run."));
    expect(nextRun?.type).toBe("run.run.waiting");
    expect(nextRun?.payload.wait_kind).toBe("child");
    expect(typeof nextRun?.payload.child_run_id).toBe("string");
    const end = events.findIndex((e, i) => i > at && (e.type === "run.step.succeeded" || e.type === "run.step.failed") && e.payload.step_id === step);
    expect(end).toBeGreaterThan(at);
    const between = events.slice(at + 1, end).map((e) => e.type);
    expect(between).toContain("run.child.resolved");
    expect(between.lastIndexOf("run.run.resumed")).toBeGreaterThan(between.indexOf("run.child.resolved"));
    found.push({ step, child: nextRun!.payload.child_run_id as string });
  });
  return found;
}

test("every fake agent step sends what a live one sends, in the live order", () => {
  const fake = new FakeApi();
  const e1 = plantE1Run(fake, { advance: true });
  // Triage waits twice: its first attempt timed out and was tried again.
  expect(agentStepsOf(fake.runs.get(e1.runId)!.events)).toHaveLength(2);
  for (const plant of [() => plantLiveAgentStepRun(fake, { items: 1 }), () => plantLiveAgentStepRun(fake, { items: 3 }), () => plantMultiItemRun(fake, 2), () => plantOneRowItemsRun(fake)]) {
    const { runId, children } = plant();
    const events = fake.runs.get(runId)!.events;
    expect(agentStepsOf(events).length).toBeGreaterThan(0);
    // Each agent run planted is the child the stream names: started, then resolved with its end.
    const started = events.filter((e) => e.type === "run.child.started").map((e) => e.payload.child_run_id);
    const resolved = events.filter((e) => e.type === "run.child.resolved").map((e) => e.payload.child_run_id);
    for (const child of children) {
      expect(started).toContain(child);
      expect(resolved).toContain(child);
    }
  }
  expect(takeShapeFailures()).toEqual([]);
});

test("a run waiting on its agent step's run reads waiting, and running again once resumed", async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake);
  const api = await client(fake);
  const read: RunEvent[] = [];
  const seen: string[] = [];
  for (let poll = 0; poll < 30; poll++) {
    const { data } = await api.GET("/v1/runs/{run_id}/events", { params: { path: { run_id: runId }, query: { after: read.length ? eventCursor(read.at(-1)!) : undefined, limit: 200 } } });
    read.push(...(data?.items ?? []));
    const run = (await api.GET("/v1/runs/{run_id}", { params: { path: { run_id: runId } } })).data!;
    const last = [...read].reverse().find((e) => e.type === "run.run.waiting" || e.type === "run.run.resumed");
    const onChild = last?.type === "run.run.waiting" && (last.payload as { wait_kind?: string }).wait_kind === "child";
    if (onChild) expect(run.status).toBe("waiting");
    seen.push(onChild ? `child/${run.status}` : run.status);
    if (run.status === "succeeded") break;
  }
  expect(seen).toContain("child/waiting");
  expect(seen.at(-1)).toBe("succeeded");
  // Between the two waits of triage's attempts and after them, the run works again.
  expect(seen.slice(seen.indexOf("child/waiting")).some((s) => s === "running")).toBe(true);
});

/** E1's agent step as the fakes sent it before: only `run.step.waiting`, the run left running. */
function oldShape(): Ev[] {
  return [
    { type: "run.run.started", payload: {} },
    { type: "run.step.started", payload: { step_id: "stp_a", node_id: "triage", attempt: 1 } },
    { type: "run.step.waiting", payload: { step_id: "stp_a", node_id: "triage", kind: "children" } },
    { type: "run.step.succeeded", payload: { step_id: "stp_a", node_id: "triage", attempt: 1, output: [] } },
  ];
}

/** The same step in the live order (review #286's live read, ids made up). */
function liveShape(): Ev[] {
  return [
    { type: "run.run.started", payload: {} },
    { type: "run.step.started", payload: { step_id: "stp_a", node_id: "triage", attempt: 1 } },
    { type: "run.child.started", payload: { run_id: "run_p", child_run_id: "run_c", awaited: true } },
    { type: "run.step.waiting", payload: { step_id: "stp_a", node_id: "triage", kind: "children" } },
    { type: "run.run.waiting", payload: { run_id: "run_p", wait_kind: "child", child_run_id: "run_c" } },
    { type: "run.child.resolved", payload: { run_id: "run_p", child_run_id: "run_c", outcome: "succeeded" } },
    { type: "run.run.starting", payload: { attempt: 2, fencing: 2 } },
    { type: "run.run.started", payload: {} },
    { type: "run.run.resumed", payload: { run_id: "run_p", wait_kind: "child" } },
    { type: "run.step.succeeded", payload: { step_id: "stp_a", node_id: "triage", attempt: 1, output: [] } },
  ];
}

test("the guard accepts the live order and refuses an agent step without its child's events", () => {
  expect(checkAgentWaits(liveShape(), "running")).toEqual([]);
  // Waiting on the child: the run reads waiting.
  expect(checkAgentWaits(liveShape().slice(0, 5), "waiting")).toEqual([]);
  expect(checkAgentWaits(liveShape().slice(0, 5), "running").join()).toMatch(/waiting/);
  expect(checkAgentWaits(oldShape(), "running").length).toBeGreaterThan(0);
  const without = (type: string) => liveShape().filter((e) => e.type !== type);
  for (const type of ["run.child.started", "run.run.waiting", "run.child.resolved", "run.run.resumed"]) expect(checkAgentWaits(without(type), "running"), type).not.toEqual([]);
  // A child wait names its child; a child's start says whether it is awaited; its end says how it ended.
  const odd = (type: string, payload: Record<string, unknown>) => liveShape().map((e) => (e.type === type ? { type, payload } : e));
  expect(checkAgentWaits(odd("run.run.waiting", { wait_kind: "child" }), "running")).not.toEqual([]);
  expect(checkAgentWaits(odd("run.child.started", { child_run_id: "run_c" }), "running")).not.toEqual([]);
  expect(checkAgentWaits(odd("run.child.resolved", { child_run_id: "run_c" }), "running")).not.toEqual([]);
});

test("reading a fake run whose agent step sends only its step's wait is refused", async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const script = e1Script("pact_none");
  // E1's triage as the fakes sent it before: the run's own wait and the child's events taken out, the run running.
  const old = script.map((entry) => ({
    status: entry.status === "waiting" && entry.events.some((e) => e.payload.wait_kind === "child") ? ("running" as const) : entry.status,
    events: entry.events.filter((e) => !e.type.startsWith("run.child.") && e.payload.wait_kind !== "child"),
  }));
  const runId = fake.plantWorkflowRun({ workflowId, version: 1, script: old, advance: true });
  takeShapeFailures();
  const api = await client(fake);
  // The read fails, and the refusal is recorded for the test or harness to fail on.
  const read = await api.GET("/v1/runs/{run_id}/events", { params: { path: { run_id: runId }, query: { limit: 200 } } }).catch(() => null);
  expect(read?.data).toBeUndefined();
  expect(takeShapeFailures().join()).toMatch(/checkAgentWaits\): step stp_triage waits on agent runs that were not started/);
});
