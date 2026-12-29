// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { AVATAR_HUES } from "../contrast";
import { CORNERS, cornerPieces, fnv1a, robot, ROBOT_FULL_FROM, ROBOT_SMALL_SCALE, robotFeatures, ROBOT_HUES, type RobotShape } from "./robot";

test("the same id gives the same robot, every time", () => {
  const id = "agt_8c86d1cc91a672a9187d792294af484d";
  expect(robot(id, 32)).toEqual(robot(id, 32));
  expect(robotFeatures(id)).toEqual(robotFeatures(id));
});

// The contract: these robots are the ones people learn. A change here is a change of every agent's
// face, so it must be a new style, never an edit of this one (robot.ts, "FROZEN").
test("known ids keep their robots (the approved mockups, .ux-redesign/avatars)", () => {
  expect(fnv1a("")).toBe(0x811c9dc5);
  expect(fnv1a("agt_1")).toBe(fnv1a("agt_1"));
  // `corners` was appended later (the 7th word): the six before it are the approved ones.
  expect(robotFeatures("agt_8c86d1cc91a672a9187d792294af484d")).toEqual({ hue: 4, head: 3, eyes: 6, mouth: 0, antenna: 2, ears: 0, corners: 4 });
  expect(robotFeatures("agt_1")).toEqual({ hue: 4, head: 3, eyes: 7, mouth: 0, antenna: 3, ears: 0, corners: 9 });
  expect(robotFeatures("agt_0190f6a1b2c3d4e5f60718293a4b5c6d")).toEqual({ hue: 7, head: 5, eyes: 2, mouth: 1, antenna: 3, ears: 1, corners: 9 });
  // The snapshot is the approved drawing; the corner pieces come in front of it.
  const drawn = robot("agt_0190f6a1b2c3d4e5f60718293a4b5c6d", 32);
  const lead = cornerPieces(drawn.features.corners, drawn.features.head, drawn.features.antenna).length;
  expect(drawn.shapes.slice(lead)).toMatchSnapshot();
});

test("below 24 px the robot drops its mouth and ears", () => {
  const id = "agt_0190f6a1b2c3d4e5f60718293a4b5c6d"; // has ears and a mouth
  const full = robot(id, 24);
  const small = robot(id, 20);
  expect(full.small).toBe(false);
  expect(small.small).toBe(true);
  expect(small.shapes.length).toBeLessThan(full.shapes.length);
  expect(small.features).toEqual(full.features);
});

test("any id draws, including the fake API's short ones and odd ones", () => {
  for (const id of ["agt_1", "agt_missing", "", "AGT_X", "agt_ä"]) {
    const r = robot(id, 16);
    expect(r.shapes.length).toBeGreaterThan(0);
    expect(r.features.hue).toBeGreaterThanOrEqual(0);
    expect(r.features.hue).toBeLessThan(ROBOT_HUES);
  }
});

test("hues spread evenly and robots differ (the phase 1 measures, smaller)", () => {
  const ids = Array.from({ length: 2000 }, (_, i) => `agt_${(i * 2654435761 >>> 0).toString(16).padStart(8, "0")}${i.toString(16).padStart(24, "0")}`);
  const hues = new Array(ROBOT_HUES).fill(0);
  const looks = new Set<string>();
  for (const id of ids) {
    const f = robotFeatures(id);
    hues[f.hue] += 1;
    looks.add(JSON.stringify(f));
  }
  for (const n of hues) expect(n).toBeGreaterThan(2000 / ROBOT_HUES / 1.3);
  expect(looks.size).toBeGreaterThan(1800);
});

test("the generator and the tokens agree on the number of hues", () => {
  expect(ROBOT_HUES).toBe(AVATAR_HUES);
});

const sampleIds = (n: number) => Array.from({ length: n }, (_, i) => `agt_${(i * 2654435761 >>> 0).toString(16).padStart(8, "0")}${i.toString(16).padStart(24, "0")}`);

/** The square, tv and tall heads with two antennas: no corner pieces (user decision 2026-12-29). */
const NO_CORNERS = ["0-2", "2-2", "4-2"];

test("corners spread evenly over their 12 options, and add combinations at small sizes", () => {
  const ids = sampleIds(12000);
  const counts = new Array(CORNERS).fill(0);
  let drawing = 0;
  const looks = { before: new Set<string>(), after: new Set<string>() };
  for (const id of ids) {
    const f = robotFeatures(id);
    if (!NO_CORNERS.includes(`${f.head}-${f.antenna}`)) {
      counts[f.corners] += 1;
      drawing += 1;
    }
    // The combinations below 24 px: no mouth, no ears.
    const small = [f.hue, f.head, f.eyes, f.antenna];
    looks.before.add(small.join());
    looks.after.add([...small, f.corners].join());
  }
  for (const n of counts) {
    expect(n).toBeGreaterThan(drawing / CORNERS / 1.3);
    expect(n).toBeLessThan((drawing / CORNERS) * 1.3);
  }
  // 1,920 small robots before, 20,928 after: 12,000 ids nearly fill the first and spread over the second.
  expect(looks.before.size).toBeLessThanOrEqual(1920);
  expect(looks.after.size).toBeGreaterThan(8000);
});

test("corner pieces are drawn below 24 px too, first and in ink, so they never cover the face", () => {
  for (const id of sampleIds(300)) {
    const f = robotFeatures(id);
    const pieces = cornerPieces(f.corners, f.head, f.antenna);
    for (const size of [16, 20, ROBOT_FULL_FROM, 32]) {
      const drawn = robot(id, size);
      expect(drawn.shapes.slice(0, pieces.length)).toEqual(pieces);
    }
    for (const piece of pieces) expect(piece.tone).toBe("ink");
    expect(pieces.length === 0).toBe(f.corners === 0);
  }
});

/** Points on a shape's outline (path corners and arc ends, circle rims, rect corners), on the 32-unit grid. */
function outline(s: RobotShape): [number, number][] {
  if (s.tag === "circle") return Array.from({ length: 16 }, (_, i) => [s.cx + s.r * Math.cos((i * Math.PI) / 8), s.cy + s.r * Math.sin((i * Math.PI) / 8)]);
  if (s.tag === "rect") return [[s.x, s.y], [s.x + s.width, s.y], [s.x, s.y + s.height], [s.x + s.width, s.y + s.height]];
  const points: [number, number][] = [];
  let x = 0;
  let y = 0;
  for (const [, cmd, args] of s.d.matchAll(/([MLVaz])([^MLVaz]*)/g)) {
    const n = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (cmd === "M" || cmd === "L") for (let i = 0; i + 1 < n.length; i += 2) points.push([(x = n[i]), (y = n[i + 1])]);
    if (cmd === "V") points.push([x, (y = n[0])]);
    if (cmd === "a") {
      // A half-circle cap of radius n[0] from (x, y) to (x + n[5], y): its top is n[0] above.
      points.push([x + n[5] / 2, y - n[0]], [(x += n[5]), y]);
    }
  }
  return points;
}

test("every corner piece stays on the tile, on every head, full and small (the tile's corner is 22 %)", () => {
  const corner = 32 * 0.22;
  const small = (v: number, c: number) => c + (v - c) * ROBOT_SMALL_SCALE;
  for (let kind = 0; kind < CORNERS; kind += 1) {
    for (let head = 0; head < 6; head += 1) {
      for (const s of Array.from({ length: 5 }, (_, antenna) => cornerPieces(kind, head, antenna)).flat()) {
        for (const [px, py] of outline(s)) {
          for (const [x, y] of [[px, py], [small(px, 16), small(py, 17)]]) {
            expect(x).toBeGreaterThanOrEqual(0.4);
            expect(x).toBeLessThanOrEqual(31.6);
            expect(y).toBeGreaterThanOrEqual(0.4);
            const cx = x < 16 ? corner : 32 - corner;
            if ((x < corner || x > 32 - corner) && y < corner) expect(Math.hypot(x - cx, y - corner)).toBeLessThanOrEqual(corner);
          }
        }
      }
    }
  }
});

/** A shape as closed outlines (grid units): paths of M, L, l, h, V, a (a half-circle cap) and z; circles as 24-gons; rects with their rounded corners. */
function outlines(s: RobotShape): [number, number][][] {
  if (s.tag === "circle") return [Array.from({ length: 24 }, (_, i) => [s.cx + s.r * Math.cos((i * Math.PI) / 12), s.cy + s.r * Math.sin((i * Math.PI) / 12)] as [number, number])];
  if (s.tag === "rect") {
    const q = Math.min(s.rx, s.width / 2, s.height / 2);
    const corners: [number, number, number][] = [
      [s.x + s.width - q, s.y + q, -Math.PI / 2],
      [s.x + s.width - q, s.y + s.height - q, 0],
      [s.x + q, s.y + s.height - q, Math.PI / 2],
      [s.x + q, s.y + q, Math.PI],
    ];
    return [corners.flatMap(([cx, cy, a0]) => Array.from({ length: 7 }, (_, k) => [cx + q * Math.cos(a0 + (k * Math.PI) / 12), cy + q * Math.sin(a0 + (k * Math.PI) / 12)] as [number, number]))];
  }
  const tokens = s.d.match(/[MLlhVaz]|-?\d*\.?\d+/g) ?? [];
  const polys: [number, number][][] = [];
  let cur: [number, number][] = [];
  let x = 0;
  let y = 0;
  let cmd = "";
  for (let i = 0; i < tokens.length; ) {
    if (/[MLlhVaz]/.test(tokens[i])) cmd = tokens[i++];
    const num = () => Number(tokens[i++]);
    if (cmd === "z") {
      if (cur.length) polys.push(cur);
      cur = [];
      cmd = "";
      continue;
    }
    if (cmd === "M" || cmd === "L") [x, y] = [num(), num()];
    else if (cmd === "l") [x, y] = [x + num(), y + num()];
    else if (cmd === "h") x += num();
    else if (cmd === "V") y = num();
    else if (cmd === "a") {
      const rad = num();
      i += 4; // ry, rotation, large-arc, sweep: the caps here are half circles over the top
      const dx = num();
      i += 1; // dy is 0
      for (let k = 1; k <= 12; k += 1) {
        const t = k / 12;
        cur.push([x + dx / 2 - (dx / 2) * Math.cos(Math.PI * t), y - rad * Math.sin(Math.PI * t)]);
      }
      x += dx;
      continue;
    } else break;
    cur.push([x, y]);
  }
  if (cur.length) polys.push(cur);
  return polys;
}

const inside = ([px, py]: [number, number], poly: [number, number][]) => {
  let inn = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inn = !inn;
  }
  return inn;
};
const segDist = (p: [number, number], a: [number, number], b: [number, number]) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
/** Densified edges, so point-to-edge distances also catch crossing edges. */
const edgePoints = (poly: [number, number][]) =>
  poly.flatMap((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1));
    return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] as [number, number]);
  });
/** The gap between two sets of shapes in grid units (0 when they overlap). */
function shapeGap(a: RobotShape[], b: RobotShape[]): number {
  const pa = a.flatMap(outlines);
  const pb = b.flatMap(outlines);
  let min = Infinity;
  for (const p of pa)
    for (const q of pb) {
      const ep = edgePoints(p);
      const eq = edgePoints(q);
      if (ep.some((pt) => inside(pt, q)) || eq.some((pt) => inside(pt, p))) return 0;
      for (const pt of ep) for (let i = 0; i < q.length; i += 1) min = Math.min(min, segDist(pt, q[i], q[(i + 1) % q.length]));
    }
  return min;
}

/** For every head x antenna, an id with that pair and its antenna's shapes (drawn after the pieces and ears, before the head). */
function antennaShapes(): { head: number; antenna: number; shapes: RobotShape[] }[] {
  const out = new Map<string, { head: number; antenna: number; shapes: RobotShape[] }>();
  for (let i = 0; out.size < 30 && i < 100000; i += 1) {
    const id = `agt_${i.toString(16).padStart(32, "0")}`;
    const f = robotFeatures(id);
    const key = `${f.head}-${f.antenna}`;
    if (out.has(key)) continue;
    const shapes = robot(id, 32).shapes.slice(cornerPieces(f.corners, f.head, f.antenna).length + (f.ears ? 2 : 0));
    const ink: RobotShape[] = [];
    for (const s of shapes) {
      if (s.tone === "cut") break;
      ink.push(s);
    }
    out.set(key, { head: f.head, antenna: f.antenna, shapes: ink.slice(0, -1) });
  }
  return [...out.values()];
}

// Review of #331 (P1-1): the corner pieces must leave the antenna readable, about 1 unit (half a pixel at 16 px)
// away from it, on every head x antenna x corners. Before the fix 70 of the 330 cases were closer (37 overlapped).
test("corner pieces keep about 1 unit from the antenna on every head, antenna and corners option", () => {
  const close: string[] = [];
  for (const { head, antenna, shapes } of antennaShapes()) {
    if (!shapes.length) continue;
    for (let kind = 1; kind < CORNERS; kind += 1) {
      const g = shapeGap(cornerPieces(kind, head, antenna), shapes);
      if (g < 0.95) close.push(`head ${head} antenna ${antenna} corners ${kind}: ${g.toFixed(2)}`);
    }
  }
  expect(close).toEqual([]);
});

test("only the 10 head x antenna pairs that touched move their corner pieces; the rest keep the approved ones", () => {
  const moved: string[] = [];
  for (let head = 0; head < 6; head += 1) {
    for (let antenna = 1; antenna < 5; antenna += 1) {
      if (NO_CORNERS.includes(`${head}-${antenna}`)) continue;
      let differs = false;
      for (let kind = 0; kind < CORNERS; kind += 1) {
        const here = cornerPieces(kind, head, antenna);
        const base = cornerPieces(kind, head, 0);
        expect(here.length).toBe(base.length);
        if (JSON.stringify(here) !== JSON.stringify(base)) differs = true;
      }
      if (differs) moved.push(`${head}-${antenna}`);
    }
  }
  expect(moved.sort()).toEqual(["0-4", "1-2", "1-4", "2-4", "3-2", "3-4", "4-3", "4-4", "5-2", "5-4"]);
});

test("the square, tv and tall heads with two antennas draw no corner ink, and their corners feature is none", () => {
  for (const pair of NO_CORNERS) {
    const [head, antenna] = pair.split("-").map(Number);
    for (let kind = 0; kind < CORNERS; kind += 1) expect(cornerPieces(kind, head, antenna)).toEqual([]);
  }
  let seen = 0;
  for (const id of sampleIds(6000)) {
    const f = robotFeatures(id);
    if (!NO_CORNERS.includes(`${f.head}-${f.antenna}`)) continue;
    seen += 1;
    expect(f.corners).toBe(0);
    // None of the pieces any corners option would draw on this head (with the plain fit) is in the drawing.
    const pieces = Array.from({ length: CORNERS }, (_, kind) => cornerPieces(kind, f.head, 0)).flat().map((p) => JSON.stringify(p));
    for (const size of [16, 32]) for (const shape of robot(id, size).shapes) expect(pieces).not.toContain(JSON.stringify(shape));
  }
  expect(seen).toBeGreaterThan(400);
});