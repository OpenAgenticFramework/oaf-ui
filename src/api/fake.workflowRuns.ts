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
import { mapItems, type StepSeed } from "./fake.steps";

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
/**
 * As the service sends it (oaf-orchestrator interpreter.py `_emit`; review #285 P2-B): the step's node and attempt, the
 * items out of its port as a list (all 94 live events of reviews #284 and #285), its `port` when it chose one, and no
 * `duration_ms` or `tokens`, which the service never sends.
 */
const succeeded = (step: string, node: string, output: Record<string, unknown>[] = [{ subject: "Refund now" }], opts: { attempt?: number; port?: string } = {}) => ({
  type: "run.step.succeeded",
  payload: { step_id: step, node_id: node, attempt: opts.attempt ?? 1, output, ...(opts.port === undefined ? {} : { port: opts.port }) },
});
/** An agent step parked while its agent runs work (interpreter.py `_park`, 22 live events in review #285). */
const waitingForChildren = (step: string, node: string) => ({ type: "run.step.waiting", payload: { step_id: step, node_id: node, kind: "children" } });
const waitingForPerson = (step: string, node: string) => ({ type: "run.step.waiting", payload: { step_id: step, node_id: node, kind: "pending_action" } });

/**
 * What the run sends around an agent step's agent runs, in the order every live agent step sends it (review #286 P2;
 * oaf-orchestrator `children.py`, `interpreter/store.py` `_waiting_event`, migration 0004f): the child's start, naming
 * neither step nor node, before its own step's `run.step.started` (`store.py` performs the child first; review #416
 * P1-1) and so before the step parks, then the run's own wait naming the first child still working (the run is `waiting` meanwhile), then, as each
 * child ends, its end and the run's resume, and a wait on the next child while one is left. The child ids are stand-ins
 * (`childOf`) until a planting function names the agent runs it planted (`nameChildren`).
 */
const childOf = (step: string, n: number) => `run_child_${step}_${n}`;
const childStarted = (child: string) => ({ type: "run.child.started", payload: { child_run_id: child, awaited: true } });
const waitingOnChild = (child: string) => ({ type: "run.run.waiting", payload: { wait_kind: "child", child_run_id: child } });
/** Each child's end and the run's resume, waiting on the next child between them. */
const childrenEnd = (children: readonly (readonly [string, string])[]) =>
  children.flatMap(([child, outcome], n) => [
    ...(n > 0 ? [waitingOnChild(child)] : []),
    { type: "run.child.resolved", payload: { child_run_id: child, outcome } },
    { type: "run.run.resumed", payload: { wait_kind: "child" } },
  ]);

/** Gives the stand-in child ids of `runId`'s stream the ids of the agent runs planted for them. */
function nameChildren(fake: FakeApi, runId: string, names: ReadonlyMap<string, string>): void {
  const state = fake.runs.get(runId)!;
  for (const event of [...state.events, ...state.script.flatMap((entry) => entry.events)]) {
    const child = event.payload.child_run_id;
    if (typeof child === "string" && names.has(child)) event.payload.child_run_id = names.get(child);
  }
}

/**
 * E1's events, poll by poll. `until` stops the script early: `"waiting"` leaves the run waiting on the
 * approval (the action's id is `actionId`), `"end"` (the default) runs it to the end, approved.
 * The agent node fails its first attempt with a retry, so the panel has a retry to show. Each attempt waits on an agent
 * run as the service sends it, the run `waiting` meanwhile (review #286 P2); E1's items name no agent run.
 */
export function e1Script(actionId: string, until: "waiting" | "end" = "end"): ScriptEntry[] {
  const head: ScriptEntry[] = [
    { status: "queued", events: [{ type: "run.run.queued", payload: {} }] },
    { status: "starting", events: [{ type: "run.run.starting", payload: { attempt: 1 } }] },
    { status: "running", events: [{ type: "run.run.started", payload: {} }, started("stp_intake", "intake")] },
    {
      status: "waiting",
      events: [succeeded("stp_intake", "intake"), childStarted(childOf("stp_triage", 1)), started("stp_triage", "triage", 0), waitingForChildren("stp_triage", "triage"), waitingOnChild(childOf("stp_triage", 1))],
    },
    {
      status: "waiting",
      events: [
        { type: "run.log.appended", payload: { step_id: "stp_triage", line: "Asking the model to sort the ticket" } },
        ...childrenEnd([[childOf("stp_triage", 1), "timed_out"]]),
        { type: "run.step.failed", payload: { step_id: "stp_triage", error: { code: "step.timeout" }, will_retry: true } },
        childStarted(childOf("stp_triage", 2)),
        started("stp_triage", "triage", 0, 2),
        waitingForChildren("stp_triage", "triage"),
        waitingOnChild(childOf("stp_triage", 2)),
      ],
    },
    {
      status: "running",
      events: [...childrenEnd([[childOf("stp_triage", 2), "succeeded"]]), succeeded("stp_triage", "triage", [{ answer: "urgent", data: { priority: "high" } }], { attempt: 2 }), started("stp_urgent", "urgent", 0)],
    },
    {
      status: "running",
      events: [succeeded("stp_urgent", "urgent", [{ priority: "high" }], { port: "true" }), { type: "run.step.skipped", payload: { step_id: "stp_reply", node_id: "reply", reason: "branch_not_taken" } }, started("stp_sign_off", "sign_off")],
    },
    // The approval step parks for a person (oaf-orchestrator `human.py`, `kind: "pending_action"`), then the run waits.
    { status: "waiting", events: [waitingForPerson("stp_sign_off", "sign_off"), { type: "run.run.waiting", payload: { wait_kind: "pending_action", pending_action_id: actionId } }] },
  ];
  if (until === "waiting") return head;
  return [
    ...head,
    { status: "running", events: [{ type: "run.run.resumed", payload: { wait_kind: "pending_action" } }, succeeded("stp_sign_off", "sign_off", [{ priority: "high" }], { port: "approved" }), started("stp_notify", "notify", 0)] },
    {
      status: "succeeded",
      events: [succeeded("stp_notify", "notify", [{ sent: true }]), { type: "run.output.produced", payload: { data: { routed: true } } }, { type: "run.run.succeeded", payload: {} }],
    },
  ];
}

/**
 * E1's `listRunSteps` rows, the last attempt of each step, as seeds of the real `Step` (`fake.steps.ts`): each
 * step's output items on its port.
 */
export function e1StepRows(): StepSeed[] {
  return [
    { id: "stp_intake", node_id: "intake", status: "succeeded", items: [{ subject: "Refund now" }], took_ms: 4 },
    { id: "stp_triage", node_id: "triage", item_index: 0, attempt: 1, status: "failed", took_ms: 30_000 },
    { id: "stp_triage", node_id: "triage", item_index: 0, attempt: 2, status: "succeeded", items: [{ answer: "urgent", data: { priority: "high" }, files: [], run: null }], took_ms: 1840 },
    { id: "stp_urgent", node_id: "urgent", item_index: 0, status: "succeeded", port: "true", items: [{ priority: "high" }], took_ms: 2 },
    { id: "stp_reply", node_id: "reply", status: "skipped", skip_reason: "branch_not_taken" },
    { id: "stp_sign_off", node_id: "sign_off", status: "succeeded", port: "approved", items: [{ priority: "high" }], took_ms: 61_000 },
    { id: "stp_notify", node_id: "notify", item_index: 0, status: "succeeded", items: [{ sent: true }], took_ms: 35 },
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
    out.push({ status: "running", events: [succeeded(stepOf(nodes[i]), nodes[i]), started(stepOf(nodes[i + 1]), nodes[i + 1])] });
  }
  if (opts.end === "waiting") {
    out.push({ status: "waiting", events: [waitingForPerson(stepOf(nodes[opts.to]), nodes[opts.to]), { type: "run.run.waiting", payload: { wait_kind: "pending_action", pending_action_id: opts.waitingOn } }] });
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
export function lineRows(nodes: readonly string[], opts: { to: number; failed?: boolean }): StepSeed[] {
  const rows: StepSeed[] = nodes.slice(0, opts.to).map((node) => ({ id: stepOf(node), node_id: node, status: "succeeded", items: [{ subject: "Refund now" }] }));
  if (opts.failed) rows.push({ id: stepOf(nodes[opts.to]), node_id: nodes[opts.to], status: "failed" });
  return rows;
}

/** One triage item's answer (M08 `agent.published`: `{answer, data, files, run}`), `run` the agent run it started. */
const triageItem = (answer: string, run: string | null) => ({ answer, data: { priority: answer === "urgent" ? "high" : "low" }, files: [], run });

/**
 * E1 with its agent step run over three items (per_item, runs step 2f): item 1 and item 2 each answered by the agent
 * run in `runs` (`null`: an item that names no run), item 3 naming no run of its own. An agent step is never kept by
 * reference (review #285 P2-B: over the size limit it fails with `step.output_too_large`). The triage rows are item rows
 * with ids of their own, a shape M09's `Step` allows but oaf-orchestrator does not write today: it records such a step
 * as one node row (`plantOneRowItemsRun`).
 */
export function multiItemScript(actionId: string, runs: readonly [string | null, string | null]): ScriptEntry[] {
  const script = e1Script(actionId);
  const steps = ["stp_triage_1", "stp_triage_2", "stp_triage_3"];
  const children = steps.map((step) => childOf(step, 1));
  script[3] = {
    status: "waiting",
    events: [
      succeeded("stp_intake", "intake", [{ subject: "Refund now" }, { subject: "Card declined" }, { subject: "Invoice copy" }]),
      ...steps.flatMap((step, item) => [childStarted(children[item]), started(step, "triage", item), waitingForChildren(step, "triage")]),
      waitingOnChild(children[0]),
    ],
  };
  script[4] = {
    status: "running",
    events: [
      ...childrenEnd(children.map((child) => [child, "succeeded"] as const)),
      succeeded("stp_triage_1", "triage", [triageItem("urgent", runs[0])]),
      succeeded("stp_triage_2", "triage", [triageItem("cold", runs[1])]),
      succeeded("stp_triage_3", "triage", [triageItem("spam", null)]),
    ],
  };
  script[5] = { status: "running", events: [started("stp_urgent", "urgent", 0)] };
  return script;
}

/** The `listRunSteps` rows of `multiItemScript(…, runs)`. */
export function multiItemRows(runs: readonly [string | null, string | null]): StepSeed[] {
  const [intake, , , ...rest] = e1StepRows();
  return [
    { ...intake, items: [{ subject: "Refund now" }, { subject: "Card declined" }, { subject: "Invoice copy" }] },
    { id: "stp_triage_1", node_id: "triage", item_index: 0, status: "succeeded", items: [triageItem("urgent", runs[0])] },
    { id: "stp_triage_2", node_id: "triage", item_index: 1, status: "succeeded", items: [triageItem("cold", runs[1])] },
    { id: "stp_triage_3", node_id: "triage", item_index: 2, status: "succeeded", items: [triageItem("spam", null)] },
    ...rest,
  ];
}

/**
 * Plants `multiItemScript` on `fake` as a run of E1 published as `name`, with an agent run for each of the first two items
 * when `linked` says so: `2` both, `1` the first only, `0` none. Returns the runs.
 */
export function plantMultiItemRun(fake: FakeApi, linked: 0 | 1 | 2 = 2, name = "Support intake"): { workflowId: string; runId: string; children: string[] } {
  const id = fake.workflows.draft(name, E1_GRAPH).id;
  fake.workflows.publishAsSomebody(id);
  // A child names its parent, so the run is planted first, played to the end, and its items then name the children.
  const actionId = `pact_items_${fake.runs.size + 1}`;
  const runId = fake.plantWorkflowRun({ workflowId: id, version: 1, script: multiItemScript(actionId, [null, null]), steps: multiItemRows([null, null]), advance: true });
  const children = [0, 1].slice(0, linked).map((n) => fake.plantTraceRun({ parentRunId: runId, awaited: true, steps: [{ type: "run.output.produced", payload: { answer: n === 0 ? "urgent" : "cold" } }] }));
  const runOf = (step: unknown) => (step === "stp_triage_1" ? children[0] : step === "stp_triage_2" ? children[1] : undefined) ?? null;
  nameChildren(fake, runId, new Map(children.map((child, n) => [childOf(`stp_triage_${n + 1}`, 1), child])));
  const state = fake.runs.get(runId)!;
  for (const event of state.events) {
    const output = (event.payload as { output?: unknown }).output;
    if (event.type === "run.step.succeeded" && Array.isArray(output) && event.payload.node_id === "triage") event.payload.output = output.map((item: Record<string, unknown>) => ({ ...item, run: runOf(event.payload.step_id) }));
  }
  for (const row of fake.runSteps.get(runId) ?? []) if (row.node_id === "triage") mapItems(row, (item) => ({ ...item, run: runOf(row.id) }));
  fake.plantPendingAction({ id: actionId, kind: "workflow_approval", run_id: runId, step_id: "stp_sign_off", created_by_run: runId, subject: "Approve the urgent ticket" });
  return { workflowId: id, runId, children };
}

/**
 * E1's `triage` as one node row over `items` items, after `before`: the step starts, one agent run an item starts, the
 * step parks, and the run waits on the first of them (`waiting`).
 */
function agentStepParks(items: number, before: ScriptEntry["events"]): ScriptEntry {
  const children = Array.from({ length: items }, (_, n) => childOf("stp_triage", n + 1));
  return { status: "waiting", events: [...before, started("stp_triage", "triage"), ...children.map(childStarted), waitingForChildren("stp_triage", "triage"), waitingOnChild(children[0])] };
}

/**
 * E1 with its agent step run over three items as the service records it: one step id and one node row (no item rows),
 * and one `run.step.succeeded` whose output is the answers of the items that succeeded, in item order, followed by an
 * error item for each item that failed (oaf-orchestrator `finish_children` and `_complete`). Item 1's agent run
 * failed, so its error item comes last; items 2 and 3 were answered by the agent runs returned in `children`.
 */
export function plantOneRowItemsRun(fake: FakeApi, name = "Row intake"): { workflowId: string; runId: string; children: string[] } {
  const id = fake.workflows.draft(name, E1_GRAPH).id;
  fake.workflows.publishAsSomebody(id);
  const actionId = `pact_rows_${fake.runs.size + 1}`;
  const subjects = [{ subject: "Refund now" }, { subject: "Card declined" }, { subject: "Invoice copy" }];
  const failed = { error: { code: "run.child_failed", message: "the child run ended failed", node_id: "triage", item_index: 0 } };
  const output = (runs: readonly (string | null)[]) => [triageItem("cold", runs[0]), triageItem("spam", runs[1]), failed];
  const script = e1Script(actionId);
  // One agent run an item: item 1's failed (it is not planted), items 2 and 3's answered.
  script[3] = agentStepParks(subjects.length, [succeeded("stp_intake", "intake", subjects)]);
  script[4] = {
    status: "running",
    events: [...childrenEnd(subjects.map((_, n) => [childOf("stp_triage", n + 1), n === 0 ? "failed" : "succeeded"] as const)), succeeded("stp_triage", "triage", output([null, null])), started("stp_urgent", "urgent", 0)],
  };
  script[5] = { status: "running", events: [] };
  const [intake, , , ...rest] = e1StepRows();
  const rows: StepSeed[] = [
    { ...intake, items: subjects },
    { id: "stp_triage", node_id: "triage", status: "succeeded", items: output([null, null]) },
    ...rest,
  ];
  const runId = fake.plantWorkflowRun({ workflowId: id, version: 1, script, steps: rows, advance: true });
  const children = ["cold", "spam"].map((answer) => fake.plantTraceRun({ parentRunId: runId, awaited: true, steps: [{ type: "run.output.produced", payload: { answer } }] }));
  nameChildren(fake, runId, new Map(children.map((child, n) => [childOf("stp_triage", n + 2), child])));
  const named = output(children);
  for (const event of fake.runs.get(runId)!.events) if (event.type === "run.step.succeeded" && event.payload.step_id === "stp_triage") event.payload.output = named;
  for (const row of fake.runSteps.get(runId) ?? []) if (row.id === "stp_triage") mapItems(row, (item) => named.find((n) => "answer" in n && n.answer === item.answer) ?? item);
  fake.plantPendingAction({ id: actionId, kind: "workflow_approval", run_id: runId, step_id: "stp_sign_off", created_by_run: runId, subject: "Approve the urgent ticket" });
  return { workflowId: id, runId, children };
}

/**
 * An agent run's `n` model calls, each after a tool call's start and end: 3 events a call (M07 `run.tool_call.*`,
 * `run.llm_call.completed`), each call reporting 2 tokens in and 1 out, as a long agent run sends them.
 */
function agentCalls(n: number): ScriptEntry["events"] {
  return Array.from({ length: n }, (_, call) => [
    { type: "run.tool_call.started", payload: { tool_id: "web.fetch", schema_version: 1, input: { call }, untrusted: false } },
    { type: "run.tool_call.completed", payload: { tool_id: "web.fetch", schema_version: 1, output: { call }, error: null, untrusted: false } },
    { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-1", latency_ms: 10, usage: { input_tokens: 2, output_tokens: 1 } } },
  ]).flat();
}

/**
 * E1 as the live service runs it (runs step 2g, review #285 P2-C), published as `name`: the events and rows of
 * oaf-orchestrator 6946487, with no `duration_ms` or `tokens` on any event. The agent step `triage` is one node row that
 * took 21 s, whose output is the answer of each of its `items` (1 or 3),
 * each naming the agent run that answered it. Each agent run started with `model-1` and reported 120 tokens in and 30
 * out (`run.engine.started`, `run.engine.finished`), or with `calls`, made that many model calls first and reported
 * their sum: a run longer than one page of events. The intake row took 4 s.
 */
export function plantLiveAgentStepRun(
  fake: FakeApi,
  opts: { items?: 1 | 3; name?: string; calls?: number } = {},
): { workflowId: string; runId: string; children: string[] } {
  const id = fake.workflows.draft(opts.name ?? "Live intake", E1_GRAPH).id;
  fake.workflows.publishAsSomebody(id);
  const actionId = `pact_live_${fake.runs.size + 1}`;
  const subjects = [{ subject: "Refund now" }, { subject: "Card declined" }, { subject: "Invoice copy" }].slice(0, opts.items ?? 1);
  const answers = ["urgent", "cold", "spam"].slice(0, subjects.length);
  const output = (runs: readonly (string | null)[]) => answers.map((answer, n) => triageItem(answer, runs[n] ?? null));
  const script = e1Script(actionId);
  script[3] = agentStepParks(subjects.length, [succeeded("stp_intake", "intake", subjects, { port: "main" })]);
  script[4] = {
    status: "running",
    events: [...childrenEnd(subjects.map((_, n) => [childOf("stp_triage", n + 1), "succeeded"] as const)), succeeded("stp_triage", "triage", output([]), { port: "main" }), started("stp_urgent", "urgent", 0)],
  };
  script[5] = { status: "running", events: [] };
  const [, , , ...rest] = e1StepRows();
  const rows: StepSeed[] = [
    { id: "stp_intake", node_id: "intake", status: "succeeded", port: "main", items: subjects, took_ms: 4000 },
    { id: "stp_triage", node_id: "triage", status: "succeeded", port: "main", items: output([]), took_ms: 21_000 },
    ...rest,
  ];
  const runId = fake.plantWorkflowRun({ workflowId: id, version: 1, script, steps: rows, advance: true });
  const calls = agentCalls(opts.calls ?? 0);
  const usage = { type: "run.engine.finished", payload: { usage: opts.calls ? { input_tokens: 2 * opts.calls, output_tokens: opts.calls } : { input_tokens: 120, output_tokens: 30 } } };
  const children = answers.map((answer) => fake.plantTraceRun({ parentRunId: runId, awaited: true, steps: [...calls, { type: "run.output.produced", payload: { answer } }, usage] }));
  nameChildren(fake, runId, new Map(children.map((child, n) => [childOf("stp_triage", n + 1), child])));
  const named = output(children);
  for (const event of fake.runs.get(runId)!.events) if (event.type === "run.step.succeeded" && event.payload.step_id === "stp_triage") event.payload.output = named;
  for (const row of fake.runSteps.get(runId) ?? []) if (row.id === "stp_triage") mapItems(row, (item) => named.find((n) => n.answer === item.answer) ?? item);
  fake.plantPendingAction({ id: actionId, kind: "workflow_approval", run_id: runId, step_id: "stp_sign_off", created_by_run: runId, subject: "Approve the urgent ticket" });
  return { workflowId: id, runId, children };
}
