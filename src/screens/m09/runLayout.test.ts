// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { NODE_HEIGHT, NODE_WIDTH, type WorkflowGraph } from "../../ds/canvas";
import { bandedGraph, columnsFor, columnsOf, MAX_STAGE, MIN_STAGE, READABLE, stageHeightFor } from "./runLayout";

/** "Website to CSV" as the run page draws it: five steps in one row, 296 px apart. */
function chain(n = 5): WorkflowGraph {
  const nodes = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, kind: { slug: "code.run", version: 1 }, settings: {}, position: { x: i * 296, y: 0 }, mode: "all_items" }));
  const edges = nodes.slice(1).map((node, i) => ({ from_node: nodes[i].id, from_port: "main", to_node: node.id, to_port: "main" }));
  return { nodes, edges } as unknown as WorkflowGraph;
}

/** The zoom the canvas fits `graph` at on a stage `width` × `height` (React Flow: 10% padding a side, at most 1). */
function fitZoom(graph: WorkflowGraph, width: number, height: number): number {
  const xs = graph.nodes.map((n) => n.position.x);
  const ys = graph.nodes.map((n) => n.position.y);
  const w = Math.max(...xs) - Math.min(...xs) + NODE_WIDTH;
  const h = Math.max(...ys) - Math.min(...ys) + NODE_HEIGHT;
  return Math.min(1, (width * 0.8) / w, (height * 0.8) / h);
}

test("five steps on the 1440 run page are drawn at a readable size, in bands that use the height (oaf-ui#145, A10)", () => {
  // The stage of the run page at 1440: about 1000 px wide. As one row, five steps fit at 0.54.
  const width = 1004;
  expect(fitZoom(chain(), width, 480)).toBeLessThan(0.6);
  const drawn = bandedGraph(chain(), columnsFor(width));
  const height = stageHeightFor(drawn, width);
  expect(fitZoom(drawn, width, height)).toBeGreaterThanOrEqual(READABLE);
  // Never shorter than the canvas's own least height (384 px), so it stays inside the Steps card.
  expect(height).toBeGreaterThanOrEqual(MIN_STAGE);
  expect(MIN_STAGE).toBeGreaterThanOrEqual(384);
  // Three steps to a band, the next two under them, each band left to right in the flow's order.
  expect(columnsFor(width)).toBe(3);
  const at = Object.fromEntries(drawn.nodes.map((n) => [n.id, n.position]));
  expect(at.s0.y).toBe(at.s2.y);
  expect(at.s3.y).toBeGreaterThan(at.s2.y + NODE_HEIGHT);
  expect([at.s0.x < at.s1.x, at.s1.x < at.s2.x, at.s3.x < at.s4.x]).toEqual([true, true, true]);
  // The edges are the graph's own: the flow still goes from each step to the next.
  expect(drawn.edges).toEqual(chain().edges);
});

test("a phone's stage draws one step a row, the stage as tall as a screen can hold", () => {
  const width = 326;
  expect(columnsFor(width)).toBe(1);
  const drawn = bandedGraph(chain(), 1);
  expect(new Set(drawn.nodes.map((n) => n.position.x)).size).toBe(1);
  expect(stageHeightFor(drawn, width)).toBe(MAX_STAGE);
});

test("a graph whose columns fit is drawn as it is, and a branch stays one column", () => {
  const graph = chain(3);
  expect(bandedGraph(graph, 3)).toBe(graph);
  const branched = { ...graph, nodes: [...graph.nodes, { ...graph.nodes[1], id: "b", position: { x: 300, y: 140 } }] } as WorkflowGraph;
  expect(columnsOf(branched)).toEqual([["s0"], ["s1", "b"], ["s2"]]);
  const banded = bandedGraph(branched, 2);
  const at = Object.fromEntries(banded.nodes.map((n) => [n.id, n.position]));
  expect(at.b.x).toBe(at.s1.x);
  expect(at.b.y).toBeGreaterThan(at.s1.y);
  // The third column starts the second band, under the tallest column of the first.
  expect(at.s2.y).toBeGreaterThan(at.b.y + NODE_HEIGHT);
});
