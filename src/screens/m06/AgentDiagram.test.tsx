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
import { AgentDiagram, agentLook, runDuration } from "./AgentDiagram";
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
  agent: { id: "agent", title: "Bot", kind: "Agent · v1", facets: [{ id: "model", icon: "model", label: "Model", value: "m-1", target: { section: "ai_tools" } }], target: { section: "configuration" }, agentId: "agt_1", pictureFileId: "" },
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
    const run: RunHighlight = { edges: {}, live: "agent", failed: null, nodes: { agent: { state: "running", ms: null } }, unused: [], over: false };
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
