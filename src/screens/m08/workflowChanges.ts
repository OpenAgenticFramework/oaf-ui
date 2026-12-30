// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What a publish changes, step by step** (oaf-ui#155): the draft on screen read against the live
 * version's frozen graph (`getWorkflowVersion`). Publish freezes the draft's own nodes and edges
 * (`FrozenWorkflow.nodes`, `edges`), so the two compare as they are: a step is the same step by its id.
 *
 * - **Added** or **removed**: a step id on one side only.
 * - **Changed**: the same id with another kind, other settings, another mode or other error and retry
 *   rules. Where a step sits on the canvas is not a change. A field left out and its default read alike.
 * - **Connections** added or removed, by the contract's edge key; a mapping changed on the same edge is a
 *   change of the step it feeds.
 */
import { edgeKey, type WorkflowEdge, type WorkflowGraph, type WorkflowNode } from "../../ds/canvas/graph";

export interface WorkflowChanges {
  added: WorkflowNode[];
  changed: WorkflowNode[];
  removed: WorkflowNode[];
  connected: WorkflowEdge[];
  disconnected: WorkflowEdge[];
}

/** A value with its object keys in order, so the same content always reads the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** What a step does, without where it is drawn; a rule left out reads as its default. */
function behaviour(node: WorkflowNode): string {
  return canonical({
    kind: node.kind,
    settings: node.settings ?? {},
    mode: node.mode ?? null,
    on_error: node.on_error ?? "stop",
    always_run: node.always_run ?? false,
    retry: node.retry ?? null,
  });
}

/** The mappings into each step, by edge key: a mapping change is the receiving step's. */
function mappingsInto(graph: WorkflowGraph): Map<string, string> {
  const out = new Map<string, string>();
  for (const edge of graph.edges) out.set(edgeKey(edge), canonical(edge.mapping ?? null));
  return out;
}

export function workflowChanges(live: WorkflowGraph, draft: WorkflowGraph): WorkflowChanges {
  const before = new Map(live.nodes.map((n) => [n.id, n]));
  const after = new Map(draft.nodes.map((n) => [n.id, n]));
  const beforeEdges = new Map(live.edges.map((e) => [edgeKey(e), e]));
  const afterEdges = new Map(draft.edges.map((e) => [edgeKey(e), e]));
  const beforeMaps = mappingsInto(live);
  const remapped = new Set(draft.edges.filter((e) => beforeMaps.has(edgeKey(e)) && beforeMaps.get(edgeKey(e)) !== canonical(e.mapping ?? null)).map((e) => e.to_node));

  const added: WorkflowNode[] = [];
  const changed: WorkflowNode[] = [];
  for (const node of after.values()) {
    const old = before.get(node.id);
    if (!old) added.push(node);
    else if (behaviour(old) !== behaviour(node) || remapped.has(node.id)) changed.push(node);
  }
  return {
    added,
    changed,
    removed: [...before.values()].filter((n) => !after.has(n.id)),
    connected: [...afterEdges].filter(([key]) => !beforeEdges.has(key)).map(([, e]) => e),
    disconnected: [...beforeEdges].filter(([key]) => !afterEdges.has(key)).map(([, e]) => e),
  };
}

/** Whether nothing a person would read differs. */
export function noChanges(changes: WorkflowChanges): boolean {
  return Object.values(changes).every((list) => list.length === 0);
}
