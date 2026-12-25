// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Runs step 2j: the fakes park an approval step as the service does (oaf-orchestrator `interpreter/human.py` parks it
 * with `kind: "pending_action"`, `interpreter.py` `_park` writes `run.step.waiting`), before the run's own
 * `run.run.waiting` (`wait_kind: "pending_action"`); and the shape guard takes a step wait's `kind` only from the four
 * the service has (`frontier.py`: `children`, `timer`, `event`, `pending_action`).
 */
import { expect, test } from "vitest";
import { isStepEvent } from "./fake.steps";
import { e1Script, lineScript } from "./fake.workflowRuns";

const wait = (kind: unknown) => ({ type: "run.step.waiting", payload: { step_id: "stp_1", node_id: "sign_off", kind } });

test("the shape guard takes the four step wait kinds and refuses any other", () => {
  for (const kind of ["children", "timer", "event", "pending_action"]) expect(isStepEvent(wait(kind)), kind).toBe(true);
  for (const kind of ["", "quorum", "child", "input", "constructor", 3, null]) expect(isStepEvent(wait(kind)), String(kind)).toBe(false);
});

/** The step wait and the run wait of a script's last entry, in order. */
function waits(script: ReturnType<typeof e1Script>) {
  return script.at(-1)!.events.filter((e) => e.type === "run.step.waiting" || e.type === "run.run.waiting");
}

test("E1's approval step waits for a person before the run does", () => {
  const head = e1Script("pact_1", "waiting");
  expect(head.at(-1)!.status).toBe("waiting");
  expect(waits(head)).toEqual([
    { type: "run.step.waiting", payload: { step_id: "stp_sign_off", node_id: "sign_off", kind: "pending_action" } },
    { type: "run.run.waiting", payload: { wait_kind: "pending_action", pending_action_id: "pact_1" } },
  ]);
});

test("a line of steps that ends at a person waits on its last step first", () => {
  const script = lineScript(["a", "b", "c"], { to: 2, end: "waiting", waitingOn: "pact_2" });
  const [step, run] = waits(script);
  expect(step).toMatchObject({ type: "run.step.waiting", payload: { node_id: "c", kind: "pending_action" } });
  expect(run).toEqual({ type: "run.run.waiting", payload: { wait_kind: "pending_action", pending_action_id: "pact_2" } });
  expect(isStepEvent(step)).toBe(true);
});
