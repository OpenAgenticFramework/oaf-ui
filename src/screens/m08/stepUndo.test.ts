// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { removeNode, type WorkflowEdge, type WorkflowGraph, type WorkflowNode } from "../../ds/canvas";
import { removedSteps, restoreSteps } from "./stepUndo";

const node = (id: string, x: number, extra: Partial<WorkflowNode> = {}): WorkflowNode => ({
  id,
  kind: { slug: "output.message", version: 1 },
  settings: { subject: `Subject of ${id}` },
  position: { x, y: 10 },
  mode: "per_item",
  ...extra,
});
const edge = (from: string, to: string, extra: Partial<WorkflowEdge> = {}): WorkflowEdge => ({ from_node: from, from_port: "main", to_node: to, to_port: "main", ...extra });

const graph: WorkflowGraph = {
  nodes: [node("a", 0), node("b", 280, { retry: { count: 3, backoff: "fixed", delay_s: 2 }, on_error: "continue", always_run: true }), node("c", 560)],
  edges: [edge("a", "b", { mapping: { fields: { email: "{{ item.email }}" } } }), edge("b", "c"), edge("a", "c")],
};

function without(g: WorkflowGraph, id: string): WorkflowGraph {
  const r = removeNode(g, id);
  if (!r.ok) throw new Error("refused");
  return r.graph;
}

test("a step and the connections that went with it come back exactly, in their places", () => {
  const next = without(graph, "b");
  expect(next.nodes.map((n) => n.id)).toEqual(["a", "c"]);
  expect(next.edges).toHaveLength(1);
  const gone = removedSteps(graph, next);
  expect(gone?.nodes.map((r) => r.node.id)).toEqual(["b"]);
  expect(gone?.edges).toHaveLength(2);
  const back = restoreSteps(next, gone!);
  expect(back).toEqual({ ok: true, graph });
});

test("nothing was removed when only a connection, a move or a setting changed", () => {
  expect(removedSteps(graph, { ...graph, edges: graph.edges.slice(1) })).toBeNull();
  expect(removedSteps(graph, { ...graph, nodes: graph.nodes.map((n) => ({ ...n, position: { x: 1, y: 1 } })) })).toBeNull();
});

test("two steps removed in one gesture come back together", () => {
  const next = without(without(graph, "a"), "c");
  const gone = removedSteps(graph, next)!;
  expect(gone.nodes.map((r) => r.node.id)).toEqual(["a", "c"]);
  expect(restoreSteps(next, gone)).toEqual({ ok: true, graph });
});

test("what was edited after the removal stays when the step comes back", () => {
  const next = without(graph, "b");
  const gone = removedSteps(graph, next)!;
  const later: WorkflowGraph = { ...next, nodes: next.nodes.map((n) => (n.id === "c" ? { ...n, settings: { subject: "Changed since" } } : n)) };
  const back = restoreSteps(later, gone);
  expect(back.ok && back.graph.nodes.map((n) => n.id)).toEqual(["a", "b", "c"]);
  expect(back.ok && back.graph.nodes[2].settings).toEqual({ subject: "Changed since" });
  expect(back.ok && back.graph.nodes[1]).toEqual(graph.nodes[1]);
});

test("a connection whose other step is gone since stays gone, and one already there is not doubled", () => {
  const next = without(graph, "b");
  const gone = removedSteps(graph, next)!;
  const noC = without(next, "c");
  const back = restoreSteps(noC, gone);
  expect(back.ok && back.graph.edges).toEqual([graph.edges[0]]);
  const again = restoreSteps({ ...next, edges: [...next.edges, graph.edges[1]] }, gone);
  expect(again.ok && again.graph.edges.filter((e) => e.from_node === "b" && e.to_node === "c")).toHaveLength(1);
});

test("a name taken by a new step since is not restored over", () => {
  const next = without(graph, "b");
  const gone = removedSteps(graph, next)!;
  const taken = { ...next, nodes: [...next.nodes, node("b", 0)] };
  expect(restoreSteps(taken, gone)).toEqual({ ok: false, taken: ["b"] });
});

test("one of two steps with the same name is told from its twin by position", () => {
  const twin: WorkflowGraph = { nodes: [node("a", 0), node("a", 100, { settings: { subject: "second" } })], edges: [] };
  const r = removeNode(twin, { index: 1 });
  if (!r.ok) throw new Error("refused");
  const gone = removedSteps(twin, r.graph)!;
  expect(gone.nodes).toEqual([{ at: 1, node: twin.nodes[1] }]);
});
