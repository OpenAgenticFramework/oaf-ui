// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Where the canvas opens when it keeps steps readable (`CanvasProps.startReadable`, WF-5): at the
 * reading size, never fitted below `READABLE_ZOOM.min`. A graph that fits at that size is centred; one
 * that does not opens at its start (the left, where the data flow begins; the top when it is too tall) and
 * is panned, instead of being shrunk until its words cannot be read. A wider view shows more of the graph
 * at the same size, not a smaller graph. "Fit the workflow on screen" still shows the whole graph.
 */

/** The zoom the canvas opens at: 1 at most, and no smaller than 0.9 (step text stays at the body size). */
export const READABLE_ZOOM = { min: 0.9, max: 1 } as const;

/** The room kept around the graph, in screen pixels: clears the zoom controls at the left. */
export const READABLE_PADDING = 56;

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

/** One axis: centred when the graph fits in the view, else its start at the padding. */
function place(start: number, length: number, view: number, zoom: number, padding: number): number {
  const room = view - 2 * padding;
  return length * zoom <= room ? (view - length * zoom) / 2 - start * zoom : padding - start * zoom;
}

/** The viewport the canvas opens at, for the graph's `bounds` in a view of `width` by `height` pixels. */
export function readableViewport(bounds: Bounds, width: number, height: number, padding = READABLE_PADDING): Viewport {
  const room = { width: Math.max(width - 2 * padding, 1), height: Math.max(height - 2 * padding, 1) };
  const fit = Math.min(room.width / Math.max(bounds.width, 1), room.height / Math.max(bounds.height, 1));
  const zoom = Math.min(READABLE_ZOOM.max, Math.max(READABLE_ZOOM.min, fit));
  return {
    x: place(bounds.x, bounds.width, width, zoom, padding),
    y: place(bounds.y, bounds.height, height, zoom, padding),
    zoom,
  };
}

/**
 * The room kept around a step brought into view on a canvas that fits its whole graph to the view: a step
 * inside the fit is already in view, so it must not count as out of it for sitting near the edge (that would
 * shift the whole graph and push other steps out). Just enough to clear the controls' border.
 */
export const FIT_REVEAL_PADDING = 8;

/** One axis of `revealViewport`: the offset that brings `start..start+length` inside the padding, or the current one. */
function reveal(start: number, length: number, offset: number, view: number, zoom: number, padding: number): number {
  const low = start * zoom + offset;
  const high = low + length * zoom;
  // Half a pixel of slack: a step the reading size put at the padding is in view, not just outside it.
  if (low >= padding - 0.5 && high <= view - padding + 0.5) return offset;
  return view / 2 - (start + length / 2) * zoom;
}

/**
 * The viewport that brings `box` into a view of `width` by `height` pixels: `null` when it is already
 * wholly in view (inside the padding), else the same zoom with the box centred on each axis it was out on.
 * An axis it is in view on is left as it is, so the move is no larger than it needs to be.
 */
export function revealViewport(view: Viewport, box: Bounds, width: number, height: number, padding = READABLE_PADDING): Viewport | null {
  const x = reveal(box.x, box.width, view.x, width, view.zoom, padding);
  const y = reveal(box.y, box.height, view.y, height, view.zoom, padding);
  return x === view.x && y === view.y ? null : { x, y, zoom: view.zoom };
}

/**
 * Where the canvas puts its view when it opens, from the `base` it has: the reading size when it
 * `startReadable`, else the view it already has. The step that needs attention (`box`) is brought into view
 * from there. `null` when the view is to stay as it is.
 */
export function openingViewport(base: Viewport, box: Bounds | null, width: number, height: number, startReadable: boolean, padding = READABLE_PADDING): Viewport | null {
  return (box && revealViewport(base, box, width, height, padding)) ?? (startReadable ? base : null);
}
