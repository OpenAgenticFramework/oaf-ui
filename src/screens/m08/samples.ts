// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The data the mapping, samples and tests panels read** (Task 6b): pinned samples and workflow tests
 * (oaf-api#59, oaf-api#60; until oaf-api publishes them they come from `openapi/pending.json`), and a
 * workflow's **last run**, whose node outputs are the picker's other source of real fields.
 *
 * The last run is `listRuns(workflow_id, limit 1)`, then `getRun` (whether it kept its data: a
 * summary-only run keeps none, P4S-14, so it gives no fields and no pin) and `listRunSteps`. A node's
 * output items are its succeeded steps' outputs in item order: a step over one item has an object, a
 * step over all items a list (M09 section 1).
 */
import { useQuery } from "@tanstack/react-query";
import { walkPages } from "../../api/paging";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import type { components as pending } from "../../api/schema.pending";
import { nodeOutputItems } from "./runItems";

export { nodeOutputItems };

export type PinnedSample = pending["schemas"]["PinnedSample"];
export type WorkflowTest = pending["schemas"]["WorkflowTest"];
export type WorkflowTestResult = pending["schemas"]["WorkflowTestResult"];
export type ExpressionProblem = pending["schemas"]["ExpressionProblem"];
type Run = components["schemas"]["Run"];

const PAGE = 200;

export const samplesKey = (workflowId: string) => ["workflow-samples", workflowId] as const;
export const workflowTestsKey = (workflowId: string) => ["workflow-tests", workflowId] as const;
export const workflowResultsKey = (workflowId: string) => ["workflow-test-results", workflowId] as const;
export const lastRunKey = (workflowId: string) => ["workflow-last-run", workflowId] as const;

/** Every pinned sample of the workflow. */
export function useSamples(workflowId: string) {
  const client = useApi();
  return useQuery({
    queryKey: samplesKey(workflowId),
    retry: false,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/workflows/{workflow_id}/samples", { params: { path: { workflow_id: workflowId }, query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
}

export interface LastRun {
  run: Run;
  /** `listRunSteps` rows; empty for a run that kept no data. */
  steps: Record<string, unknown>[];
}

/** Whether a run's data can be used: kept, and not summary-only (P4S-14). */
export const dataKept = (run: Pick<Run, "summary_only" | "data_kept">) => !run.summary_only && run.data_kept;

/** The workflow's newest run with its steps, or `null` when it has never run. */
export function useLastRun(workflowId: string) {
  const client = useApi();
  return useQuery({
    queryKey: lastRunKey(workflowId),
    retry: false,
    queryFn: async (): Promise<LastRun | null> => {
      const listed = await client.GET("/v1/runs", { params: { query: { workflow_id: workflowId, limit: 1 } } });
      if (!listed.data) throw listed.error;
      const first = listed.data.items[0];
      if (!first) return null;
      const got = await client.GET("/v1/runs/{run_id}", { params: { path: { run_id: first.id } } });
      if (!got.data) throw got.error;
      if (!dataKept(got.data)) return { run: got.data, steps: [] };
      const steps = await walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/runs/{run_id}/steps", { params: { path: { run_id: first.id }, query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      });
      return { run: got.data, steps };
    },
  });
}

/**
 * How a panel's write keeps the editor's draft in step (a test write moves the draft revision, and
 * publish must name the revision of what is on screen): `flush` saves a pending change first and
 * answers the revision to name (`null` when that save was refused: nothing should follow), and
 * `refresh` reads the workflow again after a write, so the next draft save and the viewers' poll name
 * the new revision and ETag.
 */
export interface DraftSync {
  flush(): Promise<number | null>;
  refresh(): Promise<void>;
}
