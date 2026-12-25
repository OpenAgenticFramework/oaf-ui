// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A workflow's agent step and the agent run it started (runs step 2d, the user's decisions 2 and 3 of 2026-12-24).
 *
 * The data, by the M08 contract (OpenAgenticFramework `docs/architecture/contracts/M08-workflows.md`, node kind
 * `agent.published`, and `agent.quick` "the output item as `agent.published`"): each output item of the step is
 * exactly `{answer, data, files, run}` (plus `source`), `run` the agent run it started. The service's step rows
 * carry the items under `outputs.<port>.items` (M09 `Step.outputs`, `ItemsSummary`). The agent run's
 * `parent_run_id` is the workflow run. So:
 * - step to agent run: the `run` of the step's items;
 * - agent run to step: its `parent_run_id`, then the first of that run's step rows (by `seq`) one of whose items
 *   names this run. Steps after the agent step pass its items on (an approval, a write), so they name it too; the
 *   agent step's row is always the earliest.
 * A `run` that is missing, empty or not a run id (a quick agent, an old run), a parent that is not a workflow run,
 * or no step naming the run: no link, and the page says what it said before.
 */
import { useQuery } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import type { ApiClient } from "../../api/client";
import type { Run } from "../../api/runs";
import { stepRowOf, type StepRow } from "./workflowRun";

/** A run id as the service makes them (`run_` and letters or digits). */
const RUN_ID = /^run_[A-Za-z0-9]+$/;

const STEPS_PAGE = 200;
const MAX_STEP_PAGES = 50;

function runIn(item: unknown): string | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const run = (item as { run?: unknown }).run;
  return typeof run === "string" && RUN_ID.test(run) ? run : null;
}

/** A port's items: a list, or `{count, items}` as a row sends them (items kept by reference are not read here). */
function portItems(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object" && Array.isArray((value as { items?: unknown }).items)) return (value as { items: unknown[] }).items;
  return null;
}

/**
 * The runs an output names: each item's own `run` only. An object is read as items by port only when every value is a
 * port's items; any other object is one item, and a run inside its data is not its own (review #285 P3).
 */
function runsIn(output: unknown, out: string[]): void {
  if (Array.isArray(output)) {
    for (const item of output) {
      const run = runIn(item);
      if (run) out.push(run);
    }
    return;
  }
  if (!output || typeof output !== "object") return;
  const own = runIn(output);
  if (own) {
    out.push(own);
    return;
  }
  const ports = Object.values(output).map(portItems);
  if ("run" in output || ports.length === 0 || ports.some((items) => items === null)) return;
  for (const items of ports) runsIn(items, out);
}

/** Whether a row's `outputs` keeps a port's items by reference (M09 `ItemsRef`), which this page does not read. */
function hasItemsByReference(outputs: unknown): boolean {
  if (!outputs || typeof outputs !== "object") return false;
  return Object.values(outputs).some((port) => port !== null && typeof port === "object" && (port as { items?: unknown }).items !== undefined && !Array.isArray((port as { items?: unknown }).items));
}

/**
 * The agent run a step's output names, or null: an output item (`{answer, data, files, run}`), a list of them, the
 * items by port (`{main: [...]}`) or a row's `outputs` (`{main: {count, items}}`), the first item that names one.
 */
export function childRunOf(output: unknown): string | null {
  const out: string[] = [];
  runsIn(output, out);
  return out[0] ?? null;
}

/** Every agent run a step's output names, in item order: an item, a list of items, or the items by port. */
export function runsNamedIn(output: unknown): string[] {
  const out: string[] = [];
  runsIn(output, out);
  return out;
}

/** Every agent run a step row's items name, in item order: its `outputs` as the service sends them. */
export function childRunsOf(row: Pick<StepRow, "outputs">): string[] {
  const out: string[] = [];
  runsIn(row.outputs, out);
  return out;
}

/** Every step row of a run, following the list's cursor (`listRunSteps` pages are at most 200; fifty pages is far
 * past any run the page draws). */
export async function listAllRunSteps(client: ApiClient, runId: string): Promise<StepRow[]> {
  const out: StepRow[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_STEP_PAGES; page++) {
    const { data, error } = await client.GET("/v1/runs/{run_id}/steps", { params: { path: { run_id: runId }, query: { limit: STEPS_PAGE, cursor } } });
    if (!data) throw error;
    out.push(...data.items.map(stepRowOf));
    if (!data.next_cursor) return out;
    cursor = data.next_cursor;
  }
  return out;
}

/** The workflow step that started an agent run: the workflow run, its workflow, and the step's node. */
export interface ParentStep {
  workflowRunId: string;
  workflow: Run["definition"];
  nodeId: string;
}

/** The step of a workflow run that started `run`, or null while unknown or when there is none (see above). */
export function useParentStep(run: Run | undefined): ParentStep | null {
  const client = useApi();
  const parentId = run && run.definition.kind === "agent" ? (run.parent_run_id ?? null) : null;
  // Neither read is repeated when the tab gets focus back (the app's queries never refetch on focus, `createQueryClient`);
  // a minute fresh spares a second pair when the person goes to the parent run and back (review #283 P3).
  const parent = useQuery({
    queryKey: ["parent-run", parentId ?? ""],
    enabled: parentId !== null,
    retry: false,
    staleTime: 60_000,
    queryFn: async (): Promise<Run> => {
      const { data, error } = await client.GET("/v1/runs/{run_id}", { params: { path: { run_id: parentId! } } });
      if (!data) throw error;
      return data;
    },
  });
  const workflowParent = parent.data?.definition.kind === "workflow" ? parent.data : null;
  const steps = useQuery({
    queryKey: ["parent-run-steps", workflowParent?.id ?? ""],
    enabled: workflowParent !== null,
    retry: false,
    staleTime: 60_000,
    queryFn: () => listAllRunSteps(client, workflowParent!.id),
  });
  if (!run || !workflowParent || !steps.data) return null;
  // The earliest row naming the run is the agent step that started it; later ones only passed its items on. An
  // earlier row whose items are kept by reference may be that step, unread: then no link rather than a wrong one.
  const rows = steps.data.map((r, at) => ({ r, order: r.seq ?? at }));
  const first = rows.filter(({ r }) => r.nodeId !== null && childRunsOf(r).includes(run.id)).sort((a, b) => a.order - b.order)[0];
  const unread = first !== undefined && rows.some(({ r, order }) => order < first.order && r.nodeId !== null && hasItemsByReference(r.outputs));
  const row = unread ? undefined : first?.r;
  return row?.nodeId ? { workflowRunId: workflowParent.id, workflow: workflowParent.definition, nodeId: row.nodeId } : null;
}
