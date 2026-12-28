// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The Run tab's steps list knows which steps run an agent, so each names its agent by its avatar. */
import { expect, test } from "vitest";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { stepAgents } from "./RunTab";

const node = (id: string, slug: string, settings: Record<string, unknown> = {}) => ({ id, kind: { slug, version: 1 }, settings, position: { x: 0, y: 0 }, mode: "per_item" });

test("only a published-agent step that names an agent is mapped to it", () => {
  const graph = {
    nodes: [
      node("start", "trigger.manual"),
      node("read", "agent.published", { agent_id: "agt_1" }),
      node("blank", "agent.published", { agent_id: "" }),
      node("inline", "agent.inline", { agent_id: "agt_2" }),
      node("write", "agent.published", { agent_id: "agt_3" }),
    ],
    edges: [],
  } as unknown as WorkflowGraph;
  expect([...stepAgents(graph)]).toEqual([
    ["read", "agt_1"],
    ["write", "agt_3"],
  ]);
});

test("no graph, or a frozen node whose shape is not the editor's, maps nothing and does not throw", () => {
  expect(stepAgents(null).size).toBe(0);
  const frozen = { nodes: [{ id: "x", kind: "agent.published", settings: { agent_id: "agt_1" } }, { id: "y" }], edges: [] } as unknown as WorkflowGraph;
  expect(stepAgents(frozen).size).toBe(0);
});
