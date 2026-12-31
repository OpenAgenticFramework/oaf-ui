// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What an assistant tool call looks like on a run's event stream**, shared by `FakeAgentAssistant`
 * and `FakeWorkflowAssistant` (oaf-ui#57).
 *
 * The box reports every public call its assistant tools make as a **pair** of events
 * (`oaf_box/assistant_tools/executor.py`, `_line`), both named for the **step** that made it:
 *
 * - `run.tool_call.started` carries the request as `input`: `query` and `body` when the call had
 *   them, then always `path` — the operation's path with its identifiers filled in.
 * - `run.tool_call.completed` carries the API's decoded answer as `output`, and `error`: `null` when
 *   the call worked, `{ code }` with the catalogued code when it was refused. A refused call's
 *   `output` is `null`.
 *
 * Neither event carries the operation's **name**, and neither wraps the answer in a `result`. The
 * fake wrote exactly that wrapper, so the builder log's detail was tested against a shape nothing
 * serves and opened empty on every real install (oaf-ui#57). It now sends the pair above, so a test
 * here fails the way the tester did.
 */

/**
 * Each operation an assistant tool wraps, and its method and path template — `OPERATIONS` in the
 * box's `assistant_tools/_api`, for the operations these fakes call. An operation missing from here
 * is a mistake worth seeing rather than hiding, so `assistantRequest` throws on one.
 */
const OPERATIONS: Record<string, readonly [method: string, path: string]> = {
  getAgent: ["GET", "/v1/agents/{agent_id}"],
  createAgent: ["POST", "/v1/agents"],
  updateAgentDraft: ["PATCH", "/v1/agents/{agent_id}"],
  publishAgent: ["POST", "/v1/agents/{agent_id}/publish"],
  startAgentTestRun: ["POST", "/v1/agents/{agent_id}/test-runs"],
  listTools: ["GET", "/v1/tools"],
  listConnections: ["GET", "/v1/connections"],
  createPendingAction: ["POST", "/v1/pending-actions"],
  getPendingAction: ["GET", "/v1/pending-actions/{action_id}"],
  getWorkflow: ["GET", "/v1/workflows/{workflow_id}"],
  createWorkflow: ["POST", "/v1/workflows"],
  updateWorkflowDraft: ["PATCH", "/v1/workflows/{workflow_id}"],
  publishWorkflow: ["POST", "/v1/workflows/{workflow_id}/publish"],
  startWorkflowTestRun: ["POST", "/v1/workflows/{workflow_id}/test-runs"],
  listNodeKinds: ["GET", "/v1/node-kinds"],
};

/** The path `operation` is called at, with the identifiers `input` holds filled in. */
export function assistantPath(operation: string, input: Record<string, unknown>): string {
  const shape = OPERATIONS[operation];
  if (!shape) throw new Error(`fake: no path known for ${operation}`);
  return shape[1].replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(String(input[name] ?? "")));
}

/**
 * One call's request as `run.tool_call.started` carries it: the identifiers go into the path, and
 * what is left is the `query` of a read or the `body` of a write. `path` comes last, as the box
 * writes it, so the detail a reader opens reads the same way.
 */
export function assistantRequest(operation: string, input: Record<string, unknown>): Record<string, unknown> {
  const shape = OPERATIONS[operation];
  if (!shape) throw new Error(`fake: no path known for ${operation}`);
  const [method, template] = shape;
  const rest = { ...input };
  for (const name of template.matchAll(/\{(\w+)\}/g)) delete rest[name[1]];
  const request: Record<string, unknown> = {};
  if (Object.keys(rest).length > 0) request[method === "GET" ? "query" : "body"] = rest;
  request.path = assistantPath(operation, input);
  return request;
}

/** One call's two events, as the box reports a call that worked, or one the platform refused (`error`). */
export function assistantCallEvents(tool: string, request: Record<string, unknown>, output: unknown, error: { code: string } | null = null): { type: string; payload: Record<string, unknown> }[] {
  return [
    { type: "run.tool_call.started", payload: { tool_id: tool, schema_version: 1, input: request, untrusted: false } },
    { type: "run.tool_call.completed", payload: { tool_id: tool, schema_version: 1, output: error ? null : (output ?? null), untrusted: false, error } },
  ];
}
