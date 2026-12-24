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
 * **The bands snake** (oaf-ui#176): every other band runs right to left, so the edge from the end of one
 * band to the start of the next goes straight down rather than across the whole stage, and every edge
 * stays between neighbours. The run page draws those edges from the side or the bottom of a step that
 * faces the next one (`RunCanvas`), so a band that runs right to left, or a single column, has no loops.
 * **At one column per band** (a phone) the steps form a single top-to-bottom column.
 *
 * **The zoom controls keep their room**: the columns are counted so that the drawing, centred by the
 * canvas's fit, leaves `CONTROLS_ROOM` clear on each side, where React Flow puts its zoom controls.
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
/** Kept clear at each side of the drawing: React Flow's zoom controls (26 px wide, 15 px in) and a gap. */
export const CONTROLS_ROOM = 56;

/** How many columns of steps a stage `width` px wide holds at a readable zoom, its sides kept clear; at least one. */
export function columnsFor(width: number): number {
  const usable = Math.min(width * FIT_SHARE, width - 2 * CONTROLS_ROOM) / READABLE;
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
 * With `snake` (the default) every other band runs right to left, starting under the end of the band
 * above it; at one column per band that is one column, top to bottom.
 */
export function bandedGraph(graph: WorkflowGraph, perBand: number, { snake = true }: { snake?: boolean } = {}): WorkflowGraph {
  const columns = columnsOf(graph);
  if (columns.length <= perBand) return graph;
  const at = new Map<string, { x: number; y: number }>();
  let top = 0;
  for (let first = 0, index = 0; first < columns.length; first += perBand, index++) {
    const band = columns.slice(first, first + perBand);
    const back = snake && index % 2 === 1;
    band.forEach((column, i) => {
      const slot = back ? perBand - 1 - i : i;
      column.forEach((id, row) => at.set(id, { x: slot * (NODE_WIDTH + COLUMN_GAP), y: top + row * (NODE_HEIGHT + ROW_GAP) }));
    });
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

/** The least zoom the run canvas fits at (`readableZoom`: the canvas's `FIT_VIEW_READABLE.minZoom`). */
export const MIN_FIT_ZOOM = 0.6;

/** The zoom the canvas fits `graph` at on a stage `width` x `height` (10% padding a side, at most 1). */
function fitZoom(graph: WorkflowGraph, width: number, height: number): number {
  const { width: w, height: h } = extent(graph);
  return Math.min(1, w > 0 ? (width * FIT_SHARE) / w : 1, h > 0 ? (height * FIT_SHARE) / h : 1);
}

/**
 * How the run drawing is laid out in a pane `room` px tall (review #279, ph3: the whole diagram in view): its steps
 * per band and the stage's height. When the readable drawing (`columnsFor`, `stageHeightFor`) is taller than the
 * pane, the steps per band that fit the pane at the largest zoom are taken, with the stage the pane's height, as long
 * as that zoom is `MIN_FIT_ZOOM` or more; otherwise the readable drawing stays and scrolls in the pane. Not measured
 * (`room` 0, a test's document): the readable drawing.
 */
export function fitIn(graph: WorkflowGraph, width: number, room: number): { perBand: number; height: number } {
  const perBand = columnsFor(width);
  const height = stageHeightFor(bandedGraph(graph, perBand), width);
  if (room <= 0 || height <= room) return { perBand, height };
  let best = { perBand, zoom: 0 };
  for (let n = 1; n <= Math.max(1, graph.nodes.length); n++) {
    const zoom = fitZoom(bandedGraph(graph, n), width, room);
    if (zoom > best.zoom) best = { perBand: n, zoom };
  }
  return best.zoom >= MIN_FIT_ZOOM ? { perBand: best.perBand, height: Math.round(room) } : { perBand, height };
}
