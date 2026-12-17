// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { describe, expect, it } from "vitest";
import { READABLE_PADDING, READABLE_ZOOM, FIT_REVEAL_PADDING, openingViewport, readableViewport, revealViewport } from "./viewport";

const P = READABLE_PADDING;

describe("readableViewport", () => {
  it("centres a small graph at zoom 1, never enlarging it", () => {
    const v = readableViewport({ x: 0, y: 0, width: 400, height: 100 }, 1000, 600);
    expect(v.zoom).toBe(1);
    expect(v.x).toBe(300);
    expect(v.y).toBe(250);
  });

  it("zooms out a little, to no less than the readable minimum, when that makes the graph fit", () => {
    const v = readableViewport({ x: 0, y: 0, width: 1000, height: 100 }, 1000 + 2 * P - 50, 600);
    expect(v.zoom).toBeCloseTo(0.95, 5);
    expect(v.x).toBeCloseTo(P, 5);
  });

  it("opens a graph too wide at the readable size at its start, on the left, and centres it vertically", () => {
    const v = readableViewport({ x: 40, y: 20, width: 3000, height: 200 }, 1000, 600);
    expect(v.zoom).toBe(READABLE_ZOOM.min);
    expect(v.x).toBeCloseTo(P - 40 * READABLE_ZOOM.min, 5);
    expect(v.y).toBeCloseTo((600 - 200 * READABLE_ZOOM.min) / 2 - 20 * READABLE_ZOOM.min, 5);
  });

  it("opens a graph too tall at its top", () => {
    const v = readableViewport({ x: 0, y: -100, width: 200, height: 2000 }, 1000, 600);
    expect(v.zoom).toBe(READABLE_ZOOM.min);
    expect(v.y).toBeCloseTo(P + 100 * READABLE_ZOOM.min, 5);
  });

  it("keeps the same zoom on a wider view and shows more of the graph instead", () => {
    const bounds = { x: 0, y: 0, width: 2400, height: 200 };
    const narrow = readableViewport(bounds, 1100, 600);
    const wide = readableViewport(bounds, 2500, 600);
    expect(narrow.zoom).toBe(READABLE_ZOOM.min);
    expect(wide.zoom).toBeGreaterThanOrEqual(narrow.zoom);
  });

  it("stays at the readable minimum in a view with no room", () => {
    expect(readableViewport({ x: 0, y: 0, width: 500, height: 300 }, 0, 0).zoom).toBe(READABLE_ZOOM.min);
  });
});

describe("revealViewport", () => {
  const view = { x: P, y: 100, zoom: 1 };
  const box = (x: number, y = 0) => ({ x, y, width: 240, height: 100 });

  it("leaves the view alone when the step is wholly in it", () => {
    expect(revealViewport(view, box(0, 0), 1000, 600)).toBeNull();
    expect(revealViewport(view, box(600, 300), 1000, 600)).toBeNull();
  });

  it("counts a step the reading size put at the padding as in view", () => {
    expect(revealViewport({ x: P, y: P, zoom: 0.9 }, box(0, 0), 1000, 600)).toBeNull();
  });

  it("centres a step out of view on the right, keeping the zoom and the other axis", () => {
    const v = revealViewport(view, box(1500, 0), 1000, 600)!;
    expect(v.zoom).toBe(1);
    expect(v.y).toBe(100);
    // the step's centre lands in the middle of the view
    expect(v.x + (1500 + 120) * v.zoom).toBeCloseTo(500, 5);
  });

  it("centres on the vertical axis alone when only that is out", () => {
    const v = revealViewport(view, box(100, 1000), 1000, 600)!;
    expect(v.x).toBe(P);
    expect(v.y + (1000 + 50) * v.zoom).toBeCloseTo(300, 5);
  });

  it("brings in a step cut by the edge of the view, and one behind the padding on the left", () => {
    expect(revealViewport(view, box(760), 1000, 600)).not.toBeNull();
    expect(revealViewport({ ...view, x: -300 }, box(100), 1000, 600)).not.toBeNull();
  });

  it("works at the zoom it is given", () => {
    const v = revealViewport({ x: 0, y: 0, zoom: 0.5 }, box(4000), 1000, 600)!;
    expect(v.zoom).toBe(0.5);
    expect(v.x + (4000 + 120) * 0.5).toBeCloseTo(500, 5);
  });
});

describe("openingViewport", () => {
  const base = { x: P, y: 250, zoom: 1 };
  const far = { x: 1800, y: 0, width: 240, height: 100 };

  it("opens at the reading size, with the step that needs attention brought into view from there", () => {
    const v = openingViewport(base, far, 1000, 600, true)!;
    expect(v.zoom).toBe(1);
    expect(v.x + (1800 + 120)).toBeCloseTo(500, 5);
  });

  it("opens at the reading size when the step is already in view, or there is none", () => {
    expect(openingViewport(base, { x: 0, y: 0, width: 240, height: 100 }, 1000, 600, true)).toBe(base);
    expect(openingViewport(base, null, 1000, 600, true)).toBe(base);
  });

  it("leaves a view that is not the reading size where it is, moving it only to show the step", () => {
    expect(openingViewport(base, null, 1000, 600, false)).toBeNull();
    expect(openingViewport(base, { x: 0, y: 0, width: 240, height: 100 }, 1000, 600, false)).toBeNull();
    expect(openingViewport(base, far, 1000, 600, false)).not.toBeNull();
  });
});

describe("revealViewport on a canvas that fits its graph", () => {
  it("leaves a step near the edge where it is, since the fit already shows it", () => {
    const view = { x: 20, y: 20, zoom: 0.6 };
    const nearTheEdge = { x: 0, y: 0, width: 240, height: 100 };
    expect(revealViewport(view, nearTheEdge, 1000, 600)).not.toBeNull();
    expect(revealViewport(view, nearTheEdge, 1000, 600, FIT_REVEAL_PADDING)).toBeNull();
    expect(openingViewport(view, nearTheEdge, 1000, 600, false, FIT_REVEAL_PADDING)).toBeNull();
  });

  it("still brings in a step that is cut off", () => {
    expect(revealViewport({ x: 20, y: 20, zoom: 0.6 }, { x: 1500, y: 0, width: 240, height: 100 }, 1000, 600, FIT_REVEAL_PADDING)).not.toBeNull();
  });
});
