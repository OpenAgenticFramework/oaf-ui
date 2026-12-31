// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow run, node by node** (oaf-ui#26, phase 4 Task 7): what each node of the graph is doing,
 * read from the run's events, and what `listRunSteps` adds about each step.
 *
 * Everything here is derived from M09's `run.step.*` events (contract section 4, *Emitted*). Only
 * `run.step.started` and `run.step.skipped` name the node; `run.step.succeeded` and `run.step.failed`
 * name the step, so the step's node is remembered from the event that started it. A node never
 * mentioned is **waiting**. A node with a step running is **running**; with every step ended it is
 * **done**, unless one of its steps failed with no retry left, which makes it **failed** for good. A
 * failure with `will_retry` leaves it running: the next attempt is the same `step_id`.
 *
 * **Done means the server says so** (`resolveNodes`). A node that runs once per item has a step per
 * item activation, and one item succeeding says nothing about the others, so a per-item node whose
 * attempts have all ended is still **running (n of m)** until the server says the node finished: its
 * step row with no item index is done, a node after it in the graph started or was skipped (the run's
 * frontier moved past it), or the run succeeded.
 *
 * **Waiting for a person.** An approval or form node is a platform step (P4S-15): it starts, and the
 * run then waits (`run.run.waiting` with `pending_action_id`). Only the node whose step owns the
 * pending action is waiting for a person: the event's own `node_id` or `step_id` when it carries one,
 * otherwise the action's `step_id` (`getPendingAction`). Any other node with a step open stays running,
 * and so does every node while the owner is not known. `run.run.resumed` ends the wait. A wait with no
 * pending action (a timer) is not a person.
 *
 * **When the run ends with a step still open** (the run failed, timed out or was cancelled while a node
 * was running), that node does not keep spinning for ever: it is failed when the run failed or timed
 * out, and skipped when the run was cancelled — the same judgement `runStatus.STATE_OF` makes for a run.
 * A per-item node of a stopped run stays done only when every item known to it is done; with items that
 * never ran it takes the same end state and keeps its "n of m".
 */
import type { RunNodeState } from "../../ds/patterns/StatusBadge";
import type { RunEvent } from "../../api/runs";

/** One activation of a node over one item (or all of them), and how it went. */
export interface StepAttempt {
  stepId: string;
  /** `null` for a step over all items at once. */
  itemIndex: number | null;
  attempt: number;
  state: "running" | "done" | "failed";
  /** When its events were recorded (each event's `time`). A step's duration is its row's timing (`stepRowsMs`): the
   * service sends no `duration_ms` or `tokens` on a step's events (review #285 P2-C). */
  startedAt: string;
  endedAt: string | null;
  /** The failure's code (`step.*` or a tool's). */
  errorCode: string | null;
  /** The failure's own words, shown as text beside the code (OpenAgenticFramework#652). */
  errorMessage: string | null;
  willRetry: boolean;
  /** The items the step received (`run.step.started` `input`), `undefined` when the event had none. */
  input: unknown;
  /** What it sent out, by port (`run.step.succeeded` `output`), `undefined` until it succeeded. */
  output: unknown;
}

export interface NodeRun {
  nodeId: string;
  state: RunNodeState;
  attempts: StepAttempt[];
  /** `run.log.appended` lines of this node's steps, oldest first. Empty for a summary-only run. */
  logs: { time: string; line: string }[];
  /** Why the node was skipped (`no_items`, `branch_not_taken`, `upstream_skipped`, `already_responded`). */
  skipReason: string | null;
}

export interface WorkflowRunModel {
  /** By node id, only the nodes the events mentioned. */
  nodes: ReadonlyMap<string, NodeRun>;
  /** The node of each step id seen. */
  nodeOfStep: ReadonlyMap<string, string>;
  /** The pending action the run is waiting on, and what the event said owns it, while it waits. */
  waiting: { actionId: string; stepId: string | null; nodeId: string | null } | null;
  /**
   * The node of each agent run a step started (`run.child.started`), by the child's run id, **only when that is
   * certain**: an approval an agent step asks for belongs to that run, not the workflow's (oaf-ui#157). The event's
   * own `node_id` or `step_id` when it names one (OpenAgenticFramework/oaf-orchestrator#56). Otherwise the service
   * names neither, and writes all of a commit's children before all of its step events, in one transaction (review
   * #416 P1-1, #416b P1-1). So the children are read **by block**: a run of `run.child.started` events (a new block
   * starts at a child after any other event), and the nodes that park on children (`run.step.waiting`, `kind:
   * "children"`) after it, up to the next block. The block's children are a node's only when exactly one node parks;
   * with parallel branches (two nodes park) no child is attributed: no name beats a wrong one.
   */
  nodeOfChild: ReadonlyMap<string, string>;
  /** The run ended without succeeding (failed, timed out or cancelled): nothing in it is working any more. */
  stopped: boolean;
  /** What an unfinished node becomes when the run stopped: skipped when it was cancelled, failed otherwise. */
  stoppedAs: "skipped" | "failed" | null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const int = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function errorCodeOf(error: unknown): string | null {
  if (typeof error === "string") return str(error);
  if (error && typeof error === "object") return str((error as { code?: unknown }).code);
  return null;
}

function errorMessageOf(error: unknown): string | null {
  if (error && typeof error === "object") return str((error as { message?: unknown }).message);
  return null;
}

/**
 * A payload field as data to show: what the event carried, with a by-reference port beside it. The service keeps
 * `output` (and `input`) a list and names a port kept by reference in `output_refs` (`input_ref`), never in their
 * place (oaf-orchestrator interpreter.py `_emit`; review #285 P2-B).
 */
function dataOf(value: unknown, ref: unknown): unknown {
  if (ref === undefined || ref === null) return value === null ? undefined : value;
  return value === undefined || value === null ? { ref } : { items: value, ref };
}

function nodeRun(nodes: Map<string, NodeRun>, nodeId: string): NodeRun {
  let row = nodes.get(nodeId);
  if (!row) {
    row = { nodeId, state: "waiting", attempts: [], logs: [], skipReason: null };
    nodes.set(nodeId, row);
  }
  return row;
}

/** A node's state from its attempts, once something about it changed. Failed and skipped stick. */
function settle(row: NodeRun): void {
  if (row.state === "failed" || row.state === "skipped") return;
  // A failure about to be retried is still running: its next attempt is the same step.
  if (row.attempts.some((a) => a.state === "running" || (a.state === "failed" && a.willRetry && latest(row, a.stepId) === a))) row.state = "running";
  else if (row.attempts.some((a) => a.state === "failed" && !a.willRetry)) row.state = "failed";
  else if (row.attempts.length > 0) row.state = "done";
}

/** The latest attempt of `stepId` in `row`. */
function latest(row: NodeRun, stepId: string): StepAttempt | undefined {
  for (let i = row.attempts.length - 1; i >= 0; i--) if (row.attempts[i].stepId === stepId) return row.attempts[i];
  return undefined;
}

/** Every node's run so far, from the run's events in stream order. */
export function workflowRunModel(events: readonly RunEvent[]): WorkflowRunModel {
  const nodes = new Map<string, NodeRun>();
  const nodeOfStep = new Map<string, string>();
  const nodeOfChild = new Map<string, string>();
  // Children that named only their step, until that step's start names its node.
  const childrenOfStep = new Map<string, string[]>();
  // The current block: its children that named nothing, and the nodes that parked on children after it.
  let unnamed: string[] = [];
  const parked = new Set<string>();
  let lastType: string | null = null;
  const closeBlock = () => {
    if (parked.size === 1) {
      const [node] = parked;
      for (const child of unnamed) nodeOfChild.set(child, node);
    }
    unnamed = [];
    parked.clear();
  };
  let waiting: WorkflowRunModel["waiting"] = null;
  let stopped = false;
  let stoppedAs: WorkflowRunModel["stoppedAs"] = null;
  for (const event of events) {
    const p = (event.payload ?? {}) as Record<string, unknown>;
    const stepId = str(p.step_id);
    const previous = lastType;
    lastType = event.type;
    switch (event.type) {
      case "run.step.started": {
        const nodeId = str(p.node_id);
        if (!stepId || !nodeId) break;
        nodeOfStep.set(stepId, nodeId);
        for (const child of childrenOfStep.get(stepId) ?? []) nodeOfChild.set(child, nodeId);
        childrenOfStep.delete(stepId);
        const row = nodeRun(nodes, nodeId);
        row.attempts.push({
          stepId,
          itemIndex: int(p.item_index),
          attempt: int(p.attempt) ?? 1,
          state: "running",
          startedAt: event.time,
          endedAt: null,
          errorCode: null,
          errorMessage: null,
          willRetry: false,
          input: dataOf(p.input, p.input_ref),
          output: undefined,
        });
        settle(row);
        break;
      }
      case "run.step.succeeded":
      case "run.step.failed": {
        const nodeId = stepId ? nodeOfStep.get(stepId) : undefined;
        if (!stepId || !nodeId) break;
        const row = nodeRun(nodes, nodeId);
        const attempt = latest(row, stepId);
        if (!attempt) break;
        attempt.endedAt = event.time;
        if (event.type === "run.step.succeeded") {
          attempt.state = "done";
          attempt.output = dataOf(p.output, p.output_refs);
        } else {
          attempt.state = "failed";
          attempt.errorCode = errorCodeOf(p.error);
          attempt.errorMessage = errorMessageOf(p.error);
          attempt.willRetry = p.will_retry === true;
          if (!attempt.willRetry) row.state = "failed";
        }
        settle(row);
        break;
      }
      case "run.step.skipped": {
        const nodeId = str(p.node_id);
        if (!nodeId) break;
        if (stepId) nodeOfStep.set(stepId, nodeId);
        const row = nodeRun(nodes, nodeId);
        row.state = "skipped";
        row.skipReason = str(p.reason);
        break;
      }
      case "run.child.started": {
        const child = str(p.child_run_id);
        if (!child) break;
        // A child after any other event starts a new block: the one before is complete (one commit, one transaction).
        if (previous !== "run.child.started") closeBlock();
        const nodeId = str(p.node_id) ?? (stepId ? nodeOfStep.get(stepId) : undefined);
        if (nodeId) nodeOfChild.set(child, nodeId);
        else if (stepId) childrenOfStep.set(stepId, [...(childrenOfStep.get(stepId) ?? []), child]);
        else unnamed.push(child);
        break;
      }
      case "run.step.waiting": {
        if (p.kind !== "children" || unnamed.length === 0) break;
        const nodeId = str(p.node_id) ?? (stepId ? nodeOfStep.get(stepId) : undefined);
        // A step whose node is not known makes the block uncertain: it counts as a node of its own.
        parked.add(nodeId ?? `?${stepId ?? ""}`);
        break;
      }
      case "run.run.waiting": {
        const actionId = str(p.pending_action_id);
        waiting = actionId ? { actionId, stepId: str(p.step_id), nodeId: str(p.node_id) } : null;
        break;
      }
      case "run.run.resumed": {
        waiting = null;
        break;
      }
      case "run.run.failed":
      case "run.run.timed_out":
      case "run.run.cancelled": {
        const end = event.type === "run.run.cancelled" ? "skipped" : "failed";
        waiting = null;
        stopped = true;
        stoppedAs = end;
        for (const row of nodes.values()) {
          if (row.state !== "running") continue;
          for (const a of row.attempts) if (a.state === "running") a.state = "failed";
          row.state = end;
        }
        break;
      }
      case "run.log.appended": {
        const nodeId = stepId ? nodeOfStep.get(stepId) : undefined;
        const line = typeof p.line === "string" ? p.line : null;
        if (!nodeId || line === null) break;
        nodeRun(nodes, nodeId).logs.push({ time: event.time, line });
        break;
      }
    }
  }
  closeBlock();
  return { nodes, nodeOfStep, nodeOfChild, waiting, stopped, stoppedAs };
}

/** What the view shows for one node: its state, the request it waits on, and its items so far. */
export interface NodeView {
  state: RunNodeState;
  /** Set only on the node whose step owns the pending action the run waits on. */
  pendingActionId: string | null;
  /** A per-item node not yet confirmed finished: items ended well of items known. */
  progress: { done: number; total: number } | null;
}

const WAITING_VIEW: NodeView = Object.freeze({ state: "waiting", pendingActionId: null, progress: null }) as NodeView;
const DONE_STATUSES: ReadonlySet<string> = new Set(["succeeded", "done"]);

export interface ResolveInput {
  /** Every node of the graph (or every node the events named, when there is no graph). */
  nodeIds: readonly string[];
  edges: readonly { from_node: string; to_node: string }[];
  /** `listRunSteps` rows, when read. */
  steps: readonly StepRow[] | undefined;
  /** The run's status: a succeeded run finished every node it reached. */
  runSucceeded: boolean;
  /** The step that owns the pending action, read from the action when the event did not name it. */
  actionStepId: string | null;
  /**
   * A request one of the run's agent steps holds on its own run while the workflow waits on it (oaf-ui#157): that
   * node waits for a person, not "Working". `null` when there is none, or while it is not known.
   */
  childAsk?: { nodeId: string; actionId: string } | null;
}

/** The node that owns the pending action the run waits on, or `null` while it is not known. */
export function waitingNode(model: WorkflowRunModel, actionStepId: string | null): string | null {
  const w = model.waiting;
  if (!w) return null;
  if (w.nodeId) return w.nodeId;
  const step = w.stepId ?? actionStepId;
  return step ? (model.nodeOfStep.get(step) ?? null) : null;
}

/** Each node's view, from the events and what the server says about its steps (see the head). */
export function resolveNodes(model: WorkflowRunModel, input: ResolveInput): Record<string, NodeView> {
  const after = new Map<string, string[]>();
  for (const e of input.edges) after.set(e.from_node, [...(after.get(e.from_node) ?? []), e.to_node]);
  const owner = waitingNode(model, input.actionStepId);
  const out: Record<string, NodeView> = {};
  for (const id of input.nodeIds) {
    const row = model.nodes.get(id);
    if (!row) {
      out[id] = WAITING_VIEW;
      continue;
    }
    let state = row.state;
    let progress: NodeView["progress"] = null;
    const perItem = row.attempts.some((a) => a.itemIndex !== null);
    if (perItem && (state === "running" || state === "done")) {
      const rows = (input.steps ?? []).filter((r) => r.nodeId === id);
      const confirmed =
        input.runSucceeded ||
        (after.get(id) ?? []).some((next) => model.nodes.has(next)) ||
        rows.some((r) => r.itemIndex === null && r.status !== null && DONE_STATUSES.has(r.status));
      if (!confirmed) {
        const latest = new Map<number, StepAttempt>();
        for (const a of row.attempts) if (a.itemIndex !== null) latest.set(a.itemIndex, a);
        const items = new Set<number>(latest.keys());
        for (const r of rows) if (r.itemIndex !== null) items.add(r.itemIndex);
        const done = [...latest.values()].filter((a) => a.state === "done").length;
        if (!model.stopped) {
          state = "running";
          progress = { done, total: items.size };
        } else if (done < items.size) {
          // A run that stopped has nothing working, so the badge never says Running. A per-item step stays
          // done only when every item known to it is done; otherwise it takes the run's end (skipped when
          // cancelled, failed otherwise) and keeps "n of m", so it never reads Done for items that never ran.
          state = model.stoppedAs ?? "failed";
          progress = { done, total: items.size };
        }
      }
    }
    const open = state === "running" && row.attempts.some((a) => a.endedAt === null);
    const waits = owner === id && open;
    const stepAsks = !waits && open && input.childAsk?.nodeId === id;
    const pendingActionId = waits ? model.waiting!.actionId : stepAsks ? input.childAsk!.actionId : null;
    out[id] = { state: waits || stepAsks ? "waiting_for_person" : state, pendingActionId, progress };
  }
  return out;
}

/** Each node's state for the canvas, from the views. */
export function nodeStates(views: Readonly<Record<string, NodeView>>): Record<string, RunNodeState> {
  const out: Record<string, RunNodeState> = {};
  for (const [id, v] of Object.entries(views)) out[id] = v.state;
  return out;
}

/** A node's totals across its attempts: first start, last end and retries. */
export function nodeTotals(row: NodeRun | undefined): { startedAt: string | null; endedAt: string | null; retries: number } {
  if (!row || row.attempts.length === 0) return { startedAt: null, endedAt: null, retries: 0 };
  const startedAt = row.attempts[0].startedAt;
  const open = row.attempts.some((a) => a.endedAt === null);
  const endedAt = open ? null : row.attempts.reduce<string | null>((m, a) => (a.endedAt !== null && (m === null || a.endedAt > m) ? a.endedAt : m), null);
  const retries = row.attempts.filter((a) => a.attempt > 1).length;
  return { startedAt, endedAt, retries };
}

/**
 * How long a step took, from its rows' own timing (M09 `Step.started_at`, `Step.ended_at`; review #285 P2-C): from the
 * first row's start to the last row's end, over its attempts and items. A row still open counts up to `now` while the
 * step works (`working`), and leaves the time unknown otherwise. `null` when no row has a start: a row without timing
 * shows no duration, never one made up from elsewhere.
 */
export function stepRowsMs(rows: readonly Pick<StepRow, "startedAt" | "endedAt">[], now: number, working: boolean): number | null {
  const starts = rows.map((r) => (r.startedAt === null ? NaN : Date.parse(r.startedAt))).filter(Number.isFinite);
  if (starts.length === 0) return null;
  const start = Math.min(...starts);
  const open = rows.some((r) => r.startedAt !== null && r.endedAt === null);
  if (open) return working ? Math.max(0, now - start) : null;
  const ends = rows.map((r) => (r.endedAt === null ? NaN : Date.parse(r.endedAt))).filter(Number.isFinite);
  return ends.length === 0 ? null : Math.max(0, Math.max(...ends) - start);
}

/**
 * One row of `listRunSteps`, read by the fields of the real `Step` (oaf-api's document, `Step` in `schema.d.ts`; M09
 * section 2 *Models*): `id`, `seq`, and the items under `outputs.<port>` as `{count, items}`. A row carries no input,
 * error or `output` (runs step 2e: the fake sent them, so the screen read fields the service never sends).
 *
 * Each field is read for what it is and anything else is ignored; a field that is missing or of another type reads
 * as absent rather than as a value this screen made up.
 */
export interface StepRow {
  stepId: string | null;
  nodeId: string | null;
  itemIndex: number | null;
  attempt: number | null;
  status: string | null;
  /** The items of the row's port (`port`, else `main`, else its only port), as a `run.step.succeeded` event's
   * `output` reads: the list of items; `{ref}` when they are kept by reference. Undefined when the row keeps none
   * (summary-only, not ended, or ended with no items: `outputs` is `{}`). */
  output: unknown;
  hasOutput: boolean;
  /** The row's place in the run (M09 `Step.seq`, strictly increasing), when the service gives it. */
  seq?: number | null;
  /** When the row started and ended (M09 `Step.started_at`, `null` while queued; `Step.ended_at`, `null` until it
   * ends): the step's duration (`stepRowsMs`). */
  startedAt: string | null;
  endedAt: string | null;
  /** The row's items by output port as the service sends them (M09 `Step.outputs`: `{<port>: {count, items}}`). */
  outputs?: unknown;
}

/**
 * A row's `outputs` as the screen shows a step's output, the way its `run.step.succeeded` event's `output` is read
 * (`dataOf`): the live service sends there the plain list of the port's items, not a map by port (review #284, 94 of
 * 94 events on the instance). The row's own port is taken, else `main`, else the only port it has.
 */
function outputOfRow(outputs: unknown, port: string | null): unknown {
  if (outputs === null || typeof outputs !== "object" || Array.isArray(outputs)) return undefined;
  const byPort = outputs as Record<string, unknown>;
  const names = Object.keys(byPort);
  const name = port !== null && port in byPort ? port : "main" in byPort ? "main" : names.length === 1 ? names[0] : undefined;
  const value = name === undefined ? undefined : byPort[name];
  if (value === null || typeof value !== "object") return undefined;
  const items = (value as { items?: unknown }).items;
  if (Array.isArray(items)) return items;
  if (items !== null && typeof items === "object") return { ref: items };
  return value;
}

export function stepRowOf(raw: Record<string, unknown>): StepRow {
  const output = outputOfRow(raw.outputs, str(raw.port));
  return {
    stepId: str(raw.id),
    nodeId: str(raw.node_id),
    itemIndex: int(raw.item_index),
    attempt: int(raw.attempt),
    status: str(raw.status),
    output,
    hasOutput: output !== undefined,
    seq: int(raw.seq),
    startedAt: str(raw.started_at),
    endedAt: str(raw.ended_at),
    outputs: raw.outputs,
  };
}

/** A step kind that runs an agent, whose model calls its agent run counts (M08: `agent.published`, `agent.quick`). */
export function callsModel(slug: string): boolean {
  return slug.startsWith("agent.");
}
