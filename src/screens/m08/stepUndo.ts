// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Undo for "Remove step" (WF-10). Removing a step takes effect at once, with no confirmation; what it took is
 * kept here so the person can put it back: the step as it was saved (settings, mode, position, retries) and the
 * connections that went with it, each at the place it had in its list. Undo applies to the draft as it is
 * *then*, so what was edited after the removal stays.
 */
import { edgeKey, type WorkflowEdge, type WorkflowGraph, type WorkflowNode } from "../../ds/canvas";

export interface RemovedSteps {
  /** The steps, each with its position in the draft's list of steps, in list order. */
  nodes: { at: number; node: WorkflowNode }[];
  /** The connections that went with them, each with its position in the draft's list of connections. */
  edges: { at: number; edge: WorkflowEdge }[];
}

/**
 * What `next` took out of `before`: steps by name (one name twice takes the first match each time, so a duplicate
 * is told from its twin), and, of the connections gone, those that touched a step that is gone. Null when no
 * step went (a connection alone, a move, a setting).
 */
export function removedSteps(before: WorkflowGraph, next: WorkflowGraph): RemovedSteps | null {
  const left = new Map<string, number>();
  for (const n of next.nodes) left.set(n.id, (left.get(n.id) ?? 0) + 1);
  const nodes: RemovedSteps["nodes"] = [];
  before.nodes.forEach((node, at) => {
    const n = left.get(node.id) ?? 0;
    if (n > 0) left.set(node.id, n - 1);
    else nodes.push({ at, node });
  });
  if (nodes.length === 0) return null;
  const gone = new Set(nodes.map((r) => r.node.id));
  const keep = new Map<string, number>();
  for (const e of next.edges) keep.set(edgeKey(e), (keep.get(edgeKey(e)) ?? 0) + 1);
  const edges: RemovedSteps["edges"] = [];
  before.edges.forEach((edge, at) => {
    const k = edgeKey(edge);
    const n = keep.get(k) ?? 0;
    if (n > 0) keep.set(k, n - 1);
    else if (gone.has(edge.from_node) || gone.has(edge.to_node)) edges.push({ at, edge });
  });
  return { nodes, edges };
}

/** Puts steps and connections back where they were (clamped to the list as it is now), skipping a name now taken. */
export type Restored = { ok: true; graph: WorkflowGraph } | { ok: false; taken: string[] };

export function restoreSteps(current: WorkflowGraph, removed: RemovedSteps): Restored {
  const names = new Set(current.nodes.map((n) => n.id));
  const taken = removed.nodes.filter((r) => names.has(r.node.id)).map((r) => r.node.id);
  if (taken.length > 0) return { ok: false, taken };
  const nodes = [...current.nodes];
  for (const { at, node } of removed.nodes) nodes.splice(Math.min(at, nodes.length), 0, node);
  const have = new Set(nodes.map((n) => n.id));
  const keys = new Set(current.edges.map(edgeKey));
  const edges = [...current.edges];
  for (const { at, edge } of removed.edges) {
    // A connection whose other end has gone since stays gone; one already there is not doubled.
    if (!have.has(edge.from_node) || !have.has(edge.to_node) || keys.has(edgeKey(edge))) continue;
    keys.add(edgeKey(edge));
    edges.splice(Math.min(at, edges.length), 0, edge);
  }
  return { ok: true, graph: { ...current, nodes, edges } };
}
