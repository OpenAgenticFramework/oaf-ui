// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { NODE_HEIGHT, NODE_WIDTH, type WorkflowGraph } from "../../ds/canvas";
import { downRoute, facingSides, lanePath, LANE_OFFSET } from "./RunCanvas";
import { bandedGraph, columnsFor, columnsOf, CONTROLS_ROOM, fitIn, MAX_STAGE, MIN_FIT_ZOOM, MIN_STAGE, READABLE, stageHeightFor } from "./runLayout";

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
  // Three steps to a band, the next two under them; the second band runs back (oaf-ui#176), starting under
  // the end of the first, so the step after the turn is straight below the one before it.
  expect(columnsFor(width)).toBe(3);
  const at = Object.fromEntries(drawn.nodes.map((n) => [n.id, n.position]));
  expect(at.s0.y).toBe(at.s2.y);
  expect(at.s3.y).toBeGreaterThan(at.s2.y + NODE_HEIGHT);
  expect([at.s0.x < at.s1.x, at.s1.x < at.s2.x, at.s3.x > at.s4.x]).toEqual([true, true, true]);
  expect(at.s3.x).toBe(at.s2.x);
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

test("the bands snake: every other band runs right to left, and each turn goes straight down (oaf-ui#176)", () => {
  const drawn = bandedGraph(chain(8), 3);
  const at = Object.fromEntries(drawn.nodes.map((n) => [n.id, n.position]));
  const step = NODE_WIDTH + 72;
  expect([at.s0.x, at.s1.x, at.s2.x]).toEqual([0, step, 2 * step]);
  expect([at.s3.x, at.s4.x, at.s5.x]).toEqual([2 * step, step, 0]);
  // The third band runs ahead again, starting under the end of the second.
  expect([at.s6.x, at.s7.x]).toEqual([0, step]);
  // Without the snake every band runs ahead (what the run page drew before).
  const flat = Object.fromEntries(bandedGraph(chain(8), 3, { snake: false }).nodes.map((n) => [n.id, n.position]));
  expect([flat.s3.x, flat.s4.x, flat.s5.x]).toEqual([0, step, 2 * step]);
});

test("at one column per band the steps form a single top-to-bottom column, each edge joining bottom to top", () => {
  const drawn = bandedGraph(chain(4), 1);
  const at = drawn.nodes.map((n) => n.position);
  expect(new Set(at.map((p) => p.x))).toEqual(new Set([0]));
  for (let i = 1; i < at.length; i++) expect(at[i].y).toBeGreaterThan(at[i - 1].y + NODE_HEIGHT);
  const box = (i: number) => ({ ...at[i], width: NODE_WIDTH, height: NODE_HEIGHT });
  for (let i = 1; i < at.length; i++) expect(facingSides(box(i - 1), box(i))).toBe("down");
});

test("each edge of a banded drawing leaves by the side facing the next step: ahead, back, or down", () => {
  const box = (x: number, y: number) => ({ x, y, width: NODE_WIDTH, height: NODE_HEIGHT });
  expect(facingSides(box(0, 0), box(296, 0))).toBe("ahead");
  expect(facingSides(box(296, 200), box(0, 200))).toBe("back");
  expect(facingSides(box(592, 0), box(592, 200))).toBe("down");
  // A branch a little lower in the next column is still ahead, not down.
  expect(facingSides(box(0, 0), box(296, 140))).toBe("ahead");
});

test("a downward edge goes straight between adjacent rows, and down a lane past parallel siblings", () => {
  // One column per band of a fan-out: a, then b and c side by side in the graph (rows of one band), then d.
  const at = { a: [0, 0], b: [296, 0], c: [296, 150], d: [592, 0] } as const;
  const nodes = Object.entries(at).map(([id, [x, y]]) => ({ id, kind: { slug: "code.run", version: 1 }, settings: {}, position: { x, y }, mode: "all_items" }));
  const link = (from: string, to: string) => ({ from_node: from, from_port: "main", to_node: to, to_port: "main" });
  const graph = { nodes, edges: [link("a", "b"), link("a", "c"), link("b", "d"), link("c", "d")] } as unknown as WorkflowGraph;
  const drawn = bandedGraph(graph, 1);
  const box = (id: string) => ({ ...drawn.nodes.find((n) => n.id === id)!.position, width: NODE_WIDTH, height: NODE_HEIGHT });
  const othersOf = (...ids: string[]) => drawn.nodes.filter((n) => !ids.includes(n.id)).map((n) => box(n.id));
  // b sits right under a: nothing between, a straight line.
  expect(downRoute(box("a"), box("b"), othersOf("a", "b"))).toBe("straight");
  // c is under b: the line from a would cross b, so it takes the lane; so does b's edge to d past c.
  expect(downRoute(box("a"), box("c"), othersOf("a", "c"))).toBe("lane");
  expect(downRoute(box("b"), box("d"), othersOf("b", "d"))).toBe("lane");
  expect(downRoute(box("c"), box("d"), othersOf("c", "d"))).toBe("straight");
  // The lane runs beside the column, right of every step, and ends on the target's right side.
  const path = lanePath(box("a"), box("c"), box("a").y + NODE_HEIGHT / 2);
  const laneX = NODE_WIDTH + LANE_OFFSET;
  expect(path).toContain(`L ${laneX} `);
  expect(path.endsWith(`L ${NODE_WIDTH} ${box("c").y + NODE_HEIGHT / 2}`)).toBe(true);
});

test("the columns leave the zoom controls their room on narrow stages", () => {
  // The canvas centres the drawing: what is left at each side must hold the controls.
  for (const width of [400, 480, 560, 640, 1004, 1440]) {
    const cols = columnsFor(width);
    const drawingWidth = cols * NODE_WIDTH + (cols - 1) * 72;
    const zoom = Math.min(1, (width * 0.8) / drawingWidth);
    if (cols > 1) expect((width - drawingWidth * zoom) / 2).toBeGreaterThanOrEqual(CONTROLS_ROOM);
  }
  expect(columnsFor(560)).toBe(1);
});

test("in a pane shorter than the drawing, the drawing is fitted whole while a step stays readable (review #279)", () => {
  // The run page at 1280x800 (measured): the main pane is 630 px wide and 280 px tall under its head.
  const width = 630;
  const readable = bandedGraph(chain(), columnsFor(width));
  expect(stageHeightFor(readable, width)).toBeGreaterThan(280);
  // Fitted to the pane: the whole drawing in view, at no less than the canvas's readable floor (0.6).
  const fit = fitIn(chain(), width, 280);
  expect(fit.height).toBe(280);
  expect(fitZoom(bandedGraph(chain(), fit.perBand), width, fit.height)).toBeGreaterThanOrEqual(MIN_FIT_ZOOM);
  // A pane too short for that keeps the readable drawing, which scrolls in it.
  expect(fitIn(chain(), width, 120)).toEqual({ perBand: columnsFor(width), height: stageHeightFor(readable, width) });
  // Not measured yet (a test's document), or tall enough: as before.
  expect(fitIn(chain(), width, 0)).toEqual({ perBand: columnsFor(width), height: stageHeightFor(readable, width) });
  expect(fitIn(chain(), width, 2000).height).toBe(stageHeightFor(readable, width));
});
