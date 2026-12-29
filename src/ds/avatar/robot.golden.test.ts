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
 * Regenerate ONLY in a commit of its own, before a trait lands, never to make a change pass:
 * `ROBOT_GOLDEN_WRITE=1 npx vitest run src/ds/avatar/robot.golden.test.ts`.
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { expect, test } from "vitest";
import golden from "./robot.golden.json";
import { robot, robotFeatures, type RobotShape } from "./robot";

/** The fixed sample: odd ids, the fake API's, and 200 real-looking ones (`agt_` and 32 hex) from a fixed seed. */
function goldenIds(): string[] {
  let s = 0x0af0_2026;
  const next = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0), s);
  const real = Array.from({ length: 200 }, () => "agt_" + Array.from({ length: 4 }, () => next().toString(16).padStart(8, "0")).join(""));
  return ["", "agt_1", "agt_2", "agt_missing", "AGT_X", "agt_ä", "agt_8c86d1cc91a672a9187d792294af484d", "agt_0190f6a1b2c3d4e5f60718293a4b5c6d", ...real];
}

const SEVEN = ["hue", "head", "eyes", "mouth", "antenna", "ears", "corners"] as const;
/** How many shapes each mouth has (none, line, grille, smile): the last ones of the full drawing. */
const MOUTH_SHAPES = [0, 1, 3, 1];
const hash = (shapes: RobotShape[]) => createHash("sha256").update(JSON.stringify(shapes)).digest("hex");

/** The seven features; the full drawing, the same without its mouth, and the small drawing. */
function pinned(id: string) {
  const f = robotFeatures(id);
  const features = Object.fromEntries(SEVEN.map((k) => [k, f[k]]));
  const full = robot(id, 32).shapes;
  return { features, full: hash(full), face: hash(full.slice(0, full.length - MOUTH_SHAPES[f.mouth])), small: hash(robot(id, 16).shapes) };
}

test("the seven current features and their shapes are byte-identical to the pinned robots", () => {
  const now = Object.fromEntries(goldenIds().map((id) => [id, pinned(id)]));
  if (process.env.ROBOT_GOLDEN_WRITE === "1") writeFileSync(`${process.cwd()}/src/ds/avatar/robot.golden.json`, `{\n${Object.entries(now).map(([id, v]) => `${JSON.stringify(id)}: ${JSON.stringify(v)}`).join(",\n")}\n}\n`);
  expect(Object.keys(golden)).toHaveLength(208);
  expect(now).toEqual(golden);
});
