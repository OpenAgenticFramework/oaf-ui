// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { AVATAR_HUES } from "../contrast";
import { fnv1a, robot, robotFeatures, ROBOT_HUES } from "./robot";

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
  expect(robotFeatures("agt_8c86d1cc91a672a9187d792294af484d")).toEqual({ hue: 4, head: 3, eyes: 6, mouth: 0, antenna: 2, ears: 0 });
  expect(robotFeatures("agt_1")).toEqual({ hue: 4, head: 3, eyes: 7, mouth: 0, antenna: 3, ears: 0 });
  expect(robotFeatures("agt_0190f6a1b2c3d4e5f60718293a4b5c6d")).toEqual({ hue: 7, head: 5, eyes: 2, mouth: 1, antenna: 3, ears: 1 });
  expect(robot("agt_0190f6a1b2c3d4e5f60718293a4b5c6d", 32).shapes).toMatchSnapshot();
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
