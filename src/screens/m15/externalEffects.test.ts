// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** What a workflow would do outside its draft once published, as its publish card lists it (oaf-ui#120). */
import { expect, test } from "vitest";
import type { WorkflowGraph, WorkflowNode } from "../../ds/canvas/graph";
import { i18n } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/workflowBuilder.json";
import { externalEffects } from "./externalEffects";

addCatalogue(words);
const t = (key: string, vars?: Record<string, unknown>) => i18n.t(key, vars);

const step = (id: string, slug: string, settings: Record<string, unknown> = {}): WorkflowNode => ({ id, kind: { slug, version: 1 }, settings, position: { x: 0, y: 0 }, mode: "all_items" });
const graph = (...nodes: WorkflowNode[]): WorkflowGraph => ({ nodes, edges: [] });
const names = {
  connections: new Map([
    ["con_mail", "Acme mail"],
    ["con_chat", "Team chat"],
  ]),
  tools: new Map([
    ["crm.update", { name: "Update a CRM record", effect: "write_act" }],
    ["crm.read", { name: "Read a CRM record", effect: "read" }],
  ]),
};

test("each step that reaches outside is one line, by its connection's name, its host or its tool", () => {
  const lines = externalEffects(
    graph(
      step("intake", "trigger.webhook"),
      step("mail", "output.message", { connection_id: "con_mail" }),
      step("old", "output.webhook", { url: "https://hooks.example.com/in" }),
      step("hook", "output.webhook", { connection_id: "con_chat", path: "/hooks/team" }),
      step("crm", "tool.call", { tool: "crm.update", connection_id: "con_mail" }),
      step("filter", "data.filter"),
    ),
    names,
    t,
  );
  expect(lines).toEqual([
    "Will be able to send messages through Acme mail",
    "Will be able to send data to hooks.example.com",
    "Will be able to send data through Team chat",
    "Will be able to use Update a CRM record through Acme mail",
  ]);
});

test("a read-only tool is no effect, the same line is said once, and an unnamed connection is left out", () => {
  expect(externalEffects(graph(step("a", "tool.call", { tool: "crm.read" })), names, t)).toEqual([]);
  expect(externalEffects(graph(step("a", "output.message", { connection_id: "con_mail" }), step("b", "output.message", { connection_id: "con_mail" })), names, t)).toHaveLength(1);
  expect(externalEffects(graph(step("a", "output.message", { connection_id: "con_gone" })), names, t)).toEqual(["Will be able to send messages"]);
});
