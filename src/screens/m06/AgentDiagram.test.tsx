// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The agent diagram's nodes in their role's shape, its legend and a run's marks in each node. */
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { Run, RunEvent } from "../../api/runs";
import { i18n, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/agentPage.json";
import { robotFeatures } from "../../ds/avatar";
import { AgentDiagram, agentLook, connectorRun, runDuration, stackedRuns, strongestRun } from "./AgentDiagram";
import type { AgentDiagramData, DiagramNode } from "./agentDiagramModel";
import { runHighlight, type RunHighlight } from "./runTrace";

addCatalogue(words);
const t = i18n.getFixedT("en") as unknown as Translate;

const node = (id: string, role: DiagramNode["role"], extra: Partial<DiagramNode> = {}): DiagramNode => ({
  id,
  role,
  icon: "tool",
  title: id,
  kind: `${id} kind`,
  notes: [],
  target: { section: "ai_tools" },
  ...extra,
});
const DATA: AgentDiagramData = {
  inputs: [node("in-conversation", "start", { icon: "conversation" }), node("in-api", "start", { icon: "api" })],
  agent: { id: "agent", title: "Bot", kind: "Agent · v1", facets: [{ id: "model", icon: "model", label: "Model", value: "m-1", target: { section: "ai_tools" } }], target: { section: "configuration" }, agentId: "agt_1", robotSeed: "agt_1", pictureFileId: "" },
  capabilities: [node("cap-tool-http.get", "tool"), node("cap-tool-email.send", "tool"), node("cap-knowledge", "data", { icon: "knowledge" })],
  outputs: [node("out-format", "end", { icon: "output_text" }), node("out-reply", "end", { icon: "reply" })],
};

function draw(run: RunHighlight | null = null) {
  i18n.changeLanguage("en");
  return render(
    <I18nextProvider i18n={i18n}>
      <AgentDiagram data={DATA} idPrefix="ad" selected={null} listView={false} onOpen={() => undefined} toolbar={<span>switch</span>} run={run} />
    </I18nextProvider>,
  );
}

const nodeEl = (id: string) => document.querySelector<HTMLElement>(`.oaf-ad__node[data-node-id="${id}"]`)!;
const shapeOf = (id: string) => nodeEl(id).querySelector(":scope > .oaf-shape");

afterEach(() => vi.useRealTimers());

/** The words on screen, not the run's description for assistive technology (`.sr-only`). */
const VISIBLE = { ignore: "script, style, .sr-only" };

describe("shapes", () => {
  test("each_node_draws_its_role_and_keeps_its_name_and_kind_in_words", () => {
    draw();
    expect(shapeOf("in-conversation")).toHaveAttribute("data-shape", "start");
    expect(shapeOf("agent")).toHaveAttribute("data-shape", "agent");
    expect(shapeOf("cap-tool-http.get")).toHaveAttribute("data-shape", "tool");
    expect(shapeOf("cap-knowledge")).toHaveAttribute("data-shape", "data");
    expect(shapeOf("out-reply")).toHaveAttribute("data-shape", "end");
    // The shape is decoration; the button's name and its description (the kind) carry the meaning.
    expect(shapeOf("cap-knowledge")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: "cap-knowledge" })).toHaveAccessibleDescription("cap-knowledge kind");
    // Focus follows the shape: the node is the focus host, its button the target.
    expect(nodeEl("cap-knowledge")).toHaveClass("oaf-shape-focus");
    expect(screen.getByRole("button", { name: "cap-knowledge" })).toHaveClass("oaf-shape-focus-target");
    expect(shapeOf("cap-knowledge")!.querySelector(".oaf-shape__focus")).not.toBeNull();
    // Facets stay rows inside the agent node.
    expect(within(nodeEl("agent")).getByRole("button", { name: /Model/ })).toHaveClass("oaf-ad__facet");
  });

  test("a_problem_is_the_warning_icon_and_its_words_never_only_a_colour", () => {
    i18n.changeLanguage("en");
    const data: AgentDiagramData = {
      ...DATA,
      agent: { ...DATA.agent, facets: [{ id: "model", icon: "model", label: "Model", value: "No model chosen", status: "problem", target: { section: "ai_tools" } }] },
      capabilities: [node("cap-knowledge", "data", { icon: "knowledge", status: "problem", notes: ["Could not be read"] })],
    };
    render(
      <I18nextProvider i18n={i18n}>
        <AgentDiagram data={data} idPrefix="ad" selected={null} listView={false} onOpen={() => undefined} toolbar={null} run={null} />
      </I18nextProvider>,
    );
    // The facet trades its kind's icon for the warning one, and its value says what is missing.
    const facet = within(nodeEl("agent")).getByRole("button", { name: /Model/ });
    expect(facet).toHaveAttribute("data-problem");
    expect(facet.querySelector("svg.lucide-triangle-alert")).toHaveAttribute("aria-hidden", "true");
    expect(facet.querySelector("svg.lucide-cpu")).toBeNull();
    expect(facet).toHaveTextContent("No model chosen");
    // The node's note carries the warning icon and the danger words.
    const note = nodeEl("cap-knowledge").querySelector(".oaf-ad__note")!;
    expect(note).toHaveAttribute("data-tone", "danger");
    expect(note.querySelector("svg.lucide-triangle-alert")).toHaveAttribute("aria-hidden", "true");
    expect(note).toHaveTextContent("Could not be read");
    expect(screen.getByRole("button", { name: "cap-knowledge" })).toHaveAccessibleDescription(/Could not be read/);
  });

  test("the_legend_lists_the_roles_on_this_diagram", async () => {
    draw();
    const tools = document.querySelector<HTMLElement>(".oaf-ad__tools")!;
    await userEvent.click(within(tools).getByRole("button", { name: "Legend" }));
    const shapes = within(tools).getByRole("list", { name: "Shapes" });
    expect(within(shapes).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Start", "Agent", "Tool or connection", "Data", "End"]);
    expect(within(tools).queryByRole("list", { name: "Run states" })).toBeNull();
  });
});

describe("a run's marks", () => {
  let seq = 0;
  const event = (type: string, payload: Record<string, unknown>, time: string) => ({ id: `e${++seq}`, seq, type, payload, time }) as unknown as RunEvent;

  test("each_used_node_says_its_state_and_time_and_the_rest_not_used", async () => {
    const run = { id: "run_1", started_by: { kind: "user", id: "usr_1" }, status: "succeeded", started_at: "2026-12-16T10:00:00Z", ended_at: "2026-12-16T10:00:16Z" } as Run;
    const events = [
      event("run.tool_call.started", { tool_id: "http.get" }, "2026-12-16T10:00:01Z"),
      event("run.tool_call.completed", { tool_id: "http.get", output: {} }, "2026-12-16T10:00:04Z"),
    ];
    draw(runHighlight(DATA, { run, events }));
    expect(within(nodeEl("agent")).getByText("Done · 16 s")).toHaveAttribute("data-state", "done");
    expect(within(nodeEl("cap-tool-http.get")).getByText("Done · 3 s")).toBeInTheDocument();
    expect(within(nodeEl("out-reply")).getByText("Done", VISIBLE)).toBeInTheDocument();
    expect(within(nodeEl("in-conversation")).getByText("Done", VISIBLE)).toBeInTheDocument();
    // Not used by this run, provably: quiet, and said in words.
    for (const id of ["cap-tool-email.send", "in-api"]) {
      expect(within(nodeEl(id)).getByText("Not used", VISIBLE)).toBeInTheDocument();
      expect(shapeOf(id)).toHaveAttribute("data-tone", "unused");
    }
    // Knowledge without a knowledge search in the events: unmarked, not claimed unused.
    expect(within(nodeEl("cap-knowledge")).queryByText("Not used")).toBeNull();
    expect(shapeOf("cap-knowledge")).toHaveAttribute("data-tone", "idle");
    expect(shapeOf("cap-tool-http.get")).toHaveAttribute("data-tone", "done");
    // A keyboard user hears the run's word with the node (its button's description), once, without the time.
    expect(screen.getByRole("button", { name: "cap-tool-http.get" })).toHaveAccessibleDescription("cap-tool-http.get kind Done");
    expect(screen.getByRole("button", { name: "cap-tool-email.send" })).toHaveAccessibleDescription("cap-tool-email.send kind Not used");
    expect(screen.getByRole("button", { name: "Bot" })).toHaveAccessibleDescription("Agent · v1 Done");
    expect(screen.getByRole("button", { name: "cap-knowledge" })).toHaveAccessibleDescription("cap-knowledge kind");
    // The legend adds the states and edge marks shown.
    const tools = document.querySelector<HTMLElement>(".oaf-ad__tools")!;
    await userEvent.click(within(tools).getByRole("button", { name: "Legend" }));
    expect(within(tools).getByRole("list", { name: "Run states" })).toHaveTextContent("Done");
    expect(within(tools).getByRole("list", { name: "Connections" })).toHaveTextContent("Passed");
  });

  test("a_working_node_ticks_each_second", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2026-12-16T10:00:12Z"));
    const run = { id: "run_1", status: "running", started_at: "2026-12-16T10:00:00Z", ended_at: null } as Run;
    const events = [event("run.tool_call.started", { tool_id: "http.get" }, "2026-12-16T10:00:10Z")];
    draw(runHighlight(DATA, { run, events }));
    expect(within(nodeEl("agent")).getByText("Working · 12 s")).toHaveAttribute("data-state", "running");
    expect(within(nodeEl("cap-tool-http.get")).getByText("Working · 2 s")).toBeInTheDocument();
    expect(nodeEl("cap-tool-http.get").querySelector('[data-testid="running-halo"]')).not.toBeNull();
    // While it works, nothing reads "Not used" yet.
    expect(screen.queryByText("Not used")).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(within(nodeEl("agent")).getByText("Working · 15 s")).toBeInTheDocument();
    // The description says the state only: it does not change, so it is not announced again each second.
    expect(screen.getByRole("button", { name: "Bot" })).toHaveAccessibleDescription("Agent · v1 Working");
  });
});

test("durations_are_said_as_a_person_would", () => {
  i18n.changeLanguage("en");
  expect(runDuration(400, t)).toBe("under 1 s");
  expect(runDuration(16_000, t)).toBe("16 s");
  expect(runDuration(120_000, t)).toBe("2 min");
  expect(runDuration(135_000, t)).toBe("2 min 15 s");
  expect(runDuration(3_600_000, t)).toBe("1 h");
  expect(runDuration(3_000_592_000, t)).toBe("833 h 29 min");
});

describe("run looks", () => {
  test("the_agent_node_takes_queued_starting_and_timed_out_from_the_run_status", () => {
    const working = { state: "running", ms: null } as const;
    const failed = { state: "failed", ms: 1200 } as const;
    expect(agentLook(working, "queued")).toBe("queued");
    expect(agentLook(working, "starting")).toBe("starting");
    expect(agentLook(working, "running")).toBeUndefined();
    expect(agentLook(failed, "timed_out")).toBe("timed_out");
    expect(agentLook(failed, "failed")).toBeUndefined();
    expect(agentLook({ state: "skipped", ms: null, stopped: true }, "timed_out")).toBeUndefined();
    expect(agentLook(undefined, "queued")).toBeUndefined();
  });

  test("a_queued_run_draws_the_agent_badge_in_its_look_and_says_queued", () => {
    i18n.changeLanguage("en");
    const run: RunHighlight = { edges: {}, moments: {}, live: "agent", failed: null, nodes: { agent: { state: "running", ms: null } }, unused: [], over: false };
    render(
      <I18nextProvider i18n={i18n}>
        <AgentDiagram data={DATA} idPrefix="ad" selected={null} listView={false} onOpen={() => undefined} toolbar={<span>switch</span>} run={run} runStatus="queued" />
      </I18nextProvider>,
    );
    const badge = nodeEl("agent").querySelector('[data-look="queued"]');
    expect(badge).not.toBeNull();
    expect(badge).toHaveTextContent("Queued");
    // The working ring stays on the live node; the activity tone is agentPage.css's (never the accent).
    expect(nodeEl("agent")).toHaveAttribute("data-run", "live");
  });
});

describe("a called node's call and result edges", () => {
  const RUN = { id: "run_1", status: "running", started_by: { kind: "user", id: "usr_1" } } as Run;
  let seq = 0;
  const ev = (type: string, payload: Record<string, unknown>) => ({ id: `e${++seq}`, seq, type, payload, time: "2026-12-21T10:00:00Z" }) as unknown as RunEvent;
  const line = (key: string) => document.querySelector<SVGPathElement>(`[data-edge="${key}"] .oaf-ad__line`);
  const flowOn = (key: string) => document.querySelector(`[data-edge="${key}"] [data-testid="edge-flow"]`);

  test("every_tool_knowledge_and_sub_agent_has_both_edges_and_the_hosts_one", () => {
    draw();
    for (const id of ["cap-tool-http.get", "cap-tool-email.send", "cap-knowledge"]) {
      expect(document.querySelector(`[data-edge="agent>${id}"]`)?.getAttribute("data-pair")).toBe("call");
      expect(document.querySelector(`[data-edge="${id}>agent"]`)?.getAttribute("data-pair")).toBe("result");
    }
    // The inputs and outputs keep one line, with no pair.
    expect(document.querySelector('[data-edge="in-conversation>agent"]')?.hasAttribute("data-pair")).toBe(false);
    expect(document.querySelector('[data-edge="agent>out-reply"]')?.hasAttribute("data-pair")).toBe(false);
    // No run: nothing is dim, every line carries its arrowhead.
    expect(document.querySelectorAll(".oaf-ad__line[data-dim]")).toHaveLength(0);
    for (const l of document.querySelectorAll(".oaf-ad__line")) expect(l.getAttribute("marker-end")).toMatch(/^url\(#ad-head/);
  });

  test("the_call_in_flight_is_live_and_its_result_edge_dim", () => {
    draw(runHighlight(DATA, { run: RUN, events: [ev("run.tool_call.started", { tool_id: "http.get" })] }));
    expect(line("agent>cap-tool-http.get")?.getAttribute("data-run")).toBe("live");
    expect(line("agent>cap-tool-http.get")?.hasAttribute("data-moment")).toBe(true);
    expect(flowOn("agent>cap-tool-http.get")).not.toBeNull();
    expect(line("cap-tool-http.get>agent")?.hasAttribute("data-dim")).toBe(true);
    expect(flowOn("cap-tool-http.get>agent")).toBeNull();
    // A pair that is not the moment: both dim.
    expect(line("agent>cap-tool-email.send")?.hasAttribute("data-dim")).toBe(true);
    expect(line("cap-tool-email.send>agent")?.hasAttribute("data-dim")).toBe(true);
  });

  test("the_result_back_is_live_toward_the_agent_and_the_call_dim", () => {
    draw(runHighlight(DATA, { run: RUN, events: [ev("run.tool_call.started", { tool_id: "http.get" }), ev("run.tool_call.completed", { tool_id: "http.get", output: {} })] }));
    expect(line("cap-tool-http.get>agent")?.getAttribute("data-run")).toBe("live");
    expect(line("cap-tool-http.get>agent")?.getAttribute("marker-end")).toBe("url(#ad-head-active)");
    expect(flowOn("cap-tool-http.get>agent")).not.toBeNull();
    expect(line("agent>cap-tool-http.get")?.hasAttribute("data-dim")).toBe(true);
    expect(flowOn("agent>cap-tool-http.get")).toBeNull();
    // Only one flow: the result's (the edge in is not live while the agent works on a result).
    expect(document.querySelectorAll('[data-testid="edge-flow"]')).toHaveLength(1);
  });

  test("a_failed_result_is_red_and_flows_red_while_it_is_the_moment", () => {
    draw(runHighlight(DATA, { run: RUN, events: [ev("run.tool_call.completed", { tool_id: "email.send", error: { code: "tool.failed" } })] }));
    const back = line("cap-tool-email.send>agent")!;
    expect(back.getAttribute("data-run")).toBe("failed");
    expect(back.getAttribute("marker-end")).toBe("url(#ad-head-failed)");
    expect(back.hasAttribute("data-moment")).toBe(true);
    expect(flowOn("cap-tool-email.send>agent")?.getAttribute("data-run")).toBe("failed");
  });
});

test("a sub-agent's node shows the agent's own avatar in its tile, never the generic agent glyph", () => {
  i18n.changeLanguage("en");
  const child = node("cap-child-agt_9", "agent", { icon: "child", title: "Research a topic", agent: { id: "agt_9", robotSeed: null, pictureFileId: null } });
  render(
    <I18nextProvider i18n={i18n}>
      <AgentDiagram data={{ ...DATA, capabilities: [...DATA.capabilities, child] }} idPrefix="ad" selected={null} listView={false} onOpen={() => undefined} toolbar={null} run={null} />
    </I18nextProvider>,
  );
  const el = nodeEl("cap-child-agt_9");
  const avatar = within(el).getByTestId("agent-avatar");
  expect(avatar).toHaveAttribute("data-hue", String(robotFeatures("agt_9").hue));
  expect(avatar).toHaveClass("size-7");
  expect(el.querySelector("svg.lucide-bot")).toBeNull();
  expect(el.querySelector(".oaf-ad__icon")).toBeNull();
});

describe("stacked connectors (DS-8)", () => {
  test("a_connector_takes_the_strongest_mark_of_the_edges_it_stands_for", () => {
    expect(strongestRun([undefined, "run", "live"])).toBe("live");
    expect(strongestRun(["live", "failed"])).toBe("failed");
    expect(strongestRun(["run", undefined])).toBe("run");
    expect(strongestRun([])).toBeUndefined();
  });

  test("a_connector_before_a_marked_one_is_taken_and_none_after_the_run", () => {
    // In the agent, calling a tool: the way in is taken, the call is live, the output not reached.
    expect(stackedRuns(["run", "live", undefined])).toEqual(["run", "live", undefined]);
    // Answering after the call came back (the pair is no longer the moment): the call's connector is taken.
    expect(stackedRuns(["run", undefined, "live"])).toEqual(["run", "run", "live"]);
    expect(stackedRuns([undefined, undefined, undefined])).toEqual([undefined, undefined, undefined]);
  });

  test("the_capabilities_connector_flows_down_for_a_live_call_and_stays_still_for_a_live_result", () => {
    const joins = { keys: ["agent>tool", "tool>agent"], up: ["tool>agent"] };
    // A call in flight goes down, as the connector does: it flows.
    expect(connectorRun(joins, { "agent>tool": "live" })).toBe("live");
    // A result coming back goes up: lit and still, never dashes running down against it.
    expect(connectorRun(joins, { "tool>agent": "live" })).toBe("run");
    expect(connectorRun(joins, { "tool>agent": "failed" })).toBe("failed");
    expect(connectorRun({ keys: ["in>agent"] }, { "in>agent": "live" })).toBe("live");
  });
});

