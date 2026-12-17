// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One shape per role** (canvas design note, section 1): the outline of a step says what the step does.
 *
 * A kind maps to a role by its slug first, then by its group; a kind that is not installed is a plain
 * `step`. The agent diagram gives its own nodes the same roles, so both diagrams read alike. The shape
 * is never the only cue: every node also writes its kind in words, and the accessible name of a canvas
 * step is "name, kind" (`canvas.node_label`). The table lives here and nowhere else (LAYOUT.md "Canvas:
 * node shapes and legend").
 */
import type { NodeKind, NodeKindGroup } from "./nodeKinds";

export type NodeRole = "start" | "agent" | "tool" | "decision" | "control" | "data" | "human" | "end" | "step";

/** Every role, in the order the legend lists them (the way a flow reads, `step` last). */
export const NODE_ROLES: readonly NodeRole[] = ["start", "agent", "tool", "decision", "control", "data", "human", "end", "step"];

/** Kinds whose role is not their group's. */
const BY_SLUG: Readonly<Record<string, NodeRole>> = {
  "tool.call": "tool",
  "logic.subworkflow": "tool",
  "logic.if": "decision",
  "logic.switch": "decision",
  "logic.loop": "control",
  "logic.merge": "control",
  "logic.wait": "control",
  "logic.stop_error": "end",
};

const BY_GROUP: Readonly<Record<NodeKindGroup, NodeRole>> = {
  trigger: "start",
  agent: "agent",
  tool: "tool",
  logic: "control",
  data: "data",
  human: "human",
  output: "end",
};

/** The role of a kind: by its slug, then by its group; `step` for a kind that is not known. */
export function roleOf(kind: Pick<NodeKind, "slug" | "group"> | undefined): NodeRole {
  if (!kind) return "step";
  return BY_SLUG[kind.slug] ?? BY_GROUP[kind.group] ?? "step";
}

/**
 * The geometry, in CSS pixels. Fixed sizes rather than a share of the box, so a tall node keeps the
 * same slant as a short one and the padding below always clears it.
 */
export const SHAPE = {
  /** Corner radius of the rounded shapes (the diagram node radius, `--oaf-diagram-node-radius`). */
  radius: 8,
  /** How far in the inner frame of an agent sits from its outline. */
  frame: 4,
  /** How far in the side bars of a tool sit from its outline. */
  bar: 8,
  /** How deep the points of a decision are, at most (never more than half the height). */
  point: 16,
  /** The radius of the round end of a start or an end, at most (never more than half the height). */
  cap: 48,
  /** The corner cut of a control. */
  chamfer: 10,
  /** How far the sides of data and of a person slant. */
  slant: 12,
} as const;

/**
 * Extra inline padding per role, in pixels, added to the node's own on each side, so text never
 * touches a slanted, pointed or rounded side. `start` and `end` clear the full round end of a node up
 * at the height of its first line (the round end's radius stops at `SHAPE.cap`).
 */
export const SHAPE_PADDING: Readonly<Record<NodeRole, { start: number; end: number }>> = {
  start: { start: 16, end: 0 },
  agent: { start: 0, end: 0 },
  tool: { start: SHAPE.bar, end: SHAPE.bar },
  decision: { start: SHAPE.point, end: SHAPE.point },
  control: { start: 4, end: 4 },
  data: { start: SHAPE.slant, end: SHAPE.slant },
  human: { start: SHAPE.slant, end: SHAPE.slant },
  end: { start: 0, end: 16 },
  step: { start: 0, end: 0 },
};

const n = (v: number) => Math.round(v * 100) / 100;

/**
 * The outline of `role` as one closed SVG path in a `width` × `height` box, `inset` pixels in from each
 * side (half the stroke width keeps a stroke inside the box; a negative inset draws outside it, as a
 * focus ring or a selection ring does). Corners and slants keep their size; radii follow the inset so
 * an outer ring stays parallel to the outline.
 */
export function shapePath(role: NodeRole, width: number, height: number, inset = 0): string {
  const x0 = n(inset);
  const y0 = n(inset);
  const x1 = n(width - inset);
  const y1 = n(height - inset);
  const w = Math.max(0, x1 - x0);
  const h = Math.max(0, y1 - y0);
  const mid = n((y0 + y1) / 2);
  const rounded = (radius: number) => {
    const r = n(Math.max(0, Math.min(radius - inset, w / 2, h / 2)));
    if (r === 0) return `M${x0},${y0} H${x1} V${y1} H${x0} Z`;
    return `M${n(x0 + r)},${y0} H${n(x1 - r)} A${r},${r} 0 0 1 ${x1},${n(y0 + r)} V${n(y1 - r)} A${r},${r} 0 0 1 ${n(x1 - r)},${y1} H${n(x0 + r)} A${r},${r} 0 0 1 ${x0},${n(y1 - r)} V${n(y0 + r)} A${r},${r} 0 0 1 ${n(x0 + r)},${y0} Z`;
  };
  switch (role) {
    case "start": {
      const r = n(Math.min(SHAPE.cap, h / 2, w / 2));
      return `M${n(x0 + r)},${y0} H${x1} V${y1} H${n(x0 + r)} A${r},${r} 0 0 1 ${x0},${n(y1 - r)} V${n(y0 + r)} A${r},${r} 0 0 1 ${n(x0 + r)},${y0} Z`;
    }
    case "end": {
      const r = n(Math.min(SHAPE.cap, h / 2, w / 2));
      return `M${x0},${y0} H${n(x1 - r)} A${r},${r} 0 0 1 ${x1},${n(y0 + r)} V${n(y1 - r)} A${r},${r} 0 0 1 ${n(x1 - r)},${y1} H${x0} Z`;
    }
    case "decision": {
      const p = n(Math.min(SHAPE.point, h / 2, w / 2));
      return `M${n(x0 + p)},${y0} H${n(x1 - p)} L${x1},${mid} L${n(x1 - p)},${y1} H${n(x0 + p)} L${x0},${mid} Z`;
    }
    case "control": {
      const c = n(Math.min(SHAPE.chamfer, w / 2, h / 2));
      return `M${n(x0 + c)},${y0} H${n(x1 - c)} L${x1},${n(y0 + c)} V${n(y1 - c)} L${n(x1 - c)},${y1} H${n(x0 + c)} L${x0},${n(y1 - c)} V${n(y0 + c)} Z`;
    }
    case "data": {
      const s = n(Math.min(SHAPE.slant, w / 2));
      return `M${n(x0 + s)},${y0} H${x1} L${n(x1 - s)},${y1} H${x0} Z`;
    }
    case "human": {
      const s = n(Math.min(SHAPE.slant, w / 2));
      return `M${x0},${y0} H${x1} L${n(x1 - s)},${y1} H${n(x0 + s)} Z`;
    }
    case "tool":
      return rounded(2);
    case "agent":
    case "step":
      return rounded(SHAPE.radius);
  }
}

/**
 * The lines inside an outline that finish its shape, stroked only: the inner frame of an agent and the
 * side bars of a tool. Empty for the other roles. `inset` is the outline's.
 */
export function shapeDetail(role: NodeRole, width: number, height: number, inset = 0): string {
  if (role === "agent") return shapePath("step", width, height, inset + SHAPE.frame);
  if (role === "tool") {
    const y0 = n(inset);
    const y1 = n(height - inset);
    return `M${n(inset + SHAPE.bar)},${y0} V${y1} M${n(width - inset - SHAPE.bar)},${y0} V${y1}`;
  }
  return "";
}

/**
 * How far in from the box's `side` the outline of `role` runs at height `y` (0 at the top of a `width` ×
 * `height` box): where a port's handle and label sit on a slanted, pointed or round side, so the handle is
 * on the line and the label clears it. The rectangles' corners count too, but a port never sits that high.
 */
export function edgeInsetAt(role: NodeRole, width: number, height: number, y: number, side: "left" | "right"): number {
  const h = Math.max(0, height);
  const at = Math.min(Math.max(y, 0), h);
  const round = (r: number) => {
    // Distance in from the side of a round end of radius `r` (its straight middle has none).
    const dy = at < r ? r - at : at > h - r ? at - (h - r) : 0;
    return n(r - Math.sqrt(Math.max(0, r * r - dy * dy)));
  };
  switch (role) {
    case "start":
      return side === "left" ? round(Math.min(SHAPE.cap, h / 2, width / 2)) : 0;
    case "end":
      return side === "right" ? round(Math.min(SHAPE.cap, h / 2, width / 2)) : 0;
    case "decision": {
      const p = Math.min(SHAPE.point, h / 2, width / 2);
      return h === 0 ? 0 : n((p * Math.abs(at - h / 2)) / (h / 2));
    }
    case "control": {
      const c = Math.min(SHAPE.chamfer, width / 2, h / 2);
      return n(at < c ? c - at : at > h - c ? at - (h - c) : 0);
    }
    case "data": {
      // Top edge starts `slant` in on the left; bottom edge ends `slant` in on the right.
      const s = Math.min(SHAPE.slant, width / 2);
      return h === 0 ? 0 : n(side === "left" ? s * (1 - at / h) : (s * at) / h);
    }
    case "human": {
      // Wider at the top: both sides come in towards the bottom.
      const s = Math.min(SHAPE.slant, width / 2);
      return h === 0 ? 0 : n((s * at) / h);
    }
    case "tool":
      return round(Math.min(2, width / 2, h / 2));
    case "agent":
    case "step":
      return round(Math.min(SHAPE.radius, width / 2, h / 2));
  }
}
