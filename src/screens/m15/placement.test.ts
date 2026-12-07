// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import type { WorkflowGraph, WorkflowNode } from "../../ds/canvas/graph";
import { layout } from "../../ds/canvas/layout";
import { overlappingNodes, Placement, stackedNodes } from "./placement";

const node = (id: string, x = 0, y = 0): WorkflowNode => ({ id, kind: { slug: "logic.wait", version: 1 }, settings: {}, position: { x, y }, mode: "per_item" });
const chain = (...nodes: WorkflowNode[]): WorkflowGraph => ({
  nodes,
  edges: nodes.slice(1).map((n, i) => ({ from_node: nodes[i].id, from_port: "main", to_node: n.id, to_port: "main" })),
});
const at = (graph: WorkflowGraph, id: string) => graph.nodes.find((n) => n.id === id)!.position;

test("an assistant-built graph, every node on one spot, is laid out with dagre", () => {
  const graph = chain(node("a"), node("b"), node("c"));
  expect([...stackedNodes(graph)].sort()).toEqual(["a", "b", "c"]);
  const drawn = new Placement().draw(graph);
  const laid = layout(graph);
  for (const id of ["a", "b", "c"]) expect(at(drawn, id)).toEqual(laid[id]);
  // Left to right, in the order items flow.
  expect(at(drawn, "a").x).toBeLessThan(at(drawn, "b").x);
  expect(at(drawn, "b").x).toBeLessThan(at(drawn, "c").x);
});

test("a workflow somebody laid out opens as they left it", () => {
  const graph = chain(node("a", 10, 20), node("b", 400, 20));
  const drawn = new Placement().draw(graph);
  expect(drawn).toBe(graph);
});

test("a node the assistant adds later is placed; the nodes already there keep their place", () => {
  const placement = new Placement();
  const first = chain(node("a", 10, 20), node("b", 400, 20));
  placement.draw(first);
  const next = chain(node("a", 10, 20), node("b", 400, 20), node("c"));
  const drawn = placement.draw(next);
  expect(at(drawn, "a")).toEqual({ x: 10, y: 20 });
  expect(at(drawn, "b")).toEqual({ x: 400, y: 20 });
  // Its column is its depth; it moves down only as far as it takes to cover nothing (#646).
  expect(at(drawn, "c").x).toBe(layout(next).c.x);
  expect(at(drawn, "c")).not.toEqual({ x: 0, y: 0 });
  expect(overlappingNodes(drawn).size).toBe(0);
});

test("drawing is idempotent: the same graph twice draws the same (StrictMode renders twice)", () => {
  const placement = new Placement();
  const graph = chain(node("a"), node("b"));
  const once = placement.draw(graph);
  const twice = placement.draw(graph);
  expect(twice).toEqual(once);
});

test("a placed node that has since moved is drawn where it now is", () => {
  const placement = new Placement();
  placement.draw(chain(node("a"), node("b")));
  // The person dragged b, and the save carried its new position.
  const moved = chain(node("a"), node("b", 900, 300));
  expect(at(placement.draw(moved), "b")).toEqual({ x: 900, y: 300 });
});

test("steps the assistant added on top of each other open laid out, none covering another (OpenAgenticFramework#646)", () => {
  const placement = new Placement();
  // Distinct positions, but boxes overlapping on one row: the tester's merge, map, agent and code.
  const graph = chain(node("merge", 0, 0), node("map", 60, 0), node("agent", 120, 10), node("code", 180, 0));
  const drawn = placement.draw(graph);
  expect(overlappingNodes(drawn).size).toBe(0);
  const xs = ["merge", "map", "agent", "code"].map((id) => at(drawn, id).x);
  expect([...xs].sort((a, b) => a - b)).toEqual(xs);
});

test("a node added into a crowded column still lands on a free spot", () => {
  const placement = new Placement();
  // Twelve steps stacked down one column at the new node's depth, nobody's boxes overlapping.
  const column = Array.from({ length: 12 }, (_, i) => node(`s${i}`, 0, i * 100));
  const first: WorkflowGraph = { nodes: column, edges: [] };
  placement.draw(first);
  const drawn = placement.draw({ nodes: [...column, node("late")], edges: [] });
  expect(overlappingNodes(drawn).size).toBe(0);
});
