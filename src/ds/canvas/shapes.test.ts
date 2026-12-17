// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** One shape per role: the role table and the outlines (canvas design note, section 1). */
import { describe, expect, test } from "vitest";
import served from "../../api/fake.nodeKinds.json";
import { CATALOGUE_V1 } from "./fixtures";
import type { NodeKind } from "./nodeKinds";
import { NODE_ROLES, edgeInsetAt, roleOf, shapeDetail, shapePath, type NodeRole } from "./shapes";

/** The end points of a path's segments (M, H, V, L, A, absolute only, as `shapePath` writes them). */
function points(d: string): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  let x = 0;
  let y = 0;
  for (const [, cmd, args] of d.matchAll(/([MHVLAZ])([^MHVLAZ]*)/g)) {
    const v = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (cmd === "M" || cmd === "L") [x, y] = v;
    else if (cmd === "H") x = v[0];
    else if (cmd === "V") y = v[0];
    else if (cmd === "A") [x, y] = v.slice(5);
    else continue;
    out.push({ x, y });
  }
  return out;
}

describe("roleOf", () => {
  test("every_kind_the_service_serves_has_a_role_of_its_own", () => {
    for (const kind of served as unknown as NodeKind[]) expect(roleOf(kind), kind.slug).not.toBe("step");
    for (const kind of CATALOGUE_V1) expect(roleOf(kind), kind.slug).not.toBe("step");
  });

  test("the_slug_table_first_then_the_group", () => {
    const role = (slug: string, group: NodeKind["group"]) => roleOf({ slug, group });
    expect(role("trigger.webhook", "trigger")).toBe("start");
    expect(role("agent.quick", "agent")).toBe("agent");
    expect(role("tool.call", "tool")).toBe("tool");
    expect(role("logic.subworkflow", "logic")).toBe("tool");
    expect(role("logic.if", "logic")).toBe("decision");
    expect(role("logic.switch", "logic")).toBe("decision");
    expect(role("logic.loop", "logic")).toBe("control");
    expect(role("logic.merge", "logic")).toBe("control");
    expect(role("logic.wait", "logic")).toBe("control");
    expect(role("data.map", "data")).toBe("data");
    expect(role("human.approval", "human")).toBe("human");
    expect(role("output.message", "output")).toBe("end");
    expect(role("logic.stop_error", "logic")).toBe("end");
    // A kind a later release adds takes its group's role.
    expect(role("logic.retry", "logic")).toBe("control");
    expect(role("output.slack", "output")).toBe("end");
  });

  test("a_kind_that_is_not_installed_is_a_plain_step", () => {
    expect(roleOf(undefined)).toBe("step");
    expect(roleOf({ slug: "x.y", group: "nope" as NodeKind["group"] })).toBe("step");
  });
});

describe("shapePath", () => {
  const sizes = [
    [224, 96],
    [224, 180],
    [160, 56],
    [20, 12],
  ] as const;

  test.each(NODE_ROLES.map((r) => [r]))("%s_is_closed_and_inside_its_box", (role: NodeRole) => {
    for (const [w, h] of sizes) {
      for (const inset of [0, 1, 1.5]) {
        const d = shapePath(role, w, h, inset);
        expect(d.startsWith("M")).toBe(true);
        expect(d.trimEnd().endsWith("Z")).toBe(true);
        expect(d.match(/M/g)).toHaveLength(1);
        for (const p of points(d)) {
          expect(p.x).toBeGreaterThanOrEqual(inset - 0.01);
          expect(p.x).toBeLessThanOrEqual(w - inset + 0.01);
          expect(p.y).toBeGreaterThanOrEqual(inset - 0.01);
          expect(p.y).toBeLessThanOrEqual(h - inset + 0.01);
        }
      }
    }
  });

  test("each_role_draws_its_own_outline", () => {
    const drawn = new Set(NODE_ROLES.filter((r) => r !== "step").map((r) => shapePath(r, 224, 96, 1)));
    expect(drawn.size).toBe(NODE_ROLES.length - 1);
    // An agent is the step's rounded rectangle plus an inner frame (`shapeDetail`).
    expect(shapePath("agent", 224, 96, 1)).toBe(shapePath("step", 224, 96, 1));
    expect(shapeDetail("agent", 224, 96, 1)).not.toBe("");
    expect(shapeDetail("tool", 224, 96, 1)).toMatch(/^M9,1 V95 M215,1 V95$/);
    expect(shapeDetail("decision", 224, 96, 1)).toBe("");
  });

  test("a_negative_inset_draws_a_ring_outside_the_box", () => {
    for (const role of NODE_ROLES) {
      const ring = points(shapePath(role, 224, 96, -4));
      expect(Math.min(...ring.map((p) => p.x))).toBeCloseTo(-4);
      expect(Math.max(...ring.map((p) => p.y))).toBeCloseTo(100);
    }
  });
});

describe("edgeInsetAt", () => {
  test("slanted_and_pointed_sides_come_in_where_the_outline_does", () => {
    // Decision: the points are on the middle line, the corners 16 px in.
    expect(edgeInsetAt("decision", 224, 96, 48, "left")).toBe(0);
    expect(edgeInsetAt("decision", 224, 96, 0, "right")).toBe(16);
    expect(edgeInsetAt("decision", 224, 96, 72, "right")).toBe(8);
    // Data leans right: in at the top on the left, in at the bottom on the right.
    expect(edgeInsetAt("data", 224, 96, 0, "left")).toBe(12);
    expect(edgeInsetAt("data", 224, 96, 96, "left")).toBe(0);
    expect(edgeInsetAt("data", 224, 96, 48, "right")).toBe(6);
    // A person is wider at the top: both sides come in towards the bottom.
    expect(edgeInsetAt("human", 224, 96, 64, "left")).toBe(8);
    expect(edgeInsetAt("human", 224, 96, 64, "right")).toBe(8);
    // Round ends: on the line at the middle, in near the top.
    expect(edgeInsetAt("start", 224, 96, 48, "left")).toBe(0);
    expect(edgeInsetAt("start", 224, 96, 12, "left")).toBeCloseTo(16.25, 1);
    expect(edgeInsetAt("start", 224, 96, 12, "right")).toBe(0);
    expect(edgeInsetAt("end", 224, 96, 84, "right")).toBeCloseTo(16.25, 1);
    // Straight sides: nothing away from the corners.
    expect(edgeInsetAt("step", 224, 96, 48, "left")).toBe(0);
    expect(edgeInsetAt("control", 224, 96, 48, "right")).toBe(0);
    expect(edgeInsetAt("control", 224, 96, 4, "right")).toBe(6);
  });

  test("the_point_it_gives_is_on_the_outline", () => {
    // Walk each role's outline (inset 0) and check the inset matches the path's own x at that height.
    for (const role of ["decision", "data", "human", "control"] as const) {
      const pts = points(shapePath(role, 224, 96, 0));
      for (const p of pts) {
        if (p.x < 112) expect(edgeInsetAt(role, 224, 96, p.y, "left")).toBeLessThanOrEqual(p.x + 0.01);
        else expect(224 - edgeInsetAt(role, 224, 96, p.y, "right")).toBeGreaterThanOrEqual(p.x - 0.01);
      }
    }
  });
});
