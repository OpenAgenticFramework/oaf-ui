// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The robots people already know, pinned.** `robot.golden.json` holds, for a fixed sample of ids, the six
 * features and a hash of every shape (full drawing at 32 px, small drawing at 16 px) as `robot.ts` drew them
 * before any trait was appended to the stream. A trait added later must leave all of it byte-identical: it may
 * only add its own shapes in front (`robot.ts`, "FROZEN").
 *
 * Regenerate ONLY from the commit that introduced this file, never to make a change pass:
 * `ROBOT_GOLDEN_WRITE=1 npx vitest run src/ds/avatar/robot.golden.test.ts`.
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { expect, test } from "vitest";
import golden from "./robot.golden.json";
import { cornerPieces, robot, robotFeatures, type RobotShape } from "./robot";

/** The fixed sample: odd ids, the fake API's, and 200 real-looking ones (`agt_` and 32 hex) from a fixed seed. */
function goldenIds(): string[] {
  let s = 0x0af0_2026;
  const next = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0), s);
  const real = Array.from({ length: 200 }, () => "agt_" + Array.from({ length: 4 }, () => next().toString(16).padStart(8, "0")).join(""));
  return ["", "agt_1", "agt_2", "agt_missing", "AGT_X", "agt_ä", "agt_8c86d1cc91a672a9187d792294af484d", "agt_0190f6a1b2c3d4e5f60718293a4b5c6d", ...real];
}

const SIX = ["hue", "head", "eyes", "mouth", "antenna", "ears"] as const;
const hash = (shapes: RobotShape[]) => createHash("sha256").update(JSON.stringify(shapes)).digest("hex");

/** The six features, and the full and small drawings' shapes without the corner pieces drawn in front of them. */
function pinned(id: string) {
  const f = robotFeatures(id);
  const features = Object.fromEntries(SIX.map((k) => [k, f[k]]));
  const lead = cornerPieces(f.corners, f.head, f.antenna).length;
  // Strip by content, not only by count: what is in front must be exactly the corner pieces.
  expect(robot(id, 32).shapes.slice(0, lead)).toEqual(cornerPieces(f.corners, f.head, f.antenna));
  return { features, full: hash(robot(id, 32).shapes.slice(lead)), small: hash(robot(id, 16).shapes.slice(lead)) };
}

test("the six current features and their shapes are byte-identical to the pinned robots", () => {
  const now = Object.fromEntries(goldenIds().map((id) => [id, pinned(id)]));
  if (process.env.ROBOT_GOLDEN_WRITE === "1") writeFileSync(`${process.cwd()}/src/ds/avatar/robot.golden.json`, `{\n${Object.entries(now).map(([id, v]) => `${JSON.stringify(id)}: ${JSON.stringify(v)}`).join(",\n")}\n}\n`);
  expect(Object.keys(golden)).toHaveLength(208);
  expect(now).toEqual(golden);
});
