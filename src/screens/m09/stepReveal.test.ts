// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { renderHook, act } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { revealRowOf, stepOf, timelineHref, useStepReveal } from "./stepReveal";

const ev = (id: string, type: string, payload: Record<string, unknown> = {}) => ({ id, type, payload });

afterEach(() => window.history.replaceState(null, "", "/"));

test("the link from another page is the run page's address with the step", () => {
  expect(timelineHref("run_1", "stp_a")).toBe("/runs/run_1?step=stp_a");
  expect(timelineHref("run/1", "a b&c")).toBe("/runs/run%2F1?step=a%20b%26c");
});

test("an event's step is the step_id its payload names", () => {
  expect(stepOf({ payload: { step_id: "s1" } })).toBe("s1");
  expect(stepOf({ payload: { step_id: "" } })).toBeNull();
  expect(stepOf({ payload: { step_id: 3 } })).toBeNull();
  expect(stepOf({ payload: {} })).toBeNull();
});

test("the row to show is the step's last failure, and none when it has not failed", () => {
  const events = [
    ev("e1", "run.step.started", { step_id: "s1" }),
    ev("e2", "run.step.started", { step_id: "s2" }),
    ev("e3", "run.log.appended", { step_id: "s1", line: "Traceback" }),
    ev("e4", "run.step.failed", { step_id: "s1", will_retry: true }),
    ev("e5", "run.step.failed", { step_id: "s1" }),
    ev("e6", "run.log.appended", { step_id: "s1", line: "after" }),
    ev("e7", "run.step.succeeded", { step_id: "s2" }),
  ];
  expect(revealRowOf(events, "s1")).toBe("e5");
  expect(revealRowOf(events, "s2")).toBeNull();
  expect(revealRowOf(events, "nope")).toBeNull();
  expect(revealRowOf([], "s1")).toBeNull();
  // Before the failure arrives there is nothing to scroll to; once it does, that row.
  expect(revealRowOf(events.slice(0, 3), "s1")).toBeNull();
});

test("the run page asks for a step from its address, and again at each press", () => {
  window.history.replaceState(null, "", "/runs/run_1?step=stp_a");
  const { result, rerender } = renderHook(({ id }) => useStepReveal(id), { initialProps: { id: "run_1" } });
  expect(result.current[0]).toEqual({ runId: "run_1", step: "stp_a", n: 1 });
  act(() => result.current[1]("stp_a"));
  expect(result.current[0]?.n).toBe(2);
  // A request made for one run does not carry over to another.
  rerender({ id: "run_2" });
  expect(result.current[0]).toBeNull();
});

test("no step in the address, no request until one is made", () => {
  const { result } = renderHook(() => useStepReveal("run_1"));
  expect(result.current[0]).toBeNull();
  act(() => result.current[1]("s9"));
  expect(result.current[0]).toEqual({ runId: "run_1", step: "s9", n: 1, pressed: true });
});
