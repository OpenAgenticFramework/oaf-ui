// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The robot key, pinned.** `robot_keys.json` holds seeds with their features and `robotKey`, as `robot.ts`
 * computed them at the commit its `source` names. oaf-api computes the same key in Python and checks the same
 * vectors (glue M06 amendment, OpenAgenticFramework#240): if this test has to change, the key changed for both, and
 * so did which agents of a workspace count as having the same robot. Never regenerate it to make a change pass.
 */
import { expect, test } from "vitest";
import golden from "./robot_keys.json";
import { CORNERS, robotFeatures, robotKey, ROBOT_KEY_RANGE, ROBOT_KEYS } from "./robot";

test("every golden vector has the same features and key", () => {
  expect(golden.source).toMatch(/robot\.ts/);
  expect(golden.formula).toBe("(((hue*6+head)*8+eyes)*5+antenna)*12+corners");
  expect(golden.vectors.length).toBeGreaterThan(300);
  for (const { valid_seed, ...v } of golden.vectors) {
    // The traits the vectors carry (traits appended later, brows and expression, never change those).
    const { hue, head, eyes, mouth, antenna, ears, corners } = robotFeatures(v.seed);
    expect({ seed: v.seed, hue, head, eyes, mouth, antenna, ears, corners, robot_key: robotKey(v.seed) }).toEqual(v);
    // `valid_seed`: whether the API would store it (`avatar_seed`'s pattern). The others are hash cases only
    // (non-ASCII text, which the UI never draws from a stored seed), and still key the same on both sides.
    expect(/^[A-Za-z0-9_-]{1,64}$/.test(v.seed), v.seed).toBe(valid_seed);
  }
  expect(golden.vectors.filter((v) => !v.valid_seed).length).toBeGreaterThan(0);
});

test("the key ranges over 23,040 numbers, 20,928 of which a robot can have", () => {
  expect(ROBOT_KEY_RANGE).toBe(23040);
  // The square (0), tv (2) and tall (4) heads with two antennas (2) draw no corners: their corners are 0 only.
  const reachable = new Set<number>();
  for (let hue = 0; hue < 8; hue += 1)
    for (let head = 0; head < 6; head += 1)
      for (let eyes = 0; eyes < 8; eyes += 1)
        for (let antenna = 0; antenna < 5; antenna += 1)
          for (let corners = 0; corners < CORNERS; corners += 1) {
            if (antenna === 2 && [0, 2, 4].includes(head) && corners !== 0) continue;
            reachable.add((((hue * 6 + head) * 8 + eyes) * 5 + antenna) * 12 + corners);
          }
  expect(reachable.size).toBe(ROBOT_KEYS);
  for (const v of golden.vectors) expect(reachable.has(v.robot_key)).toBe(true);
});

test("the key depends only on what the small drawing shows", () => {
  for (const v of golden.vectors) expect(v.robot_key).toBeLessThan(ROBOT_KEY_RANGE);
  // Two seeds that differ only in mouth or ears share a key: those traits are not drawn below 24 px.
  const byKey = new Map<number, { mouth: number; ears: number }[]>();
  for (let i = 0; i < 40000; i += 1) {
    const seed = `rbt_${i.toString(16).padStart(16, "0")}`;
    const f = robotFeatures(seed);
    const k = robotKey(seed);
    byKey.set(k, [...(byKey.get(k) ?? []), { mouth: f.mouth, ears: f.ears }]);
  }
  const shared = [...byKey.values()].filter((list) => list.length > 1);
  expect(shared.length).toBeGreaterThan(0);
  expect(shared.some((list) => list.some((x) => x.mouth !== list[0].mouth || x.ears !== list[0].ears))).toBe(true);
});
