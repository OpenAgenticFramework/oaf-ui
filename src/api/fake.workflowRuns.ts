// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Workflow runs for `FakeApi`** (oaf-ui#26): the exit-check workflow of phase 4 (E1: a webhook
 * trigger, an agent node, a branch, an approval and an output) and the script of events and step rows
 * a run of it produces, written as M09 emits them (contract section 4, *Emitted*): `run.step.started`
 * names the node, `run.step.succeeded` and `run.step.failed` name only the step, the approval's wait is
 * `run.run.waiting` with its `pending_action_id`, and the branch not taken is `run.step.skipped` with
 * `branch_not_taken`.
 *
 * Each entry of the script is one poll's worth: the fake moves a run one entry further per read of its
 * events, so a screen polling it sees the nodes light up one after the other.
 */
import type { WorkflowGraph } from "../ds/canvas/graph";
import type { FakeApi } from "./fake";

export interface ScriptEntry {
  status: "queued" | "starting" | "running" | "waiting" | "succeeded" | "failed" | "cancelled" | "timed_out";
  events: { type: string; payload: Record<string, unknown> }[];
}

/** E1's graph: webhook → agent → if (true: approval → output; false: a reply that is skipped). */
export const E1_GRAPH: WorkflowGraph = {
  nodes: [
    { id: "intake", kind: { slug: "trigger.webhook", version: 1 }, settings: {}, position: { x: 0, y: 80 }, mode: "all_items" },
    { id: "triage", kind: { slug: "agent.quick", version: 1 }, settings: {}, position: { x: 300, y: 80 }, mode: "per_item" },
    { id: "urgent", kind: { slug: "logic.if", version: 1 }, settings: {}, position: { x: 600, y: 80 }, mode: "per_item" },
    { id: "sign_off", kind: { slug: "human.approval", version: 1 }, settings: {}, position: { x: 900, y: 0 }, mode: "all_items" },
    { id: "notify", kind: { slug: "output.message", version: 1 }, settings: {}, position: { x: 1200, y: 0 }, mode: "per_item" },
    { id: "reply", kind: { slug: "output.message", version: 1 }, settings: {}, position: { x: 900, y: 200 }, mode: "per_item" },
  ],
  edges: [
    { from_node: "intake", from_port: "main", to_node: "triage", to_port: "main" },
    { from_node: "triage", from_port: "main", to_node: "urgent", to_port: "main" },
    { from_node: "urgent", from_port: "true", to_node: "sign_off", to_port: "main" },
    { from_node: "sign_off", from_port: "approved", to_node: "notify", to_port: "main" },
    { from_node: "urgent", from_port: "false", to_node: "reply", to_port: "main" },
  ],
};

const started = (step: string, node: string, item: number | null = null, attempt = 1) => ({
  type: "run.step.started",
  payload: { step_id: step, node_id: node, ...(item === null ? {} : { item_index: item }), attempt, input: [{ subject: "Refund now" }] },
});
/** As the interpreter sends it: the items out of each port, by port. */
const succeeded = (step: string, duration: number, tokens?: number, output: Record<string, unknown[]> = { main: [{ subject: "Refund now" }] }) => ({
  type: "run.step.succeeded",
  payload: { step_id: step, output, duration_ms: duration, ...(tokens === undefined ? {} : { tokens }) },
});

/**
 * E1's events, poll by poll. `until` stops the script early: `"waiting"` leaves the run waiting on the
 * approval (the action's id is `actionId`), `"end"` (the default) runs it to the end, approved.
 * The agent node fails its first attempt with a retry, so the panel has a retry to show.
 */
export function e1Script(actionId: string, until: "waiting" | "end" = "end"): ScriptEntry[] {
  const head: ScriptEntry[] = [
    { status: "queued", events: [{ type: "run.run.queued", payload: {} }] },
    { status: "starting", events: [{ type: "run.run.starting", payload: { attempt: 1 } }] },
    { status: "running", events: [{ type: "run.run.started", payload: {} }, started("stp_intake", "intake")] },
    { status: "running", events: [succeeded("stp_intake", 4), started("stp_triage", "triage", 0)] },
    {
      status: "running",
      events: [
        { type: "run.log.appended", payload: { step_id: "stp_triage", line: "Asking the model to sort the ticket" } },
        { type: "run.step.failed", payload: { step_id: "stp_triage", error: { code: "step.timeout" }, will_retry: true } },
        started("stp_triage", "triage", 0, 2),
      ],
    },
    { status: "running", events: [succeeded("stp_triage", 1840, 212, { main: [{ answer: "urgent", data: { priority: "high" } }] }), started("stp_urgent", "urgent", 0)] },
    {
      status: "running",
      events: [succeeded("stp_urgent", 2), { type: "run.step.skipped", payload: { step_id: "stp_reply", node_id: "reply", reason: "branch_not_taken" } }, started("stp_sign_off", "sign_off")],
    },
    { status: "waiting", events: [{ type: "run.run.waiting", payload: { wait_kind: "pending_action", pending_action_id: actionId } }] },
  ];
  if (until === "waiting") return head;
  return [
    ...head,
    { status: "running", events: [{ type: "run.run.resumed", payload: { wait_kind: "pending_action" } }, succeeded("stp_sign_off", 61_000), started("stp_notify", "notify", 0)] },
    {
      status: "succeeded",
      events: [succeeded("stp_notify", 35), { type: "run.output.produced", payload: { data: { routed: true } } }, { type: "run.run.succeeded", payload: {} }],
    },
  ];
}

/** E1's `listRunSteps` rows (M09 section 1's `steps` columns), the last attempt of each step. */
export function e1StepRows(): Record<string, unknown>[] {
  return [
    { step_id: "stp_intake", node_id: "intake", item_index: null, attempt: 1, status: "succeeded", input: { body: { subject: "Refund now" } }, output: [{ subject: "Refund now" }] },
    { step_id: "stp_triage", node_id: "triage", item_index: 0, attempt: 1, status: "failed", input: { subject: "Refund now" }, output: null, error: { code: "step.timeout" } },
    { step_id: "stp_triage", node_id: "triage", item_index: 0, attempt: 2, status: "succeeded", input: { subject: "Refund now" }, output: { answer: "urgent", data: { priority: "high" }, files: [], run: null } },
    { step_id: "stp_urgent", node_id: "urgent", item_index: 0, attempt: 1, status: "succeeded", input: { priority: "high" }, output: { priority: "high" }, port: "true" },
    { step_id: "stp_reply", node_id: "reply", item_index: null, attempt: 1, status: "skipped", input: null, output: null, skip_reason: "branch_not_taken" },
    { step_id: "stp_sign_off", node_id: "sign_off", item_index: null, attempt: 1, status: "succeeded", input: [{ priority: "high" }], output: [{ priority: "high" }], port: "approved" },
    { step_id: "stp_notify", node_id: "notify", item_index: 0, attempt: 1, status: "succeeded", input: { priority: "high" }, output: { sent: true } },
  ];
}

/**
 * Publishes E1 as "Support intake" (version 1) on `fake` and plants a run of it: live unless
 * `advance`, to the end unless `until: "waiting"`, summary-only when asked. The approval's pending
 * action is planted with it, named by the run's waiting event.
 */
export function plantE1Run(
  fake: FakeApi,
  opts: { until?: "waiting" | "end"; summaryOnly?: boolean; advance?: boolean; workflowId?: string } = {},
): { workflowId: string; runId: string; actionId: string } {
  let workflowId = opts.workflowId;
  if (!workflowId) {
    workflowId = fake.workflows.draft("Support intake", E1_GRAPH).id;
    fake.workflows.publishAsSomebody(workflowId);
  }
  const actionId = `pact_wf_${fake.runs.size + 1}`;
  const runId = fake.plantWorkflowRun({ workflowId, version: 1, script: e1Script(actionId, opts.until), steps: e1StepRows(), summaryOnly: opts.summaryOnly, advance: opts.advance });
  fake.plantPendingAction({ id: actionId, kind: "workflow_approval", run_id: runId, step_id: "stp_sign_off", created_by_run: runId, subject: "Approve the urgent ticket" });
  return { workflowId, runId, actionId };
}

const stepOf = (node: string) => `stp_${node}`;

/**
 * The events of a run down a straight line of steps `nodes`, poll by poll: the steps before `to` succeed
 * one after the other and step `to` starts; with `end: "failed"` it then fails and so does the run; with
 * `end: "waiting"` the run then waits on the person's answer to `waitingOn` (a pending action planted for step `to`).
 * `from` continues a script that already ran up to step `from` (`FakeApi.continueRun`); left out, it starts
 * the run.
 */
export function lineScript(nodes: readonly string[], opts: { to: number; from?: number; end?: "failed" | "waiting"; waitingOn?: string }): ScriptEntry[] {
  const from = opts.from ?? 0;
  const out: ScriptEntry[] = [];
  if (opts.from === undefined) {
    out.push(
      { status: "queued", events: [{ type: "run.run.queued", payload: {} }] },
      { status: "starting", events: [{ type: "run.run.starting", payload: { attempt: 1 } }] },
      { status: "running", events: [{ type: "run.run.started", payload: {} }, started(stepOf(nodes[0]), nodes[0])] },
    );
  }
  for (let i = from; i < opts.to; i++) {
    out.push({ status: "running", events: [succeeded(stepOf(nodes[i]), 20 + i), started(stepOf(nodes[i + 1]), nodes[i + 1])] });
  }
  if (opts.end === "waiting") {
    out.push({ status: "waiting", events: [{ type: "run.run.waiting", payload: { wait_kind: "pending_action", pending_action_id: opts.waitingOn } }] });
  }
  if (opts.end === "failed") {
    out.push({
      status: "failed",
      events: [
        { type: "run.step.failed", payload: { step_id: stepOf(nodes[opts.to]), error: { code: "step.timeout" }, will_retry: false } },
        { type: "run.run.failed", payload: { reason: "step_failed" } },
      ],
    });
  }
  return out;
}

/** `listRunSteps` rows for `lineScript(nodes, { to })`: the steps before `to` succeeded, step `to` failed when `failed`. */
export function lineRows(nodes: readonly string[], opts: { to: number; failed?: boolean }): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = nodes.slice(0, opts.to).map((node) => ({ step_id: stepOf(node), node_id: node, item_index: null, attempt: 1, status: "succeeded", input: [{ subject: "Refund now" }], output: [{ subject: "Refund now" }] }));
  if (opts.failed) rows.push({ step_id: stepOf(nodes[opts.to]), node_id: nodes[opts.to], item_index: null, attempt: 1, status: "failed", input: [{ subject: "Refund now" }], output: null, error: { code: "step.timeout" } });
  return rows;
}
