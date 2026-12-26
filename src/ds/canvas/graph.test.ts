// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { CATALOGUE_V1, sampleDraft } from "./fixtures";
import { addNode, connect, disconnect, disconnectKey, edgeKey, moveNode, nextNodeId, outlineEntries, readingOrder, removeNode, type WorkflowGraph } from "./graph";
import { GraphChangeBatch } from "./batch";
import { addableKinds, indexKinds, portsOf, type NodeKind } from "./nodeKinds";

const kinds = indexKinds(CATALOGUE_V1);
const kind = (slug: string) => kinds.get(`${slug}@1`)!;
const empty: WorkflowGraph = { nodes: [], edges: [] };

function ok(r: ReturnType<typeof addNode>): WorkflowGraph {
  if (!r.ok) throw new Error(r.reason);
  return r.graph;
}

test("the catalogue fixture is oaf-kernel's CATALOGUE_V1: thirty kinds, each version 1, seven groups", () => {
  expect(CATALOGUE_V1).toHaveLength(30);
  expect(new Set(CATALOGUE_V1.map((k) => k.slug)).size).toBe(30);
  expect(CATALOGUE_V1.every((k) => k.version === 1 && k.label_key === `node_kind.${k.slug}`)).toBe(true);
  expect(CATALOGUE_V1.filter((k) => k.group === "trigger").every((k) => k.inputs.length === 0)).toBe(true);
  // The human kinds take either mode (glue#81 review round 1); logic kinds only their default.
  expect(kind("human.approval").modes).toEqual(["per_item", "all_items"]);
  expect(kind("logic.if").modes).toEqual(["per_item"]);
  // output.webhook names no tool: the platform's sends for it, to a path under its connection.
  expect(kind("output.webhook").settings_schema.required).toEqual(["connection_id", "path"]);
});

test("ports: switch and merge families follow their settings; error_edge adds an error output", () => {
  const sw = { id: "s", kind: { slug: "logic.switch", version: 1 }, settings: { cases: ["a", "b", "c"] }, position: { x: 0, y: 0 }, mode: "per_item" as const };
  expect(portsOf(kind("logic.switch"), sw).outputs).toEqual(["case_1", "case_2", "case_3", "default"]);
  const merge = { ...sw, kind: { slug: "logic.merge", version: 1 }, settings: { inputs: 12 } };
  expect(portsOf(kind("logic.merge"), merge).inputs).toHaveLength(10);
  expect(portsOf(kind("logic.merge"), { ...merge, settings: {} }).inputs).toEqual([]);
  const filter = { ...sw, kind: { slug: "data.filter", version: 1 }, settings: {}, on_error: "error_edge" as const };
  expect(portsOf(kind("data.filter"), filter).outputs).toEqual(["main", "error"]);
});

test("adding a step names it after its kind, then _2, and refuses a bad or taken name", () => {
  let g = ok(addNode(empty, kind("logic.if")));
  g = ok(addNode(g, kind("logic.if")));
  expect(g.nodes.map((n) => n.id)).toEqual(["if", "if_2"]);
  expect(g.nodes[0].mode).toBe("per_item");
  expect(addNode(g, kind("logic.if"), { id: "if" })).toEqual({ ok: false, reason: "name_taken" });
  expect(addNode(g, kind("logic.if"), { id: "Bad" })).toEqual({ ok: false, reason: "name_invalid" });
  expect(addNode(g, kind("logic.if"), { id: "9x" })).toEqual({ ok: false, reason: "name_invalid" });
  expect(nextNodeId(g, "respond_webhook")).toBe("respond_webhook");
});

test("connect only joins an existing output port to an existing input port, once", () => {
  const g = sampleDraft();
  const r = connect(g, kinds, { from_node: "approve", from_port: "rejected", to_node: "reply", to_port: "main" });
  expect(r.ok && r.graph.edges.map(edgeKey).at(-1)).toBe("approve.rejected->reply.main");
  expect(connect(g, kinds, { from_node: "urgent", from_port: "maybe", to_node: "reply", to_port: "main" })).toEqual({ ok: false, reason: "port_not_found" });
  expect(connect(g, kinds, { from_node: "triage", from_port: "main", to_node: "webhook", to_port: "main" })).toEqual({ ok: false, reason: "port_not_found" });
  expect(connect(g, kinds, { from_node: "triage", from_port: "main", to_node: "triage", to_port: "main" })).toEqual({ ok: false, reason: "same_node" });
  expect(connect(g, kinds, { from_node: "webhook", from_port: "main", to_node: "triage", to_port: "main" })).toEqual({ ok: false, reason: "already_connected" });
  expect(connect(g, kinds, { from_node: "ghost", from_port: "main", to_node: "triage", to_port: "main" })).toEqual({ ok: false, reason: "unknown_node" });
});

test("removing a step removes every connection touching it; disconnect removes one", () => {
  const r = removeNode(sampleDraft(), "urgent");
  expect(r.ok && r.graph.nodes.map((n) => n.id)).toEqual(["webhook", "triage", "approve", "reply"]);
  expect(r.ok && r.graph.edges.map(edgeKey)).toEqual(["webhook.main->triage.main", "approve.approved->reply.main"]);
  const d = disconnect(sampleDraft(), 2);
  expect(d.ok && d.graph.edges.map(edgeKey)).not.toContain("urgent.true->approve.main");
  expect(d.ok && d.graph.edges).toHaveLength(4);
});

test("reading order is topological, ties in graph order, a loop's back edge not counted", () => {
  const g = sampleDraft();
  // Shuffle the stored order: the outline still reads trigger first.
  const shuffled = { ...g, nodes: [g.nodes[4], g.nodes[2], g.nodes[0], g.nodes[3], g.nodes[1]] };
  expect(readingOrder(shuffled).map((n) => n.id)).toEqual(["webhook", "triage", "urgent", "approve", "reply"]);
  const loop: WorkflowGraph = {
    nodes: [
      { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "each", kind: { slug: "logic.loop", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "work", kind: { slug: "data.filter", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "per_item" },
    ],
    edges: [
      { from_node: "work", from_port: "main", to_node: "each", to_port: "loop_back" },
      { from_node: "start", from_port: "main", to_node: "each", to_port: "main" },
      { from_node: "each", from_port: "body", to_node: "work", to_port: "main" },
    ],
  };
  expect(readingOrder(loop).map((n) => n.id)).toEqual(["start", "each", "work"]);
});

test("addable kinds are the newest version of each slug, deprecated ones left out", () => {
  const v2: NodeKind = { ...kind("logic.if"), version: 2 };
  const old: NodeKind = { ...kind("data.sort"), deprecated: true };
  const list = addableKinds([...CATALOGUE_V1.filter((k) => k.slug !== "data.sort"), v2, old]);
  expect(list.find((k) => k.slug === "logic.if")!.version).toBe(2);
  expect(list.some((k) => k.slug === "data.sort")).toBe(false);
});

test("a duplicate name can be removed alone, by index; its edges stay with the node that keeps the name", () => {
  const g = sampleDraft();
  const dup: WorkflowGraph = { ...g, nodes: [...g.nodes, { ...g.nodes[1], position: { x: 9, y: 9 } }] };
  const entries = outlineEntries(dup);
  expect(entries.map((e) => `${e.node.id}${e.duplicate ? "*" : ""}@${e.index}`)).toEqual(["webhook@0", "triage@1", "triage*@5", "urgent@2", "approve@3", "reply@4"]);
  const r = removeNode(dup, { index: 5 });
  expect(r.ok && r.graph.nodes.map((n) => n.id)).toEqual(["webhook", "triage", "urgent", "approve", "reply"]);
  expect(r.ok && r.graph.edges).toEqual(g.edges);
  // The last node with a name takes its edges with it.
  const last = removeNode(dup, { index: 1 });
  const again = last.ok ? removeNode(last.graph, { index: 4 }) : last;
  expect(again.ok && again.graph.edges.some((e) => e.from_node === "triage" || e.to_node === "triage")).toBe(false);
  expect(removeNode(dup, { index: 9 })).toEqual({ ok: false, reason: "unknown_node" });
  // Moving by index moves that one only.
  const moved = moveNode(dup, { index: 5 }, { x: 1, y: 2 });
  expect(moved.nodes[1].position).toEqual(g.nodes[1].position);
  expect(moved.nodes[5].position).toEqual({ x: 1, y: 2 });
});

test("one gesture's node and edge removals reach the host as one change, and the node stays removed", async () => {
  const g = sampleDraft();
  const emitted: WorkflowGraph[] = [];
  const batch = new GraphChangeBatch(g, (next) => emitted.push(next));
  // What React Flow reports when a connected node is deleted: the node, then each of its edges.
  batch.push((x) => {
    const r = removeNode(x, "urgent");
    return r.ok ? r.graph : x;
  });
  for (const e of g.edges.filter((e) => e.from_node === "urgent" || e.to_node === "urgent")) batch.push((x) => disconnectKey(x, edgeKey(e)));
  // An unrelated edge selected alongside it.
  batch.push((x) => disconnectKey(x, "webhook.main->triage.main"));
  expect(emitted).toEqual([]);
  await Promise.resolve();
  expect(emitted).toHaveLength(1);
  expect(emitted[0].nodes.map((n) => n.id)).toEqual(["webhook", "triage", "approve", "reply"]);
  expect(emitted[0].edges.map(edgeKey)).toEqual(["approve.approved->reply.main"]);
  // A later gesture starts from what was emitted, even before the host re-renders.
  batch.push((x) => disconnectKey(x, "approve.approved->reply.main"));
  await Promise.resolve();
  expect(emitted[1].nodes.map((n) => n.id)).toEqual(["webhook", "triage", "approve", "reply"]);
  expect(emitted[1].edges).toEqual([]);
});
