// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import type { RunEvent } from "../../api/runs";
import { causeKey, failureCause, UNKNOWN_CAUSE_KEY } from "./failureCause";
import en from "../../i18n/en.json";

let seq = 0;
const ev = (type: string, payload: Record<string, unknown> = {}): RunEvent => ({ id: `e${++seq}`, type, time: "2026-11-28T10:00:00Z", payload }) as unknown as RunEvent;

test("a failed step with no retry left names its node and its error code, never its message", () => {
  const cause = failureCause([
    ev("run.step.started", { step_id: "s1", node_id: "fetch" }),
    ev("run.step.failed", { step_id: "s1", error: { code: "step.timeout", message: "first" }, will_retry: true }),
    ev("run.step.started", { step_id: "s1", node_id: "fetch", attempt: 2 }),
    ev("run.log.appended", { line: "a log line" }),
    ev("run.step.failed", { step_id: "s1", error: { code: "tool.http_error", message: "HTTP 403 from the feed" } }),
    ev("run.run.failed", { reason: "step_failed" }),
  ]);
  expect(cause).toEqual({ node: "fetch", code: "tool.http_error" });
});

test("a box that stopped under a running step: that step, and no log line as the cause", () => {
  const cause = failureCause([
    ev("run.step.started", { step_id: "s1", node_id: "intake" }),
    ev("run.step.succeeded", { step_id: "s1" }),
    ev("run.step.started", { step_id: "s2", node_id: "save" }),
    ev("run.log.appended", { line: "oaf-box: stopping with exit 70: broker.request_form_refused" }),
    ev("run.box.exited", { reason: "exit 70" }),
    ev("run.run.failed", { reason: "box_exited" }),
  ]);
  expect(cause).toEqual({ node: "save", code: null });
});

test("nothing to say is null; a log line alone is not a cause", () => {
  expect(failureCause([ev("run.run.failed", { reason: "x" })])).toBeNull();
  expect(failureCause([ev("run.log.appended", { line: "secret-looking text" })])).toBeNull();
});

test("the run's own failure gives the code when no step did", () => {
  const cause = failureCause([ev("run.run.failed", { reason: "engine_failed", error: { code: "engine.llm_error", message: "provider said: key sk-123 rejected" } })]);
  expect(cause).toEqual({ node: null, code: "engine.llm_error" });
});

const exists = (key: string) => key.split(".").reduce<unknown>((at, part) => (at && typeof at === "object" ? (at as Record<string, unknown>)[part] : undefined), en) !== undefined;
test.each([
  ["engine.llm_error", "errors.engine.llm_error"],
  ["step.code_error", "errors.step.code_error"],
  ["agent_not_pinned", "runs.failure.reason.agent_not_pinned"],
  ["engine.something_new", UNKNOWN_CAUSE_KEY],
  ["made up words", UNKNOWN_CAUSE_KEY],
])("a code reads through the catalogue: %s", (code, key) => {
  expect(causeKey(code, exists)).toBe(key);
  expect(exists(key)).toBe(true);
});

test("a run whose step failed with a code leads with that, not with an unknown code (oaf-ui#142, A3)", async () => {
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
