// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import type { RunEvent } from "../../api/runs";
import { E1_GRAPH, e1Script } from "../../api/fake.workflowRuns";
import { nodeStates, nodeTotals, resolveNodes, stepRowOf, workflowRunModel, type ResolveInput, type WorkflowRunModel } from "./workflowRun";

let seq = 0;
function events(entries: { type: string; payload: Record<string, unknown> }[]): RunEvent[] {
  return entries.map((e) => {
    seq += 1;
    return { id: `evt_${seq}`, run_id: "run_1", seq, epoch: 1, type: e.type, time: new Date(Date.UTC(2026, 10, 19, 9, 0, seq)).toISOString(), actor: { kind: "system", id: "m09" }, tenant_id: null, scope: "tenant", payload: e.payload, schema_version: 1 } as RunEvent;
  });
}

const NODES = ["intake", "triage", "urgent", "sign_off", "notify", "reply"];

/** The views for E1's nodes, with what the server said about steps and the action. */
function views(model: WorkflowRunModel, opts: Partial<ResolveInput> = {}) {
  return resolveNodes(model, { nodeIds: NODES, edges: E1_GRAPH.edges, steps: undefined, runSucceeded: false, actionStepId: null, ...opts });
}
function states(model: WorkflowRunModel, opts: Partial<ResolveInput> = {}) {
  return nodeStates(views(model, opts));
}

test("a node no event names is waiting; a started step is running", () => {
  const model = workflowRunModel(events([{ type: "run.step.started", payload: { step_id: "s1", node_id: "intake", attempt: 1 } }]));
  expect(states(model)).toMatchObject({ intake: "running", triage: "waiting", reply: "waiting" });
});

test("succeeded and failed name the step only: the node comes from the started event", () => {
  const model = workflowRunModel(
    events([
      { type: "run.step.started", payload: { step_id: "s1", node_id: "intake", attempt: 1 } },
      { type: "run.step.succeeded", payload: { step_id: "s1", node_id: "intake", attempt: 1, output: [{}] } },
      { type: "run.step.started", payload: { step_id: "s2", node_id: "triage", attempt: 1 } },
      { type: "run.step.failed", payload: { step_id: "s2", error: { code: "step.tool_error" }, will_retry: false } },
    ]),
  );
  expect(model.nodes.get("intake")?.state).toBe("done");
  expect(model.nodes.get("triage")?.state).toBe("failed");
  expect(model.nodes.get("triage")?.attempts[0].errorCode).toBe("step.tool_error");
});

test("a failure that will be retried leaves the node running, and the retry is counted", () => {
  const model = workflowRunModel(
    events([
      { type: "run.step.started", payload: { step_id: "s2", node_id: "triage", item_index: 0, attempt: 1 } },
      { type: "run.step.failed", payload: { step_id: "s2", error: { code: "step.timeout" }, will_retry: true } },
    ]),
  );
  expect(model.nodes.get("triage")?.state).toBe("running");
  const retried = workflowRunModel(
    events([
      { type: "run.step.started", payload: { step_id: "s2", node_id: "triage", item_index: 0, attempt: 1 } },
      { type: "run.step.failed", payload: { step_id: "s2", error: { code: "step.timeout" }, will_retry: true } },
      { type: "run.step.started", payload: { step_id: "s2", node_id: "triage", item_index: 0, attempt: 2 } },
      { type: "run.step.succeeded", payload: { step_id: "s2", node_id: "triage", attempt: 2, output: [{}] } },
    ]),
  );
  const row = retried.nodes.get("triage");
  expect(row?.state).toBe("done");
  expect(row?.attempts.map((a) => [a.attempt, a.state])).toEqual([
    [1, "failed"],
    [2, "done"],
  ]);
  expect(nodeTotals(row)).toMatchObject({ retries: 1 });
});

test("the approval's wait makes its node wait for a person, naming the action; resuming clears it", () => {
  const waiting = workflowRunModel(events(e1Script("pact_9", "waiting").flatMap((e) => e.events)));
  // The event names no step: the owner is known once the action's step is read.
  expect(states(waiting).sign_off).toBe("running");
  const v = views(waiting, { actionStepId: "stp_sign_off" });
  expect(nodeStates(v)).toEqual({ intake: "done", triage: "done", urgent: "done", sign_off: "waiting_for_person", notify: "waiting", reply: "skipped" });
  expect(v.sign_off.pendingActionId).toBe("pact_9");
  expect(waiting.nodes.get("reply")?.skipReason).toBe("branch_not_taken");

  const ended = workflowRunModel(events(e1Script("pact_9").flatMap((e) => e.events)));
  const after = views(ended, { actionStepId: "stp_sign_off", runSucceeded: true });
  expect(nodeStates(after)).toEqual({ intake: "done", triage: "done", urgent: "done", sign_off: "done", notify: "done", reply: "skipped" });
  expect(after.sign_off.pendingActionId).toBeNull();
});

test("only the node whose step owns the pending action waits for a person; other open nodes stay running", () => {
  const open = [
    { type: "run.step.started", payload: { step_id: "s_a", node_id: "sign_off", attempt: 1 } },
    { type: "run.step.started", payload: { step_id: "s_b", node_id: "reply", attempt: 1 } },
  ];
  const byAction = views(workflowRunModel(events([...open, { type: "run.run.waiting", payload: { wait_kind: "pending_action", pending_action_id: "pact_1" } }])), { actionStepId: "s_b" });
  expect([byAction.sign_off.state, byAction.reply.state]).toEqual(["running", "waiting_for_person"]);
  expect([byAction.sign_off.pendingActionId, byAction.reply.pendingActionId]).toEqual([null, "pact_1"]);
  // The event's own step or node id wins over anything read later.
  const byStep = views(workflowRunModel(events([...open, { type: "run.run.waiting", payload: { pending_action_id: "pact_1", step_id: "s_a" } }])));
  expect([byStep.sign_off.state, byStep.reply.state]).toEqual(["waiting_for_person", "running"]);
  const byNode = views(workflowRunModel(events([...open, { type: "run.run.waiting", payload: { pending_action_id: "pact_1", node_id: "reply" } }])));
  expect([byNode.sign_off.state, byNode.reply.state]).toEqual(["running", "waiting_for_person"]);
});

test("a per-item node is done only when the server says so; until then it is running n of m", () => {
  const items = [
    { type: "run.step.started", payload: { step_id: "s_t", node_id: "triage", item_index: 0, attempt: 1 } },
    { type: "run.step.started", payload: { step_id: "s_t2", node_id: "triage", item_index: 1, attempt: 1 } },
    { type: "run.step.succeeded", payload: { step_id: "s_t", node_id: "triage", attempt: 1, output: [{}] } },
  ];
  const one = views(workflowRunModel(events(items)));
  expect(one.triage).toMatchObject({ state: "running", progress: { done: 1, total: 2 } });

  // Every item seen has ended, but a third is still listed by the server and nothing moved on.
  const both = workflowRunModel(events([...items, { type: "run.step.succeeded", payload: { step_id: "s_t2", node_id: "triage", attempt: 1, output: [{}] } }]));
  const listed = [{ step_id: "s_t3", node_id: "triage", item_index: 2, status: "running" }].map(stepRowOf);
  expect(views(both, { steps: listed }).triage).toMatchObject({ state: "running", progress: { done: 2, total: 3 } });
  expect(views(both).triage).toMatchObject({ state: "running", progress: { done: 2, total: 2 } });

  // The server says it finished: its step row with no item is done, or the frontier moved past it,
  // or the run succeeded.
  const summary = [{ step_id: "s_tall", node_id: "triage", item_index: null, status: "succeeded" }].map(stepRowOf);
  expect(views(both, { steps: summary }).triage).toEqual({ state: "done", pendingActionId: null, progress: null });
  const moved = workflowRunModel(events([...items, { type: "run.step.succeeded", payload: { step_id: "s_t2" } }, { type: "run.step.started", payload: { step_id: "s_u", node_id: "urgent", item_index: 0, attempt: 1 } }]));
  expect(views(moved).triage.state).toBe("done");
  expect(views(both, { runSucceeded: true }).triage.state).toBe("done");
});

test.each(["run.run.cancelled", "run.run.failed", "run.run.timed_out"])("a per-item step whose items all ended stays done once the run is %s, so nothing keeps moving", (end) => {
  const items = [
    { type: "run.step.started", payload: { step_id: "s_t", node_id: "triage", item_index: 0, attempt: 1 } },
    { type: "run.step.started", payload: { step_id: "s_t2", node_id: "triage", item_index: 1, attempt: 1 } },
    { type: "run.step.succeeded", payload: { step_id: "s_t", node_id: "triage", attempt: 1, output: [{}] } },
    { type: "run.step.succeeded", payload: { step_id: "s_t2", node_id: "triage", attempt: 1, output: [{}] } },
  ];
  // Live, with no later step and no summary row, it reads as still running n of m (above).
  expect(views(workflowRunModel(events(items))).triage.state).toBe("running");
  const ended = workflowRunModel(events([...items, { type: end, payload: {} }]));
  expect(ended.stopped).toBe(true);
  expect(views(ended).triage).toEqual({ state: "done", pendingActionId: null, progress: null });
  expect(Object.values(nodeStates(views(ended)))).not.toContain("running");
});

test.each([
  ["run.run.cancelled", "skipped"],
  ["run.run.failed", "failed"],
  ["run.run.timed_out", "failed"],
])("a per-item step with items that never ran is not done once the run is %s: it takes the run's end and keeps n of m", (end, state) => {
  // Item 1 of 3 finished; the server lists items 2 and 3, which never started.
  const items = [
    { type: "run.step.started", payload: { step_id: "s_t", node_id: "triage", item_index: 0, attempt: 1 } },
    { type: "run.step.succeeded", payload: { step_id: "s_t", node_id: "triage", attempt: 1, output: [{}] } },
    { type: end, payload: {} },
  ];
  const listed = [
    { id: "s_t2", node_id: "triage", item_index: 1, status: "pending" },
    { id: "s_t3", node_id: "triage", item_index: 2, status: "pending" },
  ].map(stepRowOf);
  const ended = workflowRunModel(events(items));
  expect(ended.stoppedAs).toBe(state);
  expect(views(ended, { steps: listed }).triage).toEqual({ state, pendingActionId: null, progress: { done: 1, total: 3 } });
  // With only the item that ran known, every known item is done, so it stays done.
  expect(views(ended).triage).toEqual({ state: "done", pendingActionId: null, progress: null });
});

test("a wait with no pending action (a timer) is not a person", () => {
  const model = workflowRunModel(
    events([
      { type: "run.step.started", payload: { step_id: "s1", node_id: "pause", attempt: 1 } },
      { type: "run.run.waiting", payload: { wait_kind: "timer", wake_at: "2026-11-19T10:00:00Z" } },
    ]),
  );
  expect(views(model).pause).toBeUndefined();
  expect(resolveNodes(model, { nodeIds: ["pause"], edges: [], steps: undefined, runSucceeded: false, actionStepId: null }).pause.state).toBe("running");
});

test("a run that ends with a node still open does not leave it spinning", () => {
  const open = [{ type: "run.step.started", payload: { step_id: "s1", node_id: "triage", attempt: 1 } }];
  expect(workflowRunModel(events([...open, { type: "run.run.failed", payload: { reason: "x" } }])).nodes.get("triage")?.state).toBe("failed");
  expect(workflowRunModel(events([...open, { type: "run.run.timed_out", payload: { limit: "max_run_time" } }])).nodes.get("triage")?.state).toBe("failed");
  expect(workflowRunModel(events([...open, { type: "run.run.cancelled", payload: {} }])).nodes.get("triage")?.state).toBe("skipped");
});

test("log lines go to the node of their step", () => {
  const model = workflowRunModel(events(e1Script("pact_9").flatMap((e) => e.events)));
  expect(model.nodes.get("triage")?.logs.map((l) => l.line)).toEqual(["Asking the model to sort the ticket"]);
  expect(model.nodes.get("intake")?.logs).toEqual([]);
});

test("a step row is read by the real Step's fields; anything of another type is absent", () => {
  expect(stepRowOf({ id: "s1", node_id: "a", item_index: 2, attempt: 1, seq: 4, outputs: null })).toMatchObject({
    stepId: "s1",
    nodeId: "a",
    itemIndex: 2,
    seq: 4,
    hasOutput: false,
  });
  expect(stepRowOf({ id: 7, node_id: ["a"], item_index: "2" })).toMatchObject({ stepId: null, nodeId: null, itemIndex: null, hasOutput: false });
  // Fields the service never sends are not read (runs step 2e).
  expect(stepRowOf({ step_id: "s1", input: { x: 1 }, output: [{ x: 1 }], error: { code: "step.timeout" } })).toMatchObject({ stepId: null, hasOutput: false });
});

test("an agent run belongs to its step only when that is certain, in the service's order: the child before its step's start (oaf-ui#157 review, #416 P1-1)", () => {
  const model = workflowRunModel(
    events([
      { type: "run.step.started", payload: { step_id: "stp_intake", node_id: "intake", item_index: null, attempt: 1 } },
      { type: "run.step.succeeded", payload: { step_id: "stp_intake" } },
      // oaf-orchestrator writes the child (naming neither step nor node) before its own step's start.
      { type: "run.child.started", payload: { child_run_id: "run_agent", awaited: true } },
      { type: "run.step.started", payload: { step_id: "stp_triage", node_id: "triage", item_index: null, attempt: 1 } },
      { type: "run.step.waiting", payload: { step_id: "stp_triage", node_id: "triage", kind: "children" } },
      { type: "run.run.waiting", payload: { wait_kind: "child", child_run_id: "run_agent" } },
      // A child that names its step, before that step started, is that step's once it starts.
      { type: "run.child.started", payload: { child_run_id: "run_named", step_id: "stp_reply", awaited: false } },
      { type: "run.step.started", payload: { step_id: "stp_reply", node_id: "reply", item_index: null, attempt: 1 } },
      // A child that names its node is that node's at once.
      { type: "run.child.started", payload: { child_run_id: "run_node", node_id: "urgent", awaited: false } },
    ]),
  );
  // Not the step started before it (intake): the one that parks on it.
  expect(model.nodeOfChild.get("run_agent")).toBe("triage");
  expect(model.nodeOfChild.get("run_named")).toBe("reply");
  expect(model.nodeOfChild.get("run_node")).toBe("urgent");
  // Without a request it reads Working; with its agent run's request, Needs you, carrying that request.
  expect(states(model).triage).toBe("running");
  const asked = views(model, { childAsk: { nodeId: "triage", actionId: "pact_step" } });
  expect(asked.triage).toMatchObject({ state: "waiting_for_person", pendingActionId: "pact_step" });
  // A node that ended is not asked about, whatever the request says.
  expect(views(model, { childAsk: { nodeId: "intake", actionId: "pact_step" } }).intake.state).toBe("done");
});

test("with two agent steps started in parallel, in the service's order, no child is given a step: no name beats a wrong one (#416 P1-1, #416b P1-1)", () => {
  const model = workflowRunModel(
    events([
      { type: "run.step.started", payload: { step_id: "stp_intake", node_id: "intake", item_index: null, attempt: 1 } },
      { type: "run.step.succeeded", payload: { step_id: "stp_intake" } },
      // One commit: both children first, then each node's start and wait side by side (interpreter.py, store.py).
      { type: "run.child.started", payload: { child_run_id: "run_a", awaited: true } },
      { type: "run.child.started", payload: { child_run_id: "run_b", awaited: true } },
      { type: "run.step.started", payload: { step_id: "stp_a", node_id: "triage", item_index: null, attempt: 1 } },
      { type: "run.step.waiting", payload: { step_id: "stp_a", node_id: "triage", kind: "children" } },
      { type: "run.step.started", payload: { step_id: "stp_b", node_id: "urgent", item_index: null, attempt: 1 } },
      { type: "run.step.waiting", payload: { step_id: "stp_b", node_id: "urgent", kind: "children" } },
      { type: "run.run.waiting", payload: { wait_kind: "child", child_run_id: "run_a" } },
    ]),
  );
  expect(model.nodeOfChild.size).toBe(0);
  // A request run_b holds marks no node: urgent, the node that really asks, is not taken for triage.
  expect(states(model)).toMatchObject({ triage: "running", urgent: "running" });
});

test("several items of one agent node in one commit all belong to it, and a later commit is a block of its own (#416b P1-1)", () => {
  const model = workflowRunModel(
    events([
      { type: "run.child.started", payload: { child_run_id: "run_1", awaited: true } },
      { type: "run.child.started", payload: { child_run_id: "run_2", awaited: true } },
      { type: "run.step.started", payload: { step_id: "stp_t1", node_id: "triage", item_index: 0, attempt: 1 } },
      { type: "run.step.waiting", payload: { step_id: "stp_t1", node_id: "triage", kind: "children" } },
      { type: "run.step.started", payload: { step_id: "stp_t2", node_id: "triage", item_index: 1, attempt: 1 } },
      { type: "run.step.waiting", payload: { step_id: "stp_t2", node_id: "triage", kind: "children" } },
      { type: "run.run.waiting", payload: { wait_kind: "child", child_run_id: "run_1" } },
      // A later commit: its child starts a new block, and only its own node parks after it.
      { type: "run.child.started", payload: { child_run_id: "run_3", awaited: true } },
      { type: "run.step.started", payload: { step_id: "stp_r", node_id: "reply", item_index: null, attempt: 1 } },
      { type: "run.step.waiting", payload: { step_id: "stp_r", node_id: "reply", kind: "children" } },
    ]),
  );
  expect(Object.fromEntries(model.nodeOfChild)).toEqual({ run_1: "triage", run_2: "triage", run_3: "reply" });
});
