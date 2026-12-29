// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The robots people already know, pinned.** `robot.golden.json` holds, for a fixed sample of ids, the seven
 * features and hashes of the drawings as `robot.ts` drew them before the expressions (brows and mouth
 * expression) were appended: the full drawing at 32 px, the same without its mouth (`face`), and the small
 * drawing at 16 px. Main was pinned the same way before corners; this pin is main + corners.
 *
 * A trait added later must leave all of it byte-identical, except what the trait is allowed to change: the
 * expressions add brows at the end and may only swap the mouth of the robots that draw an expression.
 *
 * Regenerate ONLY in a commit of its own, before a trait lands, never to make a change pass. The writer is
 * off here (the test throws when `ROBOT_GOLDEN_WRITE=1`); the next trait's pin commit restores it: write
 * `{ id: pinned(id) }` for every id to `src/ds/avatar/robot.golden.json` with the drawings as they are before that
 * trait, then run `ROBOT_GOLDEN_WRITE=1 npx vitest run src/ds/avatar/robot.golden.test.ts`.
 */
import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import golden from "./robot.golden.json";
import { browShapes, mouthShapes, robot, robotFeatures, type RobotShape } from "./robot";

/** The fixed sample: odd ids, the fake API's, and 200 real-looking ones (`agt_` and 32 hex) from a fixed seed. */
function goldenIds(): string[] {
  let s = 0x0af0_2026;
  const next = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0), s);
  const real = Array.from({ length: 200 }, () => "agt_" + Array.from({ length: 4 }, () => next().toString(16).padStart(8, "0")).join(""));
  return ["", "agt_1", "agt_2", "agt_missing", "AGT_X", "agt_ä", "agt_8c86d1cc91a672a9187d792294af484d", "agt_0190f6a1b2c3d4e5f60718293a4b5c6d", ...real];
}

const SEVEN = ["hue", "head", "eyes", "mouth", "antenna", "ears", "corners"] as const;
const hash = (shapes: RobotShape[]) => createHash("sha256").update(JSON.stringify(shapes)).digest("hex");

/**
 * The seven features; the full drawing, the same without its mouth, and the small drawing, with what the
 * expressions add taken off by content: the brows at the end, and the mouth when an expression swapped it
 * (then `full` cannot match and is left out; `face`, everything else, must).
 */
function pinned(id: string) {
  const f = robotFeatures(id);
  const features = Object.fromEntries(SEVEN.map((k) => [k, f[k]]));
  const drawn = robot(id, 32).shapes;
  const brows = browShapes(f.brows, f.head, f.eyes, f.expression);
  expect(drawn.slice(drawn.length - brows.length)).toEqual(brows);
  const full = drawn.slice(0, drawn.length - brows.length);
  const mouth = mouthShapes(f.mouth, f.expression);
  expect(full.slice(full.length - mouth.length)).toEqual(mouth);
  const swapped = f.mouth > 0 && f.expression > 0;
  return { features, full: swapped ? undefined : hash(full), face: hash(full.slice(0, full.length - mouth.length)), small: hash(robot(id, 16).shapes) };
}

test("the seven current features and their shapes are byte-identical to the pinned robots", () => {
  const now = Object.fromEntries(goldenIds().map((id) => [id, pinned(id)]));
  if (process.env.ROBOT_GOLDEN_WRITE === "1") throw new Error("Pin in a commit of its own, before a trait lands (see the notes above).");
  expect(Object.keys(golden)).toHaveLength(208);
  const pins = golden as Record<string, { full: string }>;
  const expected = Object.fromEntries(Object.entries(pins).map(([id, pin]) => [id, now[id]?.full === undefined ? { ...pin, full: undefined } : pin]));
  expect(now).toEqual(expected);
  // Most robots keep their whole drawing: only those with an expression swap their mouth.
  expect(Object.values(now).filter((p) => p.full === undefined).length).toBeLessThan(208 * 0.35);
});
