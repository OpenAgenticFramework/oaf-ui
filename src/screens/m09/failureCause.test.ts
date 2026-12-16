// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import type { RunEvent } from "../../api/runs";
import { failureCause, MAX_CAUSE_CHARS } from "./failureCause";

let seq = 0;
const ev = (type: string, payload: Record<string, unknown> = {}): RunEvent => ({ id: `e${++seq}`, type, time: "2026-11-28T10:00:00Z", payload }) as unknown as RunEvent;

test("a failed step with no retry left names its node and its own error message", () => {
  const cause = failureCause([
    ev("run.step.started", { step_id: "s1", node_id: "fetch" }),
    ev("run.step.failed", { step_id: "s1", error: { code: "step.timeout", message: "first" }, will_retry: true }),
    ev("run.step.started", { step_id: "s1", node_id: "fetch", attempt: 2 }),
    ev("run.log.appended", { line: "a log line" }),
    ev("run.step.failed", { step_id: "s1", error: { code: "tool.http_error", message: "HTTP 403 from the feed" } }),
    ev("run.run.failed", { reason: "step_failed" }),
  ]);
  expect(cause).toEqual({ node: "fetch", code: "tool.http_error", text: "HTTP 403 from the feed" });
});

test("a box that stopped under a running step: that step, and the last log line", () => {
  const cause = failureCause([
    ev("run.step.started", { step_id: "s1", node_id: "intake" }),
    ev("run.step.succeeded", { step_id: "s1" }),
    ev("run.step.started", { step_id: "s2", node_id: "save" }),
    ev("run.log.appended", { line: "oaf-box: stopping with exit 70: broker.request_form_refused" }),
    ev("run.box.exited", { reason: "exit 70" }),
    ev("run.run.failed", { reason: "box_exited" }),
  ]);
  expect(cause).toEqual({ node: "save", code: null, text: "oaf-box: stopping with exit 70: broker.request_form_refused" });
});

test("nothing to say is null, and long words are capped", () => {
  expect(failureCause([ev("run.run.failed", { reason: "x" })])).toBeNull();
  const cause = failureCause([ev("run.log.appended", { line: "x".repeat(MAX_CAUSE_CHARS + 50) })]);
  expect(cause!.text!.length).toBe(MAX_CAUSE_CHARS + 1);
});

const FRAMES = 'Traceback (most recent call last):\n  File "<code node>", line 26, in run\n    value = run(x)\n            ^^^^^^\n';
test.each([
  ["ValueError: this city was not found: Nowhere\n", "this city was not found: Nowhere"],
  ["KeyError: 'price'\n", "KeyError: 'price'"],
  ["", "The code in this step raised an error."],
])("a code step says what it raised: %j", (end, text) => {
  const cause = failureCause([
    ev("run.step.started", { step_id: "s1", node_id: "pages" }),
    ev("run.log.appended", { step_id: "s0", line: "another step's" }),
    ev("run.log.appended", { step_id: "s1", line: FRAMES + end }),
    ev("run.step.failed", { step_id: "s1", error: { code: "step.code_error", message: "The code in this step raised an error." } }),
    ev("run.run.failed", { reason: "step_failed" }),
  ]);
  expect(cause).toEqual({ node: "pages", code: "step.code_error", text });
});

test("a run whose step failed and said why leads with that, not with an unknown code (oaf-ui#142, A3)", async () => {
  const { failureOf, STEP_FAILED } = await import("./runStatus");
  const run = { id: "run_1", status: "failed", status_reason: "step_failed", limit_hit: null } as never;
  const events = [
    ev("run.step.started", { step_id: "s1", node_id: "read" }),
    ev("run.step.failed", { step_id: "s1", error: { code: "step.agent_not_published", message: "The agent this step calls has no published version this run can use." } }),
    ev("run.run.failed", { reason: "step_failed" }),
  ];
  const failure = failureOf(run, events)!;
  expect(failure.error.code).toBe(STEP_FAILED);
  expect(failure.error.message_key).toBe("runs.failure.step_failed");
  expect(failure.error.request_id).toBe("run_1");
  // A box that stopped keeps its own code; so does a step that failed without a word.
  expect(failureOf({ ...(run as object), status_reason: "box_exited" } as never, events)!.error.code).toBe("box_exited");
  expect(failureOf(run, [ev("run.run.failed", { reason: "step_failed" })])!.error.code).toBe("step_failed");
});
