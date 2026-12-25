// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The fake's `listRunSteps` rows, in the real `Step` shape.** oaf-api's pinned document (`Step`, `ItemsSummary` and
 * `ItemsRef` in `schema.d.ts`) and M09 section 2 *Models* (OpenAgenticFramework
 * docs/architecture/contracts/M09-orchestrator.md): a row is `id`, `run_id`, `seq`, `node_id`, `parent_step_id`,
 * `item_index`, `attempt`, `status`, `node_finished`, `port`, `outputs`, `skip_reason`, `started_at` and `ended_at`;
 * `outputs` maps each output port to `{count, items}`, the items inline or by reference, and is null on a
 * summary-only run and on a row that has not ended. There is no `input`, `output`, `error` or `step_id`.
 *
 * Harness runs plant a `StepSeed`, and the fake gives the row its `run_id` and `seq` as the service does (M09
 * amendment of 2026-11-19, point 3: the fake's `add_step` assigns `seq`). `isStep` is the shape check the fake runs
 * on every row it lists (review #283 P1-A: rows of another shape passed every test and broke on live data).
 */
import type { components } from "./schema";

export type Step = components["schemas"]["Step"];
export type ItemsSummary = components["schemas"]["ItemsSummary"];
type Item = Record<string, unknown>;

/** Every field of `Step`, once: the type check below fails when the document adds or drops one. */
const STEP_FIELDS = [
  "id",
  "run_id",
  "seq",
  "node_id",
  "parent_step_id",
  "item_index",
  "attempt",
  "status",
  "node_finished",
  "port",
  "outputs",
  "skip_reason",
  "started_at",
  "ended_at",
] as const satisfies readonly (keyof Step)[];
type Unlisted = Exclude<keyof Step, (typeof STEP_FIELDS)[number]>;
const ALL_LISTED: [Unlisted] extends [never] ? true : never = true;
void ALL_LISTED;

const STATUSES: readonly Step["status"][] = ["queued", "running", "waiting", "succeeded", "failed", "skipped", "cancelled"];
const SKIP_REASONS: readonly NonNullable<Step["skip_reason"]>[] = ["no_items", "branch_not_taken", "upstream_skipped", "already_responded"];

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const strOrNull = (v: unknown) => v === null || typeof v === "string";
const intOrNull = (v: unknown) => v === null || isInt(v);

function isItemsRef(v: unknown): boolean {
  return isObject(v) && v.kind === "items_ref" && typeof v.file_id === "string" && isInt(v.count) && isInt(v.size_bytes);
}

/** One port's output: `{count, items}` (`ItemsSummary`), or a file (`FileRef`, serialised with the key `$file`). */
function isPortOutput(v: unknown): boolean {
  if (!isObject(v)) return false;
  if ("$file" in v) return typeof v.$file === "string";
  const keys = Object.keys(v);
  if (keys.length !== 2 || !isInt(v.count) || !("items" in v)) return false;
  return (Array.isArray(v.items) && v.items.every(isObject)) || isItemsRef(v.items);
}

/**
 * Whether `row` is a `Step` as the service sends it: exactly its fields, each of its type. A succeeded row always keeps
 * its port's items, even none (`{main: {count: 0, items: []}}`, oaf-orchestrator `runs/steps.py`); `{}` is a failed,
 * skipped or cancelled row's (review #285 P2-B).
 */
export function isStep(row: unknown): row is Step {
  if (!isObject(row)) return false;
  const keys = Object.keys(row);
  if (keys.length !== STEP_FIELDS.length || !STEP_FIELDS.every((k) => keys.includes(k))) return false;
  return (
    typeof row.id === "string" &&
    typeof row.run_id === "string" &&
    isInt(row.seq) &&
    row.seq >= 1 &&
    strOrNull(row.node_id) &&
    strOrNull(row.parent_step_id) &&
    intOrNull(row.item_index) &&
    isInt(row.attempt) &&
    row.attempt >= 1 &&
    STATUSES.includes(row.status as Step["status"]) &&
    typeof row.node_finished === "boolean" &&
    strOrNull(row.port) &&
    (row.outputs === null || (isObject(row.outputs) && Object.values(row.outputs).every(isPortOutput) && (row.status !== "succeeded" || Object.keys(row.outputs).length > 0))) &&
    (row.skip_reason === null || SKIP_REASONS.includes(row.skip_reason as NonNullable<Step["skip_reason"]>)) &&
    strOrNull(row.started_at) &&
    strOrNull(row.ended_at) &&
    acrossFields(row as Step)
  );
}

/**
 * The rules between a row's fields (M09 `Step`, and the kernel's row check, review #284 P2-C): an item row names its
 * node row and is never `node_finished`; a node row names no parent; a row that has not ended has no outputs and no
 * end. A row has its timing (M09 `Step`: `started_at` is `None` only while `queued`, `ended_at` only until the row
 * ends): one that ran has a start and one that ended has an end, so a fake never shows a step with no time that the
 * service cannot send. A skipped or cancelled row may never have started.
 */
function acrossFields(row: Step): boolean {
  const item = row.item_index !== null;
  if (item !== (row.parent_step_id !== null)) return false;
  if (item && row.node_finished) return false;
  if (!ENDED.has(row.status) && (row.outputs !== null || row.ended_at !== null)) return false;
  if (ENDED.has(row.status) && row.ended_at === null) return false;
  if (row.status !== "queued" && row.status !== "skipped" && row.status !== "cancelled" && row.started_at === null) return false;
  return true;
}

/**
 * The rules across a run's listed rows: each item row's `parent_step_id` is a node row of the same node, listed before
 * it (a lower `seq`). Returns what is wrong, one line per row.
 */
export function checkStepList(rows: readonly Step[]): string[] {
  const wrong: string[] = [];
  for (const row of rows) {
    if (row.parent_step_id === null) continue;
    const node = rows.find((r) => r.id === row.parent_step_id && r.item_index === null);
    if (!node || node.node_id !== row.node_id || node.seq >= row.seq) wrong.push(`item row ${row.id} (seq ${row.seq}) does not name a node row of ${row.node_id} listed before it`);
  }
  return wrong;
}

/** What a step can wait for: oaf-orchestrator `interpreter/frontier.py`, the parked step's `kind`. */
const STEP_WAIT_KINDS: readonly unknown[] = ["children", "timer", "event", "pending_action"];

const STEP_EVENT_FIELDS: Readonly<Record<string, readonly string[]>> = {
  "run.step.started": ["run_id", "step_id", "node_id", "item_index", "attempt", "input", "input_ref"],
  "run.step.succeeded": ["run_id", "step_id", "node_id", "attempt", "output", "output_refs", "port"],
  "run.step.failed": ["run_id", "step_id", "node_id", "attempt", "error", "will_retry"],
  "run.step.skipped": ["run_id", "step_id", "node_id", "reason"],
  "run.step.waiting": ["step_id", "node_id", "kind"],
};

/**
 * Whether a `run.step.*` event has the fields of M09's event table (OpenAgenticFramework
 * docs/architecture/contracts/M09-orchestrator.md, lines 1384-1387) or of what oaf-orchestrator sends (interpreter.py
 * `_started`, `_emit`, `report`, `_fail_at`, `_fail_loop`, `_park`), and no other. The orchestrator adds fields the
 * table leaves out: `node_id` and `attempt` on a succeeded or failed step, a succeeded step's `port` and
 * `output_refs` (its ports kept by reference, `ItemsRef`), a started step's `input` and `input_ref`, and the
 * `run.step.waiting` event; a loop's failure may name no step. A succeeded step always names its node and attempt, and
 * its `output` is its ports' items as one list, as every live event read in reviews #284 and #285 was; a port kept by
 * reference is named in `output_refs`, never in `output` (a summary-only run's has none). The table's `duration_ms`
 * and `tokens` are refused: the service never sends them (review #285 P2-B), so a fake that did would show the screen
 * a fact the live page never has.
 */
export function isStepEvent(event: unknown): boolean {
  if (!isObject(event) || typeof event.type !== "string" || !isObject(event.payload)) return false;
  const fields = STEP_EVENT_FIELDS[event.type];
  if (!fields) return !event.type.startsWith("run.step.");
  const p = event.payload;
  if (!Object.keys(p).every((k) => fields.includes(k) && p[k] !== undefined)) return false;
  if (typeof p.step_id !== "string" && !(event.type === "run.step.failed" && p.step_id === null)) return false;
  const attempt = p.attempt === undefined || (isInt(p.attempt) && p.attempt >= 1);
  const node = p.node_id === undefined || typeof p.node_id === "string";
  switch (event.type) {
    case "run.step.started":
      return isInt(p.attempt) && p.attempt >= 1 && (p.node_id === undefined || strOrNull(p.node_id)) && (p.item_index === undefined || intOrNull(p.item_index)) && (p.input_ref === undefined || isItemsRef(p.input_ref));
    case "run.step.succeeded":
      return (
        isInt(p.attempt) &&
        p.attempt >= 1 &&
        typeof p.node_id === "string" &&
        (p.output === undefined || p.output === null || (Array.isArray(p.output) && p.output.every(isObject))) &&
        (p.output_refs === undefined || (isObject(p.output_refs) && Object.values(p.output_refs).every(isItemsRef))) &&
        (p.port === undefined || typeof p.port === "string")
      );
    case "run.step.failed":
      return attempt && node && isObject(p.error) && typeof p.will_retry === "boolean";
    case "run.step.waiting":
      return typeof p.node_id === "string" && STEP_WAIT_KINDS.includes(p.kind);
    default:
      return typeof p.node_id === "string" && SKIP_REASONS.includes(p.reason as NonNullable<Step["skip_reason"]>);
  }
}

/** How a child run can end: `run.child.resolved`'s `outcome` is the child's end (oaf-orchestrator migration 0004f). */
const CHILD_ENDS: readonly unknown[] = ["succeeded", "failed", "cancelled", "timed_out"];
const RUN_ENDS: readonly string[] = ["succeeded", "failed", "cancelled", "timed_out"];

type StreamEvent = { type: string; payload: Record<string, unknown> };

/**
 * What a run's stream must send around an agent step, as every live agent step does (review #286 P2; oaf-orchestrator
 * `children.py`, `interpreter/store.py` `_waiting_event`, migration 0004f), checked over the whole stream so far:
 * - `run.child.started` names its child (`child_run_id`) and says whether it is `awaited`, and comes before the step's
 *   `run.step.waiting` (`kind: "children"`): a step waits only on agent runs already started.
 * - The run itself waits next: the first `run.run.*` event after that step wait is `run.run.waiting` with `wait_kind:
 *   "child"`, naming a child. While that is the run's last wait, the run reads `waiting` (`status`), unless it ended.
 * - Before the step ends, its child's end (`run.child.resolved`, with the child's end as `outcome`) and then the run's
 *   `run.run.resumed` (`wait_kind: "child"`).
 * - A step of an agent node (`agentNodes`) that succeeded waited on its agent run: an agent step without its child's
 *   events is refused. One that failed may not have started one (5 live failed agent steps did not).
 * Returns what is wrong, empty when nothing is.
 */
export function checkAgentWaits(events: readonly StreamEvent[], status: string, agentNodes: ReadonlySet<string> = new Set()): string[] {
  const wrong: string[] = [];
  let childrenStarted = 0;
  let stepWaits = 0;
  let onChild = false;
  const nodeOfStep = new Map<string, string>();
  const waitedAt = new Map<string, number>();
  events.forEach((event, at) => {
    const p = event.payload ?? {};
    const step = typeof p.step_id === "string" ? p.step_id : "";
    switch (event.type) {
      case "run.child.started":
        if (typeof p.child_run_id !== "string" || typeof p.awaited !== "boolean") wrong.push(`run.child.started names its child and says whether it is awaited: ${JSON.stringify(p)}`);
        childrenStarted += 1;
        break;
      case "run.child.resolved":
        if (typeof p.child_run_id !== "string" || !CHILD_ENDS.includes(p.outcome)) wrong.push(`run.child.resolved names its child and how it ended: ${JSON.stringify(p)}`);
        break;
      case "run.run.waiting":
        onChild = p.wait_kind === "child";
        if (onChild && typeof p.child_run_id !== "string") wrong.push(`run.run.waiting on a child names it (child_run_id): ${JSON.stringify(p)}`);
        break;
      case "run.run.resumed":
        onChild = false;
        break;
      case "run.step.started":
        if (typeof p.node_id === "string") nodeOfStep.set(step, p.node_id);
        break;
      case "run.step.waiting": {
        if (p.kind !== "children") break;
        stepWaits += 1;
        if (stepWaits > childrenStarted) wrong.push(`step ${step} waits on agent runs that were not started (no run.child.started before it)`);
        const next = events.slice(at + 1).find((e) => e.type.startsWith("run.run."));
        if (next && !(next.type === "run.run.waiting" && next.payload.wait_kind === "child")) wrong.push(`step ${step} waits on its agent runs, but the run does not wait on a child next (run.run.waiting, wait_kind child)`);
        waitedAt.set(step, at);
        break;
      }
      case "run.step.succeeded":
      case "run.step.failed": {
        const from = waitedAt.get(step);
        if (from === undefined) {
          const node = typeof p.node_id === "string" ? p.node_id : nodeOfStep.get(step);
          if (event.type === "run.step.succeeded" && node !== undefined && agentNodes.has(node)) wrong.push(`agent step ${step} (${node}) succeeded without waiting on an agent run (run.step.waiting, kind children)`);
          break;
        }
        waitedAt.delete(step);
        const between = events.slice(from + 1, at);
        const resolved = between.findIndex((e) => e.type === "run.child.resolved");
        if (resolved < 0 || !between.slice(resolved + 1).some((e) => e.type === "run.run.resumed" && e.payload.wait_kind === "child"))
          wrong.push(`step ${step} ended without its agent run's end (run.child.resolved) and then the run's resume (run.run.resumed, wait_kind child)`);
        break;
      }
    }
  });
  if (onChild && status !== "waiting" && !RUN_ENDS.includes(status)) wrong.push(`the run waits on a child (run.run.waiting, wait_kind child) but reads ${status}, not waiting`);
  return wrong;
}

const failures: string[] = [];
const listeners = new Set<(message: string) => void>();

/** Records a shape the fake refused, for the test or harness reading it to fail on (review #284 P2-B). */
export function recordShapeFailure(message: string): void {
  failures.push(message);
  for (const listener of listeners) listener(message);
}

/** Tells `listener` of each shape refused from now on (the harness sends them to its e2e, review #285 P3). */
export function onShapeFailure(listener: (message: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The shapes refused since the last call, cleared: the test setup's `afterEach` fails the test on any. */
export function takeShapeFailures(): string[] {
  return failures.splice(0);
}

/** The shapes refused so far, not cleared: what a harness page shows its e2e. */
export function shapeFailures(): readonly string[] {
  return failures;
}

/**
 * A row as a harness plants it: the `Step` fields it cares about, and `items`, the step's output items on its `port`
 * (`main` when it chose none). `null` items, or a row that has not ended, keep no `outputs`.
 */
export interface StepSeed {
  id: string;
  node_id: string | null;
  status: Step["status"];
  item_index?: number | null;
  attempt?: number;
  parent_step_id?: string | null;
  node_finished?: boolean;
  port?: string | null;
  skip_reason?: Step["skip_reason"];
  items?: Item[] | null;
  /** The output as the service sends it, when the seed needs more than one port or items by reference. */
  outputs?: Step["outputs"];
  /** How long the step took: its row ends this long after it started. */
  took_ms?: number;
}

const ENDED: ReadonlySet<Step["status"]> = new Set(["succeeded", "failed", "skipped", "cancelled"]);

/** The `Step` row `seed` becomes in run `runId`, at `seq`, started at `at` and ended `took_ms` later (once it has). */
export function stepOf(runId: string, seq: number, seed: StepSeed, at: string, summaryOnly = false): Step {
  const ended = ENDED.has(seed.status);
  const port = seed.port ?? null;
  // A succeeded row keeps its port's items, even none; a failed, skipped or cancelled one keeps `{}` (reviews #284 P2-C
  // and #285 P2-B). null is for a summary-only run and a row that has not ended.
  const items = seed.items ?? (seed.status === "succeeded" ? [] : null);
  const outputs = summaryOnly || !ended ? null : (seed.outputs ?? (items ? { [port ?? "main"]: { count: items.length, items } } : {}));
  return {
    id: seed.id,
    run_id: runId,
    seq,
    node_id: seed.node_id,
    parent_step_id: seed.parent_step_id ?? null,
    item_index: seed.item_index ?? null,
    attempt: seed.attempt ?? 1,
    status: seed.status,
    node_finished: (seed.item_index ?? null) === null && (seed.node_finished ?? ended),
    port,
    outputs,
    skip_reason: seed.status === "skipped" ? (seed.skip_reason ?? "branch_not_taken") : null,
    started_at: seed.status === "queued" ? null : at,
    ended_at: ended ? new Date(Date.parse(at) + (seed.took_ms ?? 0)).toISOString() : null,
  };
}

/** Changes each inline item of `row` with `change`, on every port: how a harness gives an item its `run`. */
export function mapItems(row: Step, change: (item: Item) => Item): void {
  for (const port of Object.values(row.outputs ?? {})) if ("items" in port && Array.isArray(port.items)) port.items = port.items.map(change);
}

/**
 * A made-up node row's status, from all its items (review #285 P3): failed if any failed; working while any is (queued
 * only while all are); once all ended, skipped or cancelled only when all were, else succeeded.
 */
function nodeStatusOf(statuses: readonly Step["status"][]): Step["status"] {
  if (statuses.includes("failed")) return "failed";
  if (statuses.every((s) => s === "queued")) return "queued";
  if (statuses.some((s) => !ENDED.has(s))) return statuses.includes("waiting") && !statuses.includes("running") && !statuses.includes("queued") ? "waiting" : "running";
  for (const all of ["skipped", "cancelled"] as const) if (statuses.every((s) => s === all)) return all;
  return "succeeded";
}

/**
 * A run's rows from its seeds, in order, each item row after the node row it names (M09 `Step`: one node row per node
 * per attempt, `item_index` null; the kernel refuses an item row without one, review #284 P2-C). A seed's item rows
 * that name no parent get one: the node row's status is its items' together (`nodeStatusOf`), and it keeps no items of its
 * own (an empty port once succeeded, `{}` otherwise; whether a live per_item node row repeats its items is not known, and
 * oaf-orchestrator writes no item rows today).
 */
export function stepsOf(runId: string, seeds: readonly StepSeed[], at: string, summaryOnly = false): Step[] {
  const rows: Step[] = [];
  const nodes = new Map<string, StepSeed>();
  const items = new Map<StepSeed, Step["status"][]>();
  const all: StepSeed[] = [];
  for (const seed of seeds) {
    if ((seed.item_index ?? null) === null || seed.parent_step_id) {
      all.push(seed);
      continue;
    }
    const key = `${seed.node_id}\u0000${seed.attempt ?? 1}`;
    let node = nodes.get(key);
    if (!node) {
      node = { id: `${seed.id}_node${seed.attempt ?? 1}`, node_id: seed.node_id, attempt: seed.attempt ?? 1, status: seed.status, items: null };
      nodes.set(key, node);
      items.set(node, []);
      all.push(node);
    }
    items.get(node)!.push(seed.status);
    all.push({ ...seed, parent_step_id: node.id });
  }
  for (const [node, statuses] of items) node.status = nodeStatusOf(statuses);
  all.forEach((seed, n) => rows.push(stepOf(runId, n + 1, seed, at, summaryOnly)));
  return rows;
}
