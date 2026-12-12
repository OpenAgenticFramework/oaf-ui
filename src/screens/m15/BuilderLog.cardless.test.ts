// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A test nobody was asked about reads "Ran a test" in the builder's log (OpenAgenticFramework#643):
 * a rule approved the request (a first build's test, #597), so no card was involved.
 *
 * The events are in the box's shape (oaf-ui#57): nothing on them names the operation, so the three
 * calls are told apart by their **path** — `/v1/pending-actions` for the ask, that path plus the
 * action's id for the status check, and `…/test-runs` for the call that starts the run.
 */
import { expect, test } from "vitest";
import type { RunEvent } from "../../api/runs";
import { logLinesOf, withoutCardlessAsks, type LogLine } from "./BuilderLog";

let seq = 0;
/** One call as the box reports it: a start carrying the request, a completion carrying the answer. */
function call(tool: string, request: Record<string, unknown>, output: unknown): RunEvent[] {
  return [
    { id: `ev_${++seq}`, seq, type: "run.tool_call.started", payload: { tool_id: tool, schema_version: 1, input: request, untrusted: false } },
    { id: `ev_${++seq}`, seq, type: "run.tool_call.completed", payload: { tool_id: tool, schema_version: 1, output, untrusted: false, error: null } },
  ] as unknown as RunEvent[];
}

/** `createPendingAction`: the body is the action it asks for, and the answer is the action, with its id. */
const asked = (id: string) => call("agents.request_test_run", { body: { kind: "assistant_change", subject: "Test Refunds" }, path: "/v1/pending-actions" }, { id, status: "open" });
/** `getPendingAction`: the id is in the path, and the answer is the action again. */
const checked = (id: string) => call("agents.request_test_run.status", { path: `/v1/pending-actions/${id}` }, { id, status: "approved" });
/** `startAgentTestRun`: the approval is used up in the body, and the path is the one that ran it. */
const ran = (id: string) => call("agents.request_test_run.confirmed", { body: { approved_action_id: id }, path: "/v1/agents/agt_1/test-runs" }, { outcome: "passed" });

const lines = (events: RunEvent[]) => logLinesOf(events);
const tools = (shown: LogLine[]) => shown.map((l) => (l.event.payload as { tool_id: string }).tool_id);

test("a test a rule approved is one 'Ran a test' line; one a person approved keeps its three", () => {
  const edit = call("agents.update_draft", { body: { prompt: "Be brief." }, path: "/v1/agents/agt_1" }, { revision: 2 });
  const byRule = new Map([["pact_rule", "first_build"]]);
  expect(tools(withoutCardlessAsks(lines([...edit, ...asked("pact_rule"), ...checked("pact_rule"), ...ran("pact_rule")]), byRule))).toEqual([
    "agents.update_draft",
    "ran_test",
  ]);
  // A person's card: every step stays as it was.
  expect(tools(withoutCardlessAsks(lines([...asked("pact_card"), ...checked("pact_card"), ...ran("pact_card")]), byRule))).toEqual([
    "agents.request_test_run",
    "agents.request_test_run.status",
    "agents.request_test_run.confirmed",
  ]);
  // Nothing approved by a rule: the lines are the lines.
  expect(withoutCardlessAsks(lines(asked("pact_rule")), new Map())).toHaveLength(1);
});

test("the step-named tools of a confirmed workflow test read the same way", () => {
  const byRule = new Map([["pact_w", "first_build"]]);
  const events = [
    ...call("workflows.request_test_run", { body: { kind: "assistant_change" }, path: "/v1/pending-actions" }, { id: "pact_w", status: "open" }),
    ...call("workflows.request_test_run.status", { path: "/v1/pending-actions/pact_w" }, { id: "pact_w", status: "approved" }),
    ...call("workflows.request_test_run.confirmed", { body: { approved_action_id: "pact_w" }, path: "/v1/workflows/wf_1/test-runs" }, { outcome: "passed" }),
  ];
  expect(tools(withoutCardlessAsks(lines(events), byRule))).toEqual(["ran_test"]);
});

test("a refused status check still names its action, because the path does", () => {
  const byRule = new Map([["pact_r", "first_build"]]);
  const refused = [
    { id: "ev_r1", seq: 901, type: "run.tool_call.started", payload: { tool_id: "agents.request_test_run.status", schema_version: 1, input: { path: "/v1/pending-actions/pact_r" }, untrusted: false } },
    { id: "ev_r2", seq: 902, type: "run.tool_call.completed", payload: { tool_id: "agents.request_test_run.status", schema_version: 1, output: null, untrusted: false, error: { code: "platform.unavailable" } } },
  ] as unknown as RunEvent[];
  expect(withoutCardlessAsks(lines(refused), byRule)).toHaveLength(0);
});

test("the publish request is not a test run, so its three lines stay", () => {
  const byRule = new Map([["pact_p", "first_build"]]);
  const events = [
    ...call("agents.request_publish", { body: { kind: "assistant_change" }, path: "/v1/pending-actions" }, { id: "pact_p", status: "open" }),
    ...call("agents.request_publish.confirmed", { body: { approved_action_id: "pact_p" }, path: "/v1/agents/agt_1/publish" }, { version: 1 }),
  ];
  expect(tools(withoutCardlessAsks(lines(events), byRule))).toEqual(["agents.request_publish", "agents.request_publish.confirmed"]);
});
