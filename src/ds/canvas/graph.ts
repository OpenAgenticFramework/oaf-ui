// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow graph as M08 section 2 defines it (oaf-kernel `contracts/m08_workflows.py`): nodes with a
 * kind and version, settings and a position; edges from an output port to an input port. The UI holds a
 * draft of this shape and edits it with the pure functions below; the API keeps the saved copy and
 * reports its problems (`GraphProblem`, P4S-22). Nothing here evaluates an expression (ADR 0003).
 */
import { portsOf, type NodeKind, type NodeKindIndex, kindOf } from "./nodeKinds";

export type NodeMode = "per_item" | "all_items";

export interface NodeKindRef {
  slug: string;
  version: number;
}

export interface NodePosition {
  x: number;
  y: number;
}

export interface WorkflowNode {
  /** A name unique within the graph, stable across edits (`^[a-z][a-z0-9_]{0,63}$`). */
  id: string;
  kind: NodeKindRef;
  settings: Record<string, unknown>;
  position: NodePosition;
  mode: NodeMode;
  on_error?: "stop" | "continue" | "error_edge";
  always_run?: boolean;
  retry?: { count?: number; backoff?: "fixed" | "exponential"; delay_s?: number; max_delay_s?: number };
}

export interface EdgeMapping {
  fields: Record<string, string>;
}

export interface WorkflowEdge {
  from_node: string;
  from_port: string;
  to_node: string;
  to_port: string;
  /** `null` or absent: items pass unchanged. */
  mapping?: EdgeMapping | null;
}

export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

/**
 * Section 2 *Graph rules*: the reasons, in the order the contract checks them (P4S-22; oaf-kernel
 * `contracts/m08_workflows.py`). The last four were added to the contract later (OpenAgenticFramework#534,
 * #645, #649, #671); `connection_does_not_fit` comes only from a publish or a test freeze, never a draft save.
 */
export const GRAPH_REASONS = [
  "duplicate_node_id",
  "unknown_node_kind",
  "settings_invalid",
  "no_entry_trigger",
  "trigger_has_input",
  "port_not_found",
  "cycle_outside_loop",
  "respond_paths_conflict",
  "deadline_outcome_not_allowed",
  "expression_invalid",
  "agent_task_missing",
  "agent_input_missing",
  "node_unreachable",
  "connection_does_not_fit",
] as const;
export type GraphReason = (typeof GRAPH_REASONS)[number];

/** One problem a draft save (a warning) or a publish (a refusal) reports. */
export interface GraphProblem {
  code: string;
  reason: GraphReason;
  node_id?: string | null;
  edge_index?: number | null;
  /** `graph.<reason>`, or the expression's own code for `expression_invalid`. */
  message_key: string;
  params?: Record<string, unknown>;
}

export const NODE_ID_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
export const MAX_NODES = 500;
export const MAX_EDGES = 2_000;

/** The diff id of an edge (section 2's `Edge.key()`). */
export function edgeKey(edge: WorkflowEdge): string {
  return `${edge.from_node}.${edge.from_port}->${edge.to_node}.${edge.to_port}`;
}

/** What the canvas and the outline can open a panel for. */
export type CanvasTarget = { type: "node"; id: string } | { type: "edge"; index: number };

export type EditRefusal =
  | "name_invalid"
  | "name_taken"
  | "too_many_nodes"
  | "too_many_edges"
  | "unknown_kind"
  | "unknown_node"
  | "port_not_found"
  | "same_node"
  | "already_connected";

export type EditResult = { ok: true; graph: WorkflowGraph } | { ok: false; reason: EditRefusal };

/** The first free name from `base`: `base`, then `base_2`, `base_3`, … */
export function nextNodeId(graph: WorkflowGraph, base: string): string {
  const clean = base.replace(/[^a-z0-9_]/g, "_").replace(/^[^a-z]+/, "") || "step";
  const stem = clean.slice(0, 56);
  const taken = new Set(graph.nodes.map((n) => n.id));
  if (!taken.has(stem)) return stem;
  for (let i = 2; ; i++) {
    const id = `${stem}_${i}`;
    if (!taken.has(id)) return id;
  }
}

/** Adds a node of `kind` (its default mode, empty settings). The name defaults to the kind's own. */
export function addNode(graph: WorkflowGraph, kind: NodeKind, opts: { id?: string; position?: NodePosition } = {}): EditResult {
  if (graph.nodes.length >= MAX_NODES) return { ok: false, reason: "too_many_nodes" };
  const id = opts.id ?? nextNodeId(graph, kind.slug.split(".")[1]);
  if (!NODE_ID_PATTERN.test(id)) return { ok: false, reason: "name_invalid" };
  if (graph.nodes.some((n) => n.id === id)) return { ok: false, reason: "name_taken" };
  const position = opts.position ?? nextPosition(graph);
  const node: WorkflowNode = { id, kind: { slug: kind.slug, version: kind.version }, settings: {}, position, mode: kind.default_mode };
  return { ok: true, graph: { ...graph, nodes: [...graph.nodes, node] } };
}

function nextPosition(graph: WorkflowGraph): NodePosition {
  if (graph.nodes.length === 0) return { x: 0, y: 0 };
  const right = Math.max(...graph.nodes.map((n) => n.position.x));
  const top = Math.min(...graph.nodes.map((n) => n.position.y));
  return { x: right + 280, y: top };
}

/**
 * Which node an edit means: its name, or its position in `graph.nodes` (a draft may hold two nodes
 * with one name, which the save reports as `duplicate_node_id`; the index removes one of them alone).
 */
export type NodeTarget = string | { index: number };

function indexOf(graph: WorkflowGraph, target: NodeTarget): number {
  if (typeof target === "string") return graph.nodes.findIndex((n) => n.id === target);
  return target.index >= 0 && target.index < graph.nodes.length ? target.index : -1;
}

/**
 * Removes a node and every edge touching it. When another node keeps the same name (a duplicate),
 * the edges stay: they now belong to the one that is left.
 */
export function removeNode(graph: WorkflowGraph, target: NodeTarget): EditResult {
  const at = indexOf(graph, target);
  if (at < 0) return { ok: false, reason: "unknown_node" };
  const id = graph.nodes[at].id;
  const nodes = graph.nodes.filter((_, i) => i !== at);
  const stillThere = nodes.some((n) => n.id === id);
  return { ok: true, graph: { nodes, edges: stillThere ? graph.edges : graph.edges.filter((e) => e.from_node !== id && e.to_node !== id) } };
}

/**
 * Connects an output port to an input port. Refuses what can never be right whatever else changes:
 * a port the node does not have, a node to itself, the same connection twice. A cycle is not refused
 * here: the save reports it (`cycle_outside_loop`) and keeps the draft, as the contract says.
 */
export function connect(graph: WorkflowGraph, kinds: NodeKindIndex, edge: WorkflowEdge): EditResult {
  if (graph.edges.length >= MAX_EDGES) return { ok: false, reason: "too_many_edges" };
  const from = graph.nodes.find((n) => n.id === edge.from_node);
  const to = graph.nodes.find((n) => n.id === edge.to_node);
  if (!from || !to) return { ok: false, reason: "unknown_node" };
  if (from.id === to.id) return { ok: false, reason: "same_node" };
  const fromKind = kindOf(kinds, from);
  const toKind = kindOf(kinds, to);
  if (!fromKind || !toKind) return { ok: false, reason: "unknown_kind" };
  if (!portsOf(fromKind, from).outputs.includes(edge.from_port) || !portsOf(toKind, to).inputs.includes(edge.to_port)) {
    return { ok: false, reason: "port_not_found" };
  }
  const key = edgeKey(edge);
  if (graph.edges.some((e) => edgeKey(e) === key)) return { ok: false, reason: "already_connected" };
  const clean: WorkflowEdge = { from_node: edge.from_node, from_port: edge.from_port, to_node: edge.to_node, to_port: edge.to_port };
  return { ok: true, graph: { ...graph, edges: [...graph.edges, clean] } };
}

/** Removes the edge at `index`. */
export function disconnect(graph: WorkflowGraph, index: number): EditResult {
  if (index < 0 || index >= graph.edges.length) return { ok: false, reason: "port_not_found" };
  return { ok: true, graph: { ...graph, edges: graph.edges.filter((_, i) => i !== index) } };
}

/** Removes the first edge with this key (`edgeKey`); unchanged when there is none. */
export function disconnectKey(graph: WorkflowGraph, key: string): WorkflowGraph {
  const at = graph.edges.findIndex((e) => edgeKey(e) === key);
  return at < 0 ? graph : { ...graph, edges: graph.edges.filter((_, i) => i !== at) };
}

export function moveNode(graph: WorkflowGraph, target: NodeTarget, position: NodePosition): WorkflowGraph {
  const at = indexOf(graph, target);
  if (at < 0) return graph;
  return { ...graph, nodes: graph.nodes.map((n, i) => (i === at ? { ...n, position: { x: position.x, y: position.y } } : n)) };
}

/** One step of the outline: the node, its index in `graph.nodes`, and whether its name came earlier. */
export interface OutlineEntry {
  node: WorkflowNode;
  index: number;
  duplicate: boolean;
}

/** Every node, in reading order; a duplicate name follows the node that first had it. */
export function outlineEntries(graph: WorkflowGraph): OutlineEntry[] {
  const first = new Map<string, number>();
  graph.nodes.forEach((n, i) => {
    if (!first.has(n.id)) first.set(n.id, i);
  });
  const out: OutlineEntry[] = [];
  for (const node of readingOrder(graph)) {
    const index = first.get(node.id)!;
    out.push({ node, index, duplicate: false });
    graph.nodes.forEach((n, i) => {
      if (n.id === node.id && i !== index) out.push({ node: n, index: i, duplicate: true });
    });
  }
  return out;
}

export function applyPositions(graph: WorkflowGraph, positions: Readonly<Record<string, NodePosition>>): WorkflowGraph {
  return { ...graph, nodes: graph.nodes.map((n) => (positions[n.id] ? { ...n, position: { ...positions[n.id] } } : n)) };
}

/**
 * The nodes in reading order: a topological order (triggers first, then what each feeds), ties broken
 * by graph order; nodes on a cycle follow in graph order. The outline reads in this order, so a screen
 * reader meets the workflow the way it runs.
 */
export function readingOrder(graph: WorkflowGraph): WorkflowNode[] {
  const order = new Map<string, number>();
  graph.nodes.forEach((n, i) => {
    if (!order.has(n.id)) order.set(n.id, i);
  });
  const unique = graph.nodes.filter((n, i) => order.get(n.id) === i);
  const indegree = new Map(unique.map((n) => [n.id, 0]));
  const next = new Map<string, string[]>();
  for (const e of graph.edges) {
    if (!indegree.has(e.from_node) || !indegree.has(e.to_node) || e.from_node === e.to_node) continue;
    // A loop's back edge does not hold its loop back.
    if (e.to_port === "loop_back") continue;
    indegree.set(e.to_node, (indegree.get(e.to_node) ?? 0) + 1);
    next.set(e.from_node, [...(next.get(e.from_node) ?? []), e.to_node]);
  }
  const ready = unique.filter((n) => indegree.get(n.id) === 0).map((n) => n.id);
  const out: string[] = [];
  const done = new Set<string>();
  while (ready.length) {
    ready.sort((a, b) => order.get(a)! - order.get(b)!);
    const id = ready.shift()!;
    out.push(id);
    done.add(id);
    for (const to of next.get(id) ?? []) {
      const left = indegree.get(to)! - 1;
      indegree.set(to, left);
      if (left === 0) ready.push(to);
    }
  }
  for (const n of unique) if (!done.has(n.id)) out.push(n.id);
  const byId = new Map(unique.map((n) => [n.id, n]));
  return out.map((id) => byId.get(id)!);
}
