// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { sampleDraft } from "./fixtures";
import type { WorkflowGraph, WorkflowNode } from "./graph";
import { NODE_HEIGHT, NODE_WIDTH, layout, undisplay } from "./layout";

function overlaps(positions: Record<string, { x: number; y: number }>, w: number, h: number): string[] {
  const ids = Object.keys(positions);
  const found: string[] = [];
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const a = positions[ids[i]];
      const b = positions[ids[j]];
      if (a.x < b.x + w && b.x < a.x + w && a.y < b.y + h && b.y < a.y + h) found.push(`${ids[i]}/${ids[j]}`);
    }
  return found;
}

/** A wide, branchy graph: a trigger fanning out to switches, each with several cases, merging back. */
function bigGraph(): WorkflowGraph {
  const n = (id: string, slug: string, settings: Record<string, unknown> = {}): WorkflowNode => ({ id, kind: { slug, version: 1 }, settings, position: { x: 0, y: 0 }, mode: "per_item" });
  const nodes: WorkflowNode[] = [n("start", "trigger.manual"), n("join", "logic.merge", { inputs: 10 })];
  const edges: WorkflowGraph["edges"] = [];
  for (let s = 1; s <= 6; s++) {
    nodes.push(n(`sw${s}`, "logic.switch", { cases: ["a", "b", "c"] }));
    edges.push({ from_node: "start", from_port: "main", to_node: `sw${s}`, to_port: "main" });
    for (let c = 1; c <= 3; c++) {
      nodes.push(n(`f${s}_${c}`, "data.filter", { keep: "x" }));
      edges.push({ from_node: `sw${s}`, from_port: `case_${c}`, to_node: `f${s}_${c}`, to_port: "main" });
      edges.push({ from_node: `f${s}_${c}`, from_port: "main", to_node: "join", to_port: `in_${((s + c) % 10) + 1}` });
    }
  }
  return { nodes, edges };
}

test("test_dagre_layout_has_no_overlapping_nodes", () => {
  for (const g of [sampleDraft(), bigGraph()]) {
    const positions = layout(g);
    expect(Object.keys(positions).sort()).toEqual([...new Set(g.nodes.map((x) => x.id))].sort());
    expect(overlaps(positions, NODE_WIDTH, NODE_HEIGHT)).toEqual([]);
  }
  // With a different node size too: the layout spaces by the size it is given.
  const tall = layout(bigGraph(), { nodeWidth: 300, nodeHeight: 160 });
  expect(overlaps(tall, 300, 160)).toEqual([]);
});

test("layout flows left to right: each node sits right of what feeds it", () => {
  const g = sampleDraft();
  const p = layout(g);
  for (const e of g.edges) expect(p[e.to_node].x, `${e.from_node}->${e.to_node}`).toBeGreaterThan(p[e.from_node].x);
});

test("layout draws a duplicate name once", () => {
  const g = sampleDraft();
  expect(Object.keys(layout({ ...g, nodes: [...g.nodes, { ...g.nodes[1] }] }))).toHaveLength(5);
});

test("a loop's back edge does not move anything: the forward flow is laid out", () => {
  const n = (id: string, slug: string): WorkflowNode => ({ id, kind: { slug, version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "per_item" });
  const forward: WorkflowGraph = {
    nodes: [n("start", "trigger.manual"), n("each", "logic.loop"), n("a", "data.filter"), n("b", "data.filter"), n("c", "data.filter"), n("after", "data.filter")],
    edges: [
      { from_node: "start", from_port: "main", to_node: "each", to_port: "main" },
      { from_node: "each", from_port: "body", to_node: "a", to_port: "main" },
      { from_node: "a", from_port: "main", to_node: "b", to_port: "main" },
      { from_node: "b", from_port: "main", to_node: "c", to_port: "main" },
      { from_node: "each", from_port: "done", to_node: "after", to_port: "main" },
    ],
  };
  const withBack = { ...forward, edges: [...forward.edges, { from_node: "c", from_port: "main", to_node: "each", to_port: "loop_back" }] };
  expect(layout(withBack)).toEqual(layout(forward));
});

test("undisplay: a save carries saved positions or the person's, never a drawn-only layout", () => {
  const n = (id: string, x: number, y: number): WorkflowNode => ({ id, kind: { slug: "logic.wait", version: 1 }, settings: {}, position: { x, y }, mode: "per_item" });
  const saved: WorkflowGraph = { nodes: [n("a", 0, 0), n("b", 0, 0), n("c", 50, 60)], edges: [] };
  // The host drew a and b somewhere it chose; c where it was saved.
  const drawn: WorkflowGraph = { nodes: [n("a", 0, 100), n("b", 300, 100), n("c", 50, 60)], edges: [] };
  // The person moved b, added d, and left a and c alone; the edit also connects a to b.
  const edited: WorkflowGraph = {
    nodes: [n("a", 0, 100), n("b", 420, 180), n("c", 50, 60), n("d", 700, 0)],
    edges: [{ from_node: "a", from_port: "main", to_node: "b", to_port: "main" }],
  };
  const out = undisplay(edited, drawn, saved);
  expect(out.nodes.map((x) => [x.id, x.position])).toEqual([
    ["a", { x: 0, y: 0 }],
    ["b", { x: 420, y: 180 }],
    ["c", { x: 50, y: 60 }],
    ["d", { x: 700, y: 0 }],
  ]);
  expect(out.edges).toEqual(edited.edges);
  // Nothing drawn differently: the edit is handed on as it is.
  expect(undisplay(saved, saved, saved)).toBe(saved);
});
