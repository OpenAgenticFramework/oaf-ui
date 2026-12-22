// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **M08 over the generated client**: the workflow types the screens read, their cache keys, the
 * actions `listRoles` names, and `ApiDraftSource`, the canvas's `WorkflowDraftSource` over oaf-api's
 * workflow operations (oaf-api#57). It maps one to one, as `src/ds/canvas/draft.ts` lays out:
 *
 * - `listNodeKinds()` → `listNodeKinds`, every page.
 * - `load()`          → `getWorkflow`: its `graph`, its `revision` and its `problems`.
 * - `save(g, rev)`    → `updateWorkflowDraft` with `If-Match: "<rev>"` and `{graph}` alone, so a
 *                       field this screen does not edit is never overwritten with what it last read.
 *                       Graph problems come back in `problems` and the save is kept (P4S-22); a
 *                       refusal is a `DraftSaveError` with the API's code.
 *
 * **`If-Match` is the revision** the last answer carried, in quotes: the service reads only the
 * revision from `If-Match` (a whole tag or a bare revision). The ETag itself is `"<revision>-<lock>"`
 * (it covers the edit lock too, for the viewers' poll), so it is handed on with every answer to
 * `onWorkflow`, which is how the editor's cache, and so the read-only view a lost lock falls back to,
 * stays at the newest saved revision with the tag to poll from.
 */
import type { components } from "../../api/schema";
import type { LiveVersionFields } from "../../api/liveVersion";
import type { ApiClient } from "../../api/client";
import { DraftSaveError, type DraftSnapshot, type WorkflowDraftSource } from "../../ds/canvas/draft";
import type { GraphProblem, WorkflowGraph } from "../../ds/canvas/graph";
import type { NodeKind } from "../../ds/canvas/nodeKinds";
import { asErrorBody } from "../../api/errors";

/** The current draft's latest completed test (OpenAgenticFramework#628): what publish decides on. */
export type LastTest = { run_id: string; outcome: "passed" | "failed"; finished_at: string };

/**
 * The workflow, with the fields #597 adds for changing a published one and #628's `last_test` (read
 * before the pin carries them).
 */
export type Workflow = components["schemas"]["Workflow"] & Partial<LiveVersionFields> & { last_test?: LastTest | null };

/**
 * Why publish would refuse this draft (OpenAgenticFramework#628, `workflow.test_not_passed`): its latest
 * completed test failed, or it has none. `null` when the latest test passed, or when the service does
 * not say (an older one, which sends no `last_test`), so nothing is claimed it did not say.
 */
export function testGateOf(workflow: Workflow): { reason: "last_test_failed" | "no_passing_test"; runId?: string } | null {
  if (!("last_test" in workflow) || workflow.last_test === undefined) return null;
  const last = workflow.last_test;
  if (last === null) return { reason: "no_passing_test" };
  return last.outcome === "passed" ? null : { reason: "last_test_failed", runId: last.run_id };
}
/** Waits, from the end of a test run, before the workflow is read again for the test the service recorded. */
export const TEST_REREAD_MS = [500, 1500, 3500, 7500];
/** With `trio` (oaf-api#164): `api/workflowTrio.ts` holds it until the contract sync. */
export type { WorkflowSummary } from "../../api/workflowTrio";
export type WorkflowVersionSummary = components["schemas"]["WorkflowVersionSummary"];
type ApiGraph = components["schemas"]["WorkflowGraph"];

/** M08's actions as `listRoles` names them (`oaf_kernel.contracts.m08_workflows.ACTIONS`). */
export const WORKFLOW_EDIT = "workflow.edit";
export const WORKFLOW_DELETE = "workflow.delete";
/** `publishWorkflow`, `stopWorkflow` and `rollbackWorkflow`. */
export const WORKFLOW_PUBLISH = "workflow.publish";
export const WORKFLOW_LOCK_TAKEOVER = "workflow.lock_takeover";

export const workflowKey = (id: string) => ["workflow", id] as const;
/** Under the workflow's own key, so whatever reads the workflow again (a publish) reads its versions too. */
export const workflowVersionsKey = (id: string) => ["workflow", id, "versions"] as const;
export const NODE_KINDS_KEY = ["node-kinds"] as const;

/** `listNodeKinds` pages are at most 200 (the kernel's page bound). */
const KINDS_PAGE = 200;

/** What `If-Match` sends for `revision`. */
export const revisionTag = (revision: number) => `"${revision}"`;

/** Every installed node kind, every version: all of `listNodeKinds`' pages. */
export async function listAllNodeKinds(client: ApiClient): Promise<NodeKind[]> {
  const out: NodeKind[] = [];
  let cursor: string | undefined;
  // Bounded: the catalogue is thirty kinds today; fifty pages of two hundred is far past any.
  for (let page = 0; page < 50; page++) {
    const { data, error } = await client.GET("/v1/node-kinds", { params: { query: { limit: KINDS_PAGE, cursor } } });
    if (!data) throw error;
    out.push(...(data.items as NodeKind[]));
    if (!data.next_cursor) return out;
    cursor = data.next_cursor;
  }
  return out;
}

/** The canvas's graph is the contract's, with the fields that have defaults left optional. */
const toApi = (graph: WorkflowGraph) => graph as unknown as ApiGraph;
const fromApi = (graph: ApiGraph) => graph as unknown as WorkflowGraph;

export function snapshotOf(workflow: Workflow): DraftSnapshot {
  return { graph: fromApi(workflow.graph), revision: workflow.revision, problems: workflow.problems as GraphProblem[] };
}

export class ApiDraftSource implements WorkflowDraftSource {
  private readonly client: ApiClient;
  private readonly workflowId: string;
  private readonly onWorkflow: (workflow: Workflow, etag: string | null) => void;

  constructor(client: ApiClient, workflowId: string, onWorkflow: (workflow: Workflow, etag: string | null) => void = () => undefined) {
    this.client = client;
    this.workflowId = workflowId;
    this.onWorkflow = onWorkflow;
  }

  listNodeKinds(): Promise<NodeKind[]> {
    return listAllNodeKinds(this.client);
  }

  async load(): Promise<DraftSnapshot> {
    const { data, error, response } = await this.client.GET("/v1/workflows/{workflow_id}", { params: { path: { workflow_id: this.workflowId } } });
    if (!data) throw new DraftSaveError(asErrorBody(error).error.code);
    this.onWorkflow(data, response.headers.get("etag"));
    return snapshotOf(data);
  }

  async save(graph: WorkflowGraph, revision: number): Promise<DraftSnapshot> {
    const { data, error, response } = await this.client.PATCH("/v1/workflows/{workflow_id}", {
      params: { path: { workflow_id: this.workflowId }, header: { "if-match": revisionTag(revision) } },
      body: { graph: toApi(graph) },
    });
    if (!data) throw new DraftSaveError(asErrorBody(error).error.code);
    this.onWorkflow(data, response.headers.get("etag"));
    return snapshotOf(data);
  }
}
