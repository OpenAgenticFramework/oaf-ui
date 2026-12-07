// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A test nobody was asked about reads "Ran a test" in the builder's log (OpenAgenticFramework#643):
 * a rule approved the request (a first build's test, #597), so no card was involved.
 */
import { expect, test } from "vitest";
import type { RunEvent } from "../../api/runs";
import { withoutCardlessAsks } from "./BuilderLog";

let seq = 0;
function call(tool: string, operation: string, input: Record<string, unknown>, result: unknown): RunEvent {
  seq += 1;
  return { id: `ev_${seq}`, seq, type: "run.tool_call.completed", payload: { tool_id: tool, input, output: { operation, result } } } as unknown as RunEvent;
}

const asked = (id: string) => call("agents.request_test_run", "createPendingAction", { agent_id: "agt_1" }, { pending_action_id: id });
const checked = (id: string) => call("agents.request_test_run", "getPendingAction", { action_id: id }, { status: "approved" });
const ran = (id: string) => call("agents.request_test_run", "startAgentTestRun", { agent_id: "agt_1", action_id: id }, { run_id: "run_1" });
const tools = (lines: RunEvent[]) => lines.map((e) => (e.payload as { tool_id: string }).tool_id);

test("a test a rule approved is one 'Ran a test' line; one a person approved keeps its three", () => {
  const edit = call("agents.update_draft", "updateAgentDraft", {}, {});
  const byRule = new Map([["pact_rule", "first_build"]]);
  expect(tools(withoutCardlessAsks([edit, asked("pact_rule"), checked("pact_rule"), ran("pact_rule")], byRule))).toEqual(["agents.update_draft", "ran_test"]);
  // A person's card: every step stays as it was.
  expect(tools(withoutCardlessAsks([asked("pact_card"), checked("pact_card"), ran("pact_card")], byRule))).toEqual([
    "agents.request_test_run",
    "agents.request_test_run",
    "agents.request_test_run",
  ]);
  // Nothing approved by a rule: the lines are the lines.
  expect(withoutCardlessAsks([asked("pact_rule")], new Map())).toHaveLength(1);
});

test("the step-named tools of a confirmed call read the same way", () => {
  const byRule = new Map([["pact_w", "first_build"]]);
  const lines = [
    call("workflows.request_test_run", "createPendingAction", { workflow_id: "wf_1" }, { pending_action_id: "pact_w" }),
    call("workflows.request_test_run.status", "getPendingAction", { action_id: "pact_w" }, {}),
    call("workflows.request_test_run.confirmed", "startWorkflowTestRun", { workflow_id: "wf_1", approved_action_id: "pact_w" }, {}),
  ];
  expect(tools(withoutCardlessAsks(lines, byRule))).toEqual(["ran_test"]);
});
