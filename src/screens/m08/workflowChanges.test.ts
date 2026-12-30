// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import type { WorkflowGraph, WorkflowNode } from "../../ds/canvas/graph";
import { noChanges, workflowChanges } from "./workflowChanges";

const node = (id: string, settings: Record<string, unknown> = {}, extra: Partial<WorkflowNode> = {}): WorkflowNode => ({
  id,
  kind: { slug: "data.set", version: 1 },
  settings,
  position: { x: 0, y: 0 },
  mode: "per_item",
  ...extra,
});
const edge = (from: string, to: string, mapping: Record<string, string> | null = null) => ({ from_node: from, from_port: "main", to_node: to, to_port: "main", mapping: mapping && { fields: mapping } });
const ids = (nodes: WorkflowNode[]) => nodes.map((n) => n.id);

test("a step on one side only is added or removed; other settings change it; a move on the canvas does not", () => {
  const live: WorkflowGraph = { nodes: [node("a", { x: 1, y: [1, 2] }), node("b"), node("gone")], edges: [edge("a", "b")] };
  const draft: WorkflowGraph = {
    nodes: [node("a", { y: [1, 2], x: 1 }, { position: { x: 300, y: 90 } }), node("b", { note: "new" }), node("fresh")],
    edges: [edge("a", "b"), edge("b", "fresh")],
  };
  const changes = workflowChanges(live, draft);
  expect(ids(changes.added)).toEqual(["fresh"]);
  expect(ids(changes.changed)).toEqual(["b"]);
  expect(ids(changes.removed)).toEqual(["gone"]);
  expect(changes.connected).toHaveLength(1);
  expect(changes.disconnected).toHaveLength(0);
});

test("a rule left out reads as its default, and a mapping changed is a change of the step it feeds", () => {
  const live: WorkflowGraph = { nodes: [node("a"), node("b", {}, { on_error: "stop", always_run: false })], edges: [edge("a", "b", { email: "item.email" })] };
  expect(noChanges(workflowChanges(live, { nodes: [node("a"), node("b")], edges: [edge("a", "b", { email: "item.email" })] }))).toBe(true);
  const remapped = workflowChanges(live, { nodes: [node("a"), node("b")], edges: [edge("a", "b", { email: "item.mail" })] });
  expect(ids(remapped.changed)).toEqual(["b"]);
  expect(remapped.connected).toHaveLength(0);
});

test("another kind or mode changes a step; a connection taken out is counted", () => {
  const live: WorkflowGraph = { nodes: [node("a"), node("b")], edges: [edge("a", "b")] };
  const draft: WorkflowGraph = { nodes: [node("a", {}, { kind: { slug: "data.set", version: 2 } }), node("b", {}, { mode: "all_items" })], edges: [] };
  const changes = workflowChanges(live, draft);
  expect(ids(changes.changed)).toEqual(["a", "b"]);
  expect(changes.disconnected).toHaveLength(1);
});
