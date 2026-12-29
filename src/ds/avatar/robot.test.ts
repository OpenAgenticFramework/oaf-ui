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
  const lead = cornerPieces(drawn.features.corners, drawn.features.head).length;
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

test("corners spread evenly over their 12 options, and make more robots tell apart", () => {
  const ids = sampleIds(12000);
  const counts = new Array(CORNERS).fill(0);
  const looks = { before: new Set<string>(), after: new Set<string>() };
  for (const id of ids) {
    const f = robotFeatures(id);
    counts[f.corners] += 1;
    // What can be told apart below 24 px: no mouth, no ears.
    const small = [f.hue, f.head, f.eyes, f.antenna];
    looks.before.add(small.join());
    looks.after.add([...small, f.corners].join());
  }
  for (const n of counts) {
    expect(n).toBeGreaterThan(12000 / CORNERS / 1.3);
    expect(n).toBeLessThan((12000 / CORNERS) * 1.3);
  }
  // 1,920 small robots before, 23,040 after: 12,000 ids nearly fill the first and spread over the second.
  expect(looks.before.size).toBeLessThanOrEqual(1920);
  expect(looks.after.size).toBeGreaterThan(9000);
});

test("corner pieces are drawn below 24 px too, first and in ink, so they never cover the face", () => {
  for (const id of sampleIds(300)) {
    const f = robotFeatures(id);
    const pieces = cornerPieces(f.corners, f.head);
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
      for (const s of cornerPieces(kind, head)) {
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
