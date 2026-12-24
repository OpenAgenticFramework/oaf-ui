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

/** Whether `row` is a `Step` as the service sends it: exactly its fields, each of its type. */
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
    (row.outputs === null || (isObject(row.outputs) && Object.values(row.outputs).every(isPortOutput))) &&
    (row.skip_reason === null || SKIP_REASONS.includes(row.skip_reason as NonNullable<Step["skip_reason"]>)) &&
    strOrNull(row.started_at) &&
    strOrNull(row.ended_at)
  );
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
}

const ENDED: ReadonlySet<Step["status"]> = new Set(["succeeded", "failed", "skipped", "cancelled"]);

/** The `Step` row `seed` becomes in run `runId`, at `seq`, started and ended at `at` (its end only once it has). */
export function stepOf(runId: string, seq: number, seed: StepSeed, at: string, summaryOnly = false): Step {
  const ended = ENDED.has(seed.status);
  const port = seed.port ?? null;
  const outputs = summaryOnly || !ended ? null : (seed.outputs ?? (seed.items ? { [port ?? "main"]: { count: seed.items.length, items: seed.items } } : null));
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
    ended_at: ended ? at : null,
  };
}

/** Changes each inline item of `row` with `change`, on every port: how a harness gives an item its `run`. */
export function mapItems(row: Step, change: (item: Item) => Item): void {
  for (const port of Object.values(row.outputs ?? {})) if ("items" in port && Array.isArray(port.items)) port.items = port.items.map(change);
}
