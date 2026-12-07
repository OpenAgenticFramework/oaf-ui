// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Automatic layout (ADR 0008 point 7) with `@dagrejs/dagre`: for a graph the assistant built or one
 * that was imported. Left to right, in the direction items flow. Returns each node's top-left corner,
 * which is what a node's `position` holds.
 */
import dagre from "@dagrejs/dagre";
import type { NodePosition, WorkflowGraph } from "./graph";

export const NODE_WIDTH = 224;
export const NODE_HEIGHT = 96;

export interface LayoutOptions {
  nodeWidth?: number;
  nodeHeight?: number;
  /** Space between nodes of one rank, and between ranks. */
  nodeGap?: number;
  rankGap?: number;
}

export function layout(graph: WorkflowGraph, opts: LayoutOptions = {}): Record<string, NodePosition> {
  const width = opts.nodeWidth ?? NODE_WIDTH;
  const height = opts.nodeHeight ?? NODE_HEIGHT;
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: "LR", nodesep: opts.nodeGap ?? 40, ranksep: opts.rankGap ?? 72, marginx: 0, marginy: 0 });
  g.setDefaultEdgeLabel(() => ({}));
  const ids = new Set<string>();
  for (const n of graph.nodes) {
    if (ids.has(n.id)) continue; // a duplicate name is a problem the save reports; draw the first
    ids.add(n.id);
    g.setNode(n.id, { width, height });
  }
  graph.edges.forEach((e, i) => {
    // A loop's back edge would pull the body behind its loop; dagre lays out the forward flow.
    if (!ids.has(e.from_node) || !ids.has(e.to_node) || e.to_port === "loop_back") return;
    g.setEdge(e.from_node, e.to_node, {}, String(i));
  });
  dagre.layout(g);
  const out: Record<string, NodePosition> = {};
  for (const id of ids) {
    const p = g.node(id) as { x: number; y: number };
    out[id] = { x: Math.round(p.x - width / 2), y: Math.round(p.y - height / 2) };
  }
  return out;
}

/**
 * An edit of a drawn graph, handed back in terms of the saved one: each node still at the position it
 * was **drawn** at (a layout the host made up) gets its saved position back; a node the person moved
 * keeps where they put it, and a node new in the edit keeps its own. Edges, settings and every other
 * field come from `edited`. So a save carries only positions the API returned or the person set.
 */
export function undisplay(edited: WorkflowGraph, drawn: WorkflowGraph, saved: WorkflowGraph): WorkflowGraph {
  const drawnAt = new Map(drawn.nodes.map((n) => [n.id, n.position]));
  const savedAt = new Map(saved.nodes.map((n) => [n.id, n.position]));
  let changed = false;
  const nodes = edited.nodes.map((n) => {
    const d = drawnAt.get(n.id);
    const s = savedAt.get(n.id);
    if (!d || !s || d.x !== n.position.x || d.y !== n.position.y || (s.x === n.position.x && s.y === n.position.y)) return n;
    changed = true;
    return { ...n, position: s };
  });
  return changed ? { ...edited, nodes } : edited;
}
