// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { checkDraft } from "./draftRules";
import { CATALOGUE_V1, sampleDraft } from "./fixtures";
import type { WorkflowEdge, WorkflowGraph, WorkflowNode } from "./graph";
import { indexKinds } from "./nodeKinds";

const kinds = indexKinds(CATALOGUE_V1);

function node(id: string, slug: string, settings: Record<string, unknown> = {}, extra: Partial<WorkflowNode> = {}): WorkflowNode {
  const k = kinds.get(`${slug}@1`);
  return { id, kind: { slug, version: 1 }, settings, position: { x: 0, y: 0 }, mode: k?.default_mode ?? "per_item", ...extra };
}
const e = (from: string, fp: string, to: string, tp = "main"): WorkflowEdge => ({ from_node: from, from_port: fp, to_node: to, to_port: tp });
const reasons = (g: WorkflowGraph) => checkDraft(g, kinds).map((p) => `${p.reason}:${p.node_id ?? ""}`);

test("the sample draft has no problems", () => {
  expect(checkDraft(sampleDraft(), kinds)).toEqual([]);
});

test("each rule the in-memory draft checks, with M08's message key and code", () => {
  const start = node("start", "trigger.manual");
  expect(reasons({ nodes: [start, node("start", "trigger.manual")], edges: [] })).toEqual(["duplicate_node_id:start"]);
  const unknown = checkDraft({ nodes: [start, node("x", "logic.nope")], edges: [] }, kinds);
  expect(unknown.map((p) => [p.reason, p.code, p.message_key])).toEqual([["unknown_node_kind", "workflow.node_kind_not_found", "graph.unknown_node_kind"]]);
  expect(reasons({ nodes: [start, node("cond", "logic.if")], edges: [] })).toEqual(["settings_invalid:cond"]);
  expect(reasons({ nodes: [start, node("cond", "logic.if", { condition: "x" }, { mode: "all_items" })], edges: [] })).toEqual(["settings_invalid:cond"]);
  expect(reasons({ nodes: [node("f", "data.filter", { keep: "x" })], edges: [] })).toEqual(["no_entry_trigger:"]);
  expect(reasons({ nodes: [start, node("f", "data.filter", { keep: "x" })], edges: [e("f", "main", "start")] })).toEqual(["trigger_has_input:start"]);
  expect(reasons({ nodes: [start, node("f", "data.filter", { keep: "x" })], edges: [e("start", "nope", "f")] })).toEqual(["port_not_found:start"]);
  const a = node("a", "data.filter", { keep: "x" });
  const b = node("b", "data.filter", { keep: "x" });
  expect(reasons({ nodes: [start, a, b], edges: [e("start", "main", "a"), e("a", "main", "b"), e("b", "main", "a")] })).toEqual(["cycle_outside_loop:a"]);
  const r1 = node("r1", "output.respond_webhook");
  const r2 = node("r2", "output.respond_webhook");
  const conflict = checkDraft({ nodes: [start, r1, r2], edges: [e("start", "main", "r1"), e("r1", "main", "r2")] }, kinds);
  expect(conflict.map((p) => [p.reason, p.node_id, p.code])).toEqual([["respond_paths_conflict", "r2", "workflow.duplicate_respond_node"]]);
  expect(reasons({ nodes: [start, node("ok", "human.approval", { subject: "s", deadline_outcome: "approve" })], edges: [] })).toEqual(["deadline_outcome_not_allowed:ok"]);
});

test("a loop's back edge from inside its body is fine; from outside it is a cycle outside the loop", () => {
  const start = node("start", "trigger.manual");
  const loop = node("each", "logic.loop");
  const work = node("work", "data.filter", { keep: "x" });
  const after = node("after", "data.filter", { keep: "x" });
  const inside = [e("start", "main", "each"), e("each", "body", "work"), e("work", "main", "each", "loop_back")];
  expect(reasons({ nodes: [start, loop, work, after], edges: inside })).toEqual([]);
  const outside = [e("start", "main", "each"), e("each", "done", "after"), e("after", "main", "each", "loop_back")];
  expect(reasons({ nodes: [start, loop, work, after], edges: outside })).toEqual(["cycle_outside_loop:each"]);
});

test("problems come in the contract's check order", () => {
  const g: WorkflowGraph = { nodes: [node("cond", "logic.if"), node("cond", "logic.if")], edges: [] };
  expect(checkDraft(g, kinds).map((p) => p.reason)).toEqual(["duplicate_node_id", "settings_invalid", "no_entry_trigger"]);
});

test("an agent step's connection that gives it no message is agent_task_missing, on the step and the connection (oaf-ui#380)", () => {
  const agent = node("ask", "agent.published", { agent_id: "agt_1" });
  const at = (from: WorkflowNode, mapping?: Record<string, string>) => {
    const edge = { ...e(from.id, "main", "ask"), ...(mapping ? { mapping: { fields: mapping } } : {}) };
    return checkDraft({ nodes: [from, agent], edges: [edge] }, kinds).filter((p) => p.reason === "agent_task_missing");
  };
  // A schedule's items carry no message: unmapped, the connection is flagged, with the step and its index.
  const schedule = node("daily", "trigger.schedule");
  expect(at(schedule).map((p) => [p.node_id, p.edge_index, p.message_key])).toEqual([["ask", 0, "graph.agent_task_missing"]]);
  // A mapping without task is flagged; with task, or a published agent's input, it is not.
  expect(at(schedule, { other: "{{ item.slot }}" })).toHaveLength(1);
  expect(at(schedule, { task: "{{ item.slot }}" })).toEqual([]);
  expect(at(schedule, { input: "{}" })).toEqual([]);
  // A manual trigger carries the caller's input, which may hold task: left to the run, as the kernel does.
  expect(at(node("start", "trigger.manual"))).toEqual([]);
});
