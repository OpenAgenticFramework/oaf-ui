// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import type { Run, RunEvent } from "../../api/runs";
import { milestoneDuration, milestonesOf } from "./runSteps";

let seq = 0;
function ev(type: string, payload: Record<string, unknown> = {}, second = seq): RunEvent {
  seq += 1;
  return {
    id: `evt_${seq}`,
    run_id: "run_1",
    seq,
    epoch: 1,
    type,
    time: new Date(Date.UTC(2026, 11, 12, 10, 0, second)).toISOString(),
    actor: { kind: "system", id: "m09" },
    tenant_id: null,
    scope: "tenant",
    payload,
    schema_version: 1,
  } as RunEvent;
}

function run(status: Run["status"], ended: string | null = "2026-12-12T10:00:30.000Z"): Run {
  return { id: "run_1", status, started_at: "2026-12-12T10:00:00.000Z", ended_at: status === "running" || status === "waiting" ? null : ended, limit_hit: null } as unknown as Run;
}

const shape = (r: Run, events: RunEvent[]) => milestonesOf(r, events).map((m) => `${m.kind}${m.toolId ? `:${m.toolId}` : ""}${m.count > 1 ? `x${m.count}` : ""}/${m.state}`);

test("a run reads as Preparing · Thinking · Used tool · Answered, internal events left out", () => {
  seq = 0;
  const events = [
    ev("run.run.queued", {}, 0),
    ev("run.run.started", { box_id: "box_1" }, 1),
    ev("run.engine.started", {}, 1),
    ev("run.llm_call.completed", { requested_model: "m" }, 3),
    ev("run.llm_call.completed", { requested_model: "m" }, 4),
    ev("run.tool_call.completed", { tool_id: "web_search" }, 6),
    ev("run.tool_call.completed", { tool_id: "web_search" }, 8),
    ev("run.tool_call.completed", { tool_id: "web_search", error: { code: "tool.x" } }, 9),
    ev("run.log.appended", { line: "noise" }, 9),
    ev("run.output.produced", { answer: "hi" }, 12),
    ev("run.engine.finished", {}, 12),
    ev("run.run.succeeded", {}, 13),
  ];
  expect(shape(run("succeeded"), events)).toEqual(["preparing/done", "thinkingx2/done", "tool:web_searchx3/done", "answered/done"]);
  const [preparing, thinking, tool] = milestonesOf(run("succeeded"), events);
  expect(tool.failures).toBe(1);
  // Each step lasts until the next begins.
  expect(milestoneDuration(preparing)).toBe(3000);
  expect(milestoneDuration(thinking)).toBe(3000);
});

test("a run still going is on its latest step; a model call out is Thinking now", () => {
  seq = 0;
  const events = [ev("run.run.queued", {}, 0), ev("run.run.started", {}, 1), ev("run.llm_call.started", {}, 2)];
  expect(shape(run("running"), events)).toEqual(["preparing/done", "thinking/current"]);
  expect(shape(run("running"), events.slice(0, 2))).toEqual(["preparing/current"]);
  // A current step has no duration yet.
  expect(milestonesOf(run("running"), events).map(milestoneDuration)).toEqual([2000, null]);
});

test("a failed run stops on its last step; a cancelled one ends with Cancelled", () => {
  seq = 0;
  const events = [ev("run.run.queued", {}, 0), ev("run.llm_call.completed", {}, 2), ev("run.run.failed", { reason: "provider.unreachable" }, 3)];
  expect(shape(run("failed"), events)).toEqual(["preparing/done", "thinking/failed"]);
  expect(shape(run("failed"), events.slice(0, 1))).toEqual(["preparing/failed"]);
  expect(shape(run("cancelled"), events)).toEqual(["preparing/done", "thinking/done", "cancelled/stopped"]);
});

test("a waiting run: the open approval is current, else it Needs you", () => {
  seq = 0;
  const asked = [ev("run.run.queued", {}, 0), ev("run.pending_action.created", { pending_action_id: "pact_1" }, 1)];
  expect(shape(run("waiting"), asked)).toEqual(["preparing/done", "approval/current"]);
  expect(shape(run("waiting"), asked.slice(0, 1))).toEqual(["preparing/done", "waiting/current"]);
});

test("nothing before the run is read", () => {
  expect(milestonesOf(undefined, [])).toEqual([]);
});

test("durations are said short: tenths under ten seconds, then seconds, minutes, hours", async () => {
  const { shortDuration } = await import("./runSteps");
  expect(shortDuration(1234, "en")).toBe("1.2 sec");
  expect(shortDuration(18_400, "en")).toBe("18 sec");
  expect(shortDuration(210_000, "en")).toBe("3.5 min");
  expect(shortDuration(2 * 3600_000, "en")).toBe("2 hr");
  expect(shortDuration(-5, "en")).toBe("0 sec");
});

test("preparing starts when the run started, so it is never longer than the run (oaf-ui#142, A9)", () => {
  seq = 0;
  // Queued 2 s before it started: the queue is not part of Preparing, nor of the header's total.
  const events = [ev("run.run.queued", {}, 0), ev("run.run.started", {}, 2), ev("run.llm_call.started", {}, 4), ev("run.llm_call.completed", {}, 6), ev("run.output.produced", { answer: "hi" }, 7), ev("run.run.succeeded", {}, 8)];
  const r = { ...run("succeeded", "2026-12-12T10:00:08.000Z"), started_at: "2026-12-12T10:00:02.000Z" } as Run;
  const [preparing] = milestonesOf(r, events);
  // From the start (2 s) to the model call's own start (4 s), not from the queue (0 s) and not to its end.
  expect(milestoneDuration(preparing)).toBe(2000);
  const total = Date.parse(r.ended_at!) - Date.parse(r.started_at!);
  const sum = milestonesOf(r, events).reduce((all, m) => all + (milestoneDuration(m) ?? 0), 0);
  expect(sum).toBeLessThanOrEqual(total);
});

test("an answer in while the status still says running ends the steps at Answered (oaf-ui#142, A9)", () => {
  seq = 0;
  // The answer's event came before its model call's end and before the run's status caught up.
  const events = [ev("run.run.queued", {}, 0), ev("run.run.started", {}, 1), ev("run.llm_call.started", {}, 2), ev("run.output.produced", { answer: "hi" }, 5)];
  expect(shape(run("running"), events)).toEqual(["preparing/done", "thinking/done", "answered/done"]);
});

test("a model call counts from its own start: the wait is Thinking's, not Preparing's or the previous tool's", () => {
  seq = 0;
  const events = [
    ev("run.run.queued", {}, 0),
    ev("run.run.started", {}, 1),
    ev("run.llm_call.started", {}, 5),
    ev("run.llm_call.completed", { requested_model: "m" }, 8),
    ev("run.tool_call.completed", { tool_id: "files.list" }, 9),
    ev("run.llm_call.started", {}, 10),
    ev("run.llm_call.completed", { requested_model: "m" }, 40),
    ev("run.output.produced", { answer: "hi" }, 41),
    ev("run.run.succeeded", {}, 42),
  ];
  const [preparing, thinking, tool, again, answered] = milestonesOf(run("succeeded"), events);
  expect([preparing.kind, thinking.kind, tool.kind, again.kind, answered.kind]).toEqual(["preparing", "thinking", "tool", "thinking", "answered"]);
  expect(milestoneDuration(preparing)).toBe(5000);
  expect(milestoneDuration(thinking)).toBe(4000);
  expect(milestoneDuration(tool)).toBe(1000);
  expect(milestoneDuration(again)).toBe(31000);
});

test("a cancelled run is on no step: the one it was on stops turning and has its time", () => {
  seq = 0;
  const events = [ev("run.run.queued", {}, 0), ev("run.run.started", {}, 1), ev("run.llm_call.started", {}, 3), ev("run.run.cancel_requested", {}, 10), ev("run.run.cancelled", {}, 10)];
  const r = run("cancelled", "2026-12-12T10:00:10.000Z");
  expect(shape(r, events)).toEqual(["preparing/done", "thinking/done", "cancelled/stopped"]);
  expect(milestonesOf(r, events).map(milestoneDuration)).toEqual([3000, 7000, 0]);
});
