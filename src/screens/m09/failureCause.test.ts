// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import type { RunEvent } from "../../api/runs";
import { causeKey, EXCEPTION_TYPE_MAX, exceptionTypeOf, failureCause, showsInTimeline, UNKNOWN_CAUSE_KEY } from "./failureCause";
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
  expect(cause).toEqual({ node: "fetch", code: "tool.http_error", step: "s1", exceptionType: null });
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
  expect(cause).toEqual({ node: "save", code: null, step: null, exceptionType: null });
});

test("nothing to say is null; a log line alone is not a cause", () => {
  expect(failureCause([ev("run.run.failed", { reason: "x" })])).toBeNull();
  expect(failureCause([ev("run.log.appended", { line: "secret-looking text" })])).toBeNull();
});

test("the run's own failure gives the code when no step did", () => {
  const cause = failureCause([ev("run.run.failed", { reason: "engine_failed", error: { code: "engine.llm_error", message: "provider said: key sk-123 rejected" } })]);
  expect(cause).toEqual({ node: null, code: "engine.llm_error", step: null, exceptionType: null });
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

// The exception type is a seam: only the structured `error.details.exception_type`, only a plain identifier.
test.each(["KeyError", "ValueError", "json.JSONDecodeError", "_Private", "a1_b2.C3", "X".repeat(EXCEPTION_TYPE_MAX)])("an exception type that is a plain identifier is kept: %s", (type) => {
  expect(exceptionTypeOf({ code: "step.code_error", details: { exception_type: type } })).toBe(type);
});

test.each([
  ["a sentence", "KeyError: 'city'"],
  ["a message with spaces", "this city was not found"],
  ["markup", "<b>KeyError</b>"],
  ["a path", "../etc/passwd"],
  ["a leading digit", "1Error"],
  ["a leading dot", ".KeyError"],
  ["a trailing dot", "KeyError."],
  ["two dots in a row", "a..b"],
  ["padding", " KeyError"],
  ["a newline", "KeyError\nTraceback"],
  ["too long", "X".repeat(EXCEPTION_TYPE_MAX + 1)],
  ["empty", ""],
  ["not ASCII", "ÉrrorType"],
  ["a number", 42],
  ["an object", { name: "KeyError" }],
  ["a list", ["KeyError"]],
  ["null", null],
])("an exception type that is not one is dropped, never trimmed into shape: %s", (_what, type) => {
  expect(exceptionTypeOf({ code: "step.code_error", details: { exception_type: type } })).toBeNull();
});

test("the exception type is read from details.exception_type and from nowhere else", () => {
  expect(exceptionTypeOf(undefined)).toBeNull();
  expect(exceptionTypeOf("step.code_error")).toBeNull();
  expect(exceptionTypeOf({ code: "step.code_error" })).toBeNull();
  expect(exceptionTypeOf({ code: "step.code_error", details: null })).toBeNull();
  expect(exceptionTypeOf({ code: "step.code_error", details: [] })).toBeNull();
  // Neither the message nor a field of the error itself is the type, whatever they look like.
  expect(exceptionTypeOf({ code: "step.code_error", message: "KeyError", exception_type: "KeyError", type: "KeyError", details: { type: "KeyError", reason: "KeyError" } })).toBeNull();
});

test("a code step's failure carries its step and the exception type from the structured field, never from text", () => {
  const events = (error: Record<string, unknown>) => [
    ev("run.step.started", { step_id: "s1", node_id: "price" }),
    ev("run.log.appended", { step_id: "s1", line: "Traceback (most recent call last):\n  File \"<code node>\", line 3\nKeyError: 'city'\n" }),
    ev("run.step.failed", { step_id: "s1", error }),
    ev("run.run.failed", { reason: "step_failed" }),
  ];
  // With the field: the type, the step and the node.
  expect(failureCause(events({ code: "step.code_error", message: "KeyError: 'city'", details: { exception_type: "KeyError" } }))).toEqual({ node: "price", code: "step.code_error", step: "s1", exceptionType: "KeyError" });
  // Without it, the traceback and the message are not parsed: no type.
  expect(failureCause(events({ code: "step.code_error", message: "KeyError: 'city'" }))?.exceptionType).toBeNull();
  // An invalid one is dropped.
  expect(failureCause(events({ code: "step.code_error", details: { exception_type: "KeyError: 'city'" } }))?.exceptionType).toBeNull();
  // Only a code step's own error has one.
  expect(failureCause(events({ code: "step.tool_error", details: { exception_type: "KeyError" } }))?.exceptionType).toBeNull();
});

test("a failure shows in the timeline only for a code step at a step the events name", () => {
  const step = (code: string, id: string | undefined) => failureCause([ev("run.step.started", { step_id: "s1", node_id: "n" }), ev("run.step.failed", { ...(id ? { step_id: id } : {}), node_id: "n", error: { code } })]);
  expect(showsInTimeline(step("step.code_error", "s1"))).toBe(true);
  expect(showsInTimeline(step("step.timeout", "s1"))).toBe(false);
  expect(showsInTimeline(step("step.code_error", undefined))).toBe(false);
  expect(showsInTimeline(null)).toBe(false);
  // A step that failed and will be retried is not the failure.
  expect(showsInTimeline(failureCause([ev("run.step.failed", { step_id: "s1", node_id: "n", error: { code: "step.code_error" }, will_retry: true })]))).toBe(false);
});

test("a code step only the run's failure names, with no failure row of its own, offers no link to the timeline", () => {
  const cause = failureCause([
    ev("run.step.started", { step_id: "s1", node_id: "price" }),
    ev("run.run.failed", { reason: "step_failed", failed_step: "s1", error: { code: "step.code_error" } }),
  ]);
  expect(cause).toEqual({ node: "price", code: "step.code_error", step: null, exceptionType: null });
  expect(showsInTimeline(cause)).toBe(false);
});

test("a step the run's failure names that has a failure row (a retried one) keeps its link", () => {
  const cause = failureCause([
    ev("run.step.started", { step_id: "s1", node_id: "price" }),
    ev("run.step.failed", { step_id: "s1", error: { code: "step.code_error" }, will_retry: true }),
    ev("run.run.failed", { reason: "step_failed", failed_step: "s1", error: { code: "step.code_error" } }),
  ]);
  expect(cause?.step).toBe("s1");
  expect(showsInTimeline(cause)).toBe(true);
});
