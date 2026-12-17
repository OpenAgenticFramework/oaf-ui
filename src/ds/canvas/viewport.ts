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
