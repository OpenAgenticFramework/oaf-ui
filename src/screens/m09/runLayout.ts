// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The run drawing at a size a person can read** (oaf-ui#145, A10).
 *
 * The canvas fits the whole graph to its stage, and a run's steps go left to right: five steps of
 * 224 px with their gaps are about 1400 px wide, so on a 1000 px stage they were drawn at 0.65, their
 * names about 9 px, over a stage mostly empty in height. Here the run page draws the same steps in
 * bands instead: the graph's columns (its steps from left to right, as laid out) are kept in order and
 * wrapped, as many to a band as fit the stage's width at a readable zoom, each band under the one
 * before. The edges are the graph's own, so the direction of the flow (the moving edges, the
 * arrowheads) still reads from each step to the next, and the stage grows to the bands' height.
 *
 * Only what is drawn on the run page changes: nothing here is saved, and a graph whose columns
 * already fit is drawn as it is.
 */
import { NODE_HEIGHT, NODE_WIDTH, type WorkflowGraph } from "../../ds/canvas";

/** The zoom the run drawing aims at: a step's name (14 px at 1) reads at 12.6 px or more. */
export const READABLE = 0.9;
/** The share of the stage the canvas fits the graph into (React Flow's fit leaves 10% on each side). */
const FIT_SHARE = 0.8;
/** Between two steps of a band, and between bands (room for an edge that wraps to the next band). */
export const COLUMN_GAP = 72;
export const ROW_GAP = 40;
export const BAND_GAP = 88;
/**
 * The stage's height: never shorter than the canvas itself (its `min-h-96`, 384 px; a shorter stage let it
 * spill past the Steps card), never taller than a screen can hold.
 */
export const MIN_STAGE = 384;
export const MAX_STAGE = 720;

/** How many columns of steps a stage `width` px wide holds at a readable zoom; at least one. */
export function columnsFor(width: number): number {
  const usable = (width * FIT_SHARE) / READABLE;
  return Math.max(1, Math.floor((usable + COLUMN_GAP) / (NODE_WIDTH + COLUMN_GAP)));
}

/**
 * The graph's columns: its steps grouped by where they stand from left to right. A step starts a new
 * column when it stands half a step or more to the right of the column's first; within a column, the
 * steps keep their order from top to bottom.
 */
export function columnsOf(graph: WorkflowGraph): string[][] {
  const byX = [...graph.nodes].sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);
  const columns: { x: number; nodes: typeof byX }[] = [];
  for (const node of byX) {
    const last = columns.at(-1);
    if (last && node.position.x - last.x < NODE_WIDTH / 2) last.nodes.push(node);
    else columns.push({ x: node.position.x, nodes: [node] });
  }
  return columns.map((c) => [...c.nodes].sort((a, b) => a.position.y - b.position.y).map((n) => n.id));
}

/**
 * `graph` drawn in bands of at most `perBand` columns, or `graph` itself when its columns already fit.
 * Each band's columns are `COLUMN_GAP` apart, its steps `ROW_GAP` apart, and the bands `BAND_GAP` apart.
 */
export function bandedGraph(graph: WorkflowGraph, perBand: number): WorkflowGraph {
  const columns = columnsOf(graph);
  if (columns.length <= perBand) return graph;
  const at = new Map<string, { x: number; y: number }>();
  let top = 0;
  for (let first = 0; first < columns.length; first += perBand) {
    const band = columns.slice(first, first + perBand);
    band.forEach((column, i) => column.forEach((id, row) => at.set(id, { x: i * (NODE_WIDTH + COLUMN_GAP), y: top + row * (NODE_HEIGHT + ROW_GAP) })));
    const tallest = Math.max(...band.map((c) => c.length));
    top += tallest * NODE_HEIGHT + (tallest - 1) * ROW_GAP + BAND_GAP;
  }
  return { ...graph, nodes: graph.nodes.map((n) => ({ ...n, position: at.get(n.id) ?? n.position })) };
}

/** The drawing's extent, from its steps' corners. */
function extent(graph: WorkflowGraph): { width: number; height: number } {
  if (graph.nodes.length === 0) return { width: 0, height: 0 };
  const xs = graph.nodes.map((n) => n.position.x);
  const ys = graph.nodes.map((n) => n.position.y);
  return { width: Math.max(...xs) - Math.min(...xs) + NODE_WIDTH, height: Math.max(...ys) - Math.min(...ys) + NODE_HEIGHT };
}

/**
 * The stage's height for `graph` on a stage `width` px wide: tall enough that the fit is held by the
 * width (at most zoom 1), between `MIN_STAGE` and `MAX_STAGE`.
 */
export function stageHeightFor(graph: WorkflowGraph, width: number): number {
  const { width: w, height: h } = extent(graph);
  if (h === 0) return MIN_STAGE;
  const zoom = Math.min(1, w > 0 ? (width * FIT_SHARE) / w : 1);
  return Math.round(Math.min(MAX_STAGE, Math.max(MIN_STAGE, (h * zoom) / FIT_SHARE)));
}
