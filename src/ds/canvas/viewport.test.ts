// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { describe, expect, it } from "vitest";
import { READABLE_PADDING, READABLE_ZOOM, readableViewport } from "./viewport";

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
