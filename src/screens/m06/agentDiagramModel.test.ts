// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The agent diagram's stages, built from what the agent page holds (slice C3a). */
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/agentPage.json";
import { agentDiagram, midChevron, outputFieldCount, PAIR_OFFSET, pairPaths, returnsResult, ruleCount } from "./agentDiagramModel";
import type { Agent } from "./agents";
import type { ToolSummary } from "./catalogue";
import { draftValues } from "./draft";
import type { Trigger } from "./entryPoints";

addCatalogue(words);
const t = i18n.getFixedT("en") as unknown as Translate;

const tool = (tool_id: string, effect: ToolSummary["effect"]): ToolSummary => ({ tool_id, effect, name: tool_id, description: "", general: true, schema_version: 1, source: "builtin" });

test("a draft's entry points are shown off until it is published, and a missing model is a problem", () => {
  const agent = new FakeApi().draftAgent("Open draft") as unknown as Agent;
  const data = agentDiagram({ agent, values: draftValues(agent) }, t);
  expect(data.inputs.map((n) => [n.title, n.status, n.notes])).toEqual([
    ["Conversation", "off", ["Turns on when published"]],
    ["From code", "off", ["Turns on when published"]],
  ]);
  expect(data.agent.kind).toBe("Agent · draft");
  const model = data.agent.facets.find((f) => f.id === "model")!;
  expect(model).toMatchObject({ value: "No model chosen", status: "problem", target: { section: "ai_tools", find: "Model" } });
  expect(data.agent.facets.find((f) => f.id === "limits")!.value).toBe("The workspace's limits");
  expect(data.capabilities).toEqual([]);
  expect(data.outputs.map((n) => n.title)).toEqual(["Text answer", "Answers whoever asked"]);
});

test("each part names the field of the Edit tab that changes it", () => {
  const agent = new FakeApi().publishAgent({ name: "Triage bot" }) as unknown as Agent;
  const values = {
    ...draftValues(agent),
    prompt: "\n  Sort incoming requests by urgency.\nThen answer.",
    guidelines: "Be brief.\n\nNever guess.\n",
    maxRunTimeMinutes: "5",
    maxSteps: "20",
    conversationMemory: true,
    tools: [
      { tool_id: "web.search", schema_version: 1, approval_off: false, safe_after_untrusted: false },
      { tool_id: "email.send", schema_version: 1, approval_off: false, safe_after_untrusted: false },
      { tool_id: "email.quiet", schema_version: 1, approval_off: true, safe_after_untrusted: false },
    ],
    childAgents: ["agt_child"],
    allowedHosts: ["example.com"],
    outputSchema: { type: "object", properties: { title: { type: "string" }, score: { type: "number" } } },
  };
  const triggers = [
    { id: "trg_1", kind: "schedule", enabled: true, spec_view: { daily_at: "08:00", time_zone: "Europe/Madrid" } },
    { id: "trg_2", kind: "webhook", enabled: false, spec_view: {} },
  ] as unknown as Trigger[];
  const data = agentDiagram(
    {
      agent,
      values,
      triggers,
      tools: [tool("web.search", "read"), tool("email.send", "write_act"), tool("email.quiet", "write_act")],
      agentNames: new Map([["agt_child", "Research a topic"]]),
      knowledge: { agent_id: agent.id, embedding_model: null, knowledge_set: null, mode: "prompt", status: "ready", token_count: 10, sources: [{} as never, {} as never] },
    },
    t,
  );
  expect(data.inputs.slice(2).map((n) => [n.title, n.kind, n.status ?? null, n.notes])).toEqual([
    ["Every day at 08:00", "Schedule · Europe/Madrid", null, []],
    ["Webhook", "Webhook", "off", ["Off"]],
  ]);
  expect(data.agent.kind).toBe("Agent · v1");
  const facet = (id: string) => data.agent.facets.find((f) => f.id === id)!;
  expect(facet("instructions")).toMatchObject({ value: "Sort incoming requests by urgency. · 2 rules", target: { section: "configuration", find: "Instructions" } });
  expect(facet("memory").value).toBe("Remembers the conversation");
  expect(facet("limits").value).toBe("5 min · 20 steps per run");
  expect(data.capabilities.map((n) => [n.title, n.kind, n.badge ?? null])).toEqual([
    ["web.search", "Tool · read-only", null],
    ["email.send", "Tool · acts outside OAF", "Needs approval"],
    // Approval switched off: it acts, and nobody is asked.
    ["email.quiet", "Tool · acts outside OAF", null],
    ["Knowledge", "Knowledge · 2 sources", null],
    ["Research a topic", "Sub-agent", null],
    ["Web access", "1 allowed host", null],
  ]);
  expect(data.outputs[0]).toMatchObject({ title: "Structured answer", kind: "Format · 2 fields" });
  // Each node's role draws its shape, as the workflow canvas's kinds do.
  expect(data.inputs.map((n) => n.role)).toEqual(["start", "start", "start", "start"]);
  expect(data.capabilities.map((n) => n.role)).toEqual(["tool", "tool", "tool", "data", "agent", "tool"]);
  expect(data.outputs.map((n) => n.role)).toEqual(["end", "end"]);
});

test("rules are the guidelines' written lines and the output's fields its properties", () => {
  expect(ruleCount("a\n\n b \n")).toBe(2);
  expect(ruleCount("")).toBe(0);
  expect(outputFieldCount(null)).toBe(0);
  expect(outputFieldCount({ type: "object", properties: { a: {} } })).toBe(1);
});

test("the_mid_chevron_sits_in_the_middle_of_the_longest_straight_run_pointing_the_data_way", () => {
  // A bend: right 40, down along 100 (the longest), right 40 again.
  expect(midChevron("M0,0 H34 Q40,0 40,6 V106 Q40,112 46,112 H86")).toEqual({ x: 40, y: 56, angle: 90 });
  // A straight line from right to left points left (the data's direction is the path's).
  expect(midChevron("M200,10 H100")).toEqual({ x: 150, y: 10, angle: 180 });
  // Too short for a chevron: the arrowhead alone says it.
  expect(midChevron("M0,0 H10")).toBeNull();
  // Anything the diagram never draws is not guessed at.
  expect(midChevron("M0,0 C10,10 20,20 30,30")).toBeNull();
});

test("pair_paths_run_side_by_side_the_call_out_and_the_result_back_never_crossing", () => {
  const ends = (d: string) => {
    const n = d.match(/-?\d*\.?\d+/g)!.map(Number);
    return { start: [n[0], n[1]], end: [n[n.length - 1], n[n.length - 2]] };
  };
  for (const nodeY of [40, 200, 360]) {
    const { call, result } = pairPaths(100, 200, 160, nodeY, 130);
    // The call leaves the agent and ends at the node, 12 px above where the result comes back to the agent.
    expect(ends(call).start).toEqual([100, 200 - PAIR_OFFSET]);
    expect(ends(result).start).toEqual([160, nodeY + PAIR_OFFSET]);
    expect(call.endsWith(`H${159}`)).toBe(true);
    expect(result.endsWith(`H${101}`)).toBe(true);
    // Their turns stand apart, the call's outside the bend when the node is lower, inside when higher.
    const turn = (d: string) => Number(d.match(/Q(-?[\d.]+),/)?.[1] ?? NaN);
    if (nodeY > 200) expect(turn(call)).toBeGreaterThan(turn(result));
    if (nodeY < 200) expect(turn(call)).toBeLessThan(turn(result));
    if (nodeY === 200) expect([call, result]).toEqual(["M100,194 H159", "M160,206 H101"]);
    // Each has a long enough straight run for its reduced-motion chevron.
    expect(midChevron(call)).not.toBeNull();
    expect(midChevron(result)).not.toBeNull();
  }
});

test("only_nodes_the_agent_calls_get_a_result_edge", () => {
  expect(["cap-tool-web.fetch", "cap-knowledge", "cap-child-agt_2", "cap-hosts", "in-api", "out-reply"].filter(returnsResult)).toEqual(["cap-tool-web.fetch", "cap-knowledge", "cap-child-agt_2"]);
});

test("a sub-agent's node carries the agent's id, robot seed and picture, so it draws the agent's avatar", () => {
  const agent = new FakeApi().publishAgent({ name: "Coordinator" }) as unknown as Agent;
  const values = { ...draftValues(agent), childAgents: ["agt_child", "agt_plain"] };
  const data = agentDiagram({ agent, values, agentNames: new Map([["agt_child", "Research a topic"]]), agentPictures: new Map([["agt_child", "fil_pic"]]), agentSeeds: new Map([["agt_child", "rbt_00000000000000bb"]]) }, t);
  const children = data.capabilities.filter((n) => n.icon === "child");
  expect(children.map((n) => n.agent)).toEqual([
    { id: "agt_child", robotSeed: "rbt_00000000000000bb", pictureFileId: "fil_pic" },
    { id: "agt_plain", robotSeed: null, pictureFileId: null },
  ]);
  // Every other node keeps its kind's icon.
  expect(data.capabilities.filter((n) => n.icon !== "child").every((n) => n.agent === undefined)).toBe(true);
});

test("a sub-agent the person may not read is named in words, never by its id; while names are read, its name is empty", () => {
  const agent = new FakeApi().publishAgent({ name: "Coordinator" }) as unknown as Agent;
  const values = { ...draftValues(agent), childAgents: ["agt_child", "agt_hidden"] };
  const titles = (agentNames?: ReadonlyMap<string, string>) =>
    agentDiagram({ agent, values, agentNames }, t)
      .capabilities.filter((n) => n.icon === "child")
      .map((n) => n.title);
  expect(titles(new Map([["agt_child", "Research a topic"]]))).toEqual(["Research a topic", "An agent you can't see"]);
  expect(titles(undefined)).toEqual(["", ""]);
});
