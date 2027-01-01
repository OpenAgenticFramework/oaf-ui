// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, test, vi } from "vitest";
import en from "../../i18n/en.json";
import es from "../../i18n/es.json";
import { createI18n, translate, type Language } from "../../i18n";
import { CanvasOutline } from "./CanvasOutline";
import { flowLabels } from "./Canvas";
import { DraftSaveError, InMemoryDraft, useWorkflowDraft } from "./draft";
import { CATALOGUE_V1, sampleDraft } from "./fixtures";
import { edgeKey, type CanvasTarget, type GraphProblem, type WorkflowGraph } from "./graph";
import type { NodeKind } from "./nodeKinds";
import type { CanvasMode, CanvasNodeContentProps } from "./types";

function Host({ initial, mode = "edit", problems, onOpen, seen, kinds = CATALOGUE_V1 }: { initial: WorkflowGraph; mode?: CanvasMode; problems?: GraphProblem[]; onOpen?: (t: CanvasTarget) => void; seen?: WorkflowGraph[]; kinds?: readonly NodeKind[] }) {
  const [graph, setGraph] = useState(initial);
  return (
    <CanvasOutline
      graph={graph}
      kinds={kinds}
      mode={mode}
      problems={problems}
      onOpen={onOpen}
      label="Flow"
      onChange={(g) => {
        seen?.push(g);
        setGraph(g);
      }}
    />
  );
}

function renderIn(ui: React.ReactNode, lang: Language = "en") {
  return render(<I18nextProvider i18n={createI18n(lang)}>{ui}</I18nextProvider>);
}

test("test_build_workflow_by_keyboard_in_outline_view (unit): add, connect, disconnect, remove", async () => {
  const user = userEvent.setup();
  const seen: WorkflowGraph[] = [];
  const opened: CanvasTarget[] = [];
  renderIn(<Host initial={{ nodes: [], edges: [] }} seen={seen} onOpen={(t) => opened.push(t)} />);
  const last = () => seen[seen.length - 1];

  // Add a manual trigger: focus the kind select, pick by keyboard, Enter on the button.
  const kind = screen.getByLabelText("Kind");
  await user.selectOptions(kind, "Manual start");
  await user.click(kind); // focus stays in the form; everything below is keys
  await user.keyboard("{Tab}start{Enter}");
  expect(screen.getByRole("heading", { name: "1. start (Manual start)" })).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("Added step start.");

  await user.selectOptions(screen.getByLabelText("Kind"), "Filter");
  screen.getByRole("button", { name: "Add step" }).focus();
  await user.keyboard("{Enter}");
  expect(last().nodes.map((n) => n.id)).toEqual(["start", "filter"]);

  // Connect start → filter.
  const form = screen.getByRole("form", { name: "Connect start to another step" });
  within(form).getByLabelText("To input").focus();
  await user.keyboard("{Tab}{Enter}");
  expect(last().edges.map(edgeKey)).toEqual(["start.main->filter.main"]);
  expect(screen.getByRole("status")).toHaveTextContent("Connected start (main) to filter (main).");
  // The Connect button is now disabled (nothing left to connect); focus is on the step, not lost.
  expect(screen.getByRole("heading", { name: /start \(Manual start\)/ })).toHaveFocus();
  // The same connection is no longer offered.
  expect(within(form).getByLabelText("To input")).toBeDisabled();

  // Open the connection's panel, then disconnect it.
  screen.getByRole("button", { name: "Open connection start (main) to filter (main)" }).focus();
  await user.keyboard("{Enter}");
  expect(opened).toEqual([{ type: "edge", index: 0 }]);
  screen.getByRole("button", { name: "Disconnect start (main) to filter (main)" }).focus();
  await user.keyboard("{Enter}");
  expect(last().edges).toEqual([]);
  expect(screen.getByRole("heading", { name: /start \(Manual start\)/ })).toHaveFocus();

  // Remove filter: focus moves to the step before it.
  screen.getByRole("button", { name: "Remove step filter" }).focus();
  await user.keyboard("{Enter}");
  expect(last().nodes.map((n) => n.id)).toEqual(["start"]);
  expect(screen.getByRole("heading", { name: /start/ })).toHaveFocus();
  // Remove the last one: focus goes to the add form.
  screen.getByRole("button", { name: "Remove step start" }).focus();
  await user.keyboard("{Enter}");
  expect(screen.getByLabelText("Kind")).toHaveFocus();
  expect(screen.getByText("No steps yet. Add a trigger to start the workflow.")).toBeInTheDocument();
});

test("the outline's connect choices are only real input ports of other steps", async () => {
  renderIn(<Host initial={sampleDraft()} />);
  const form = screen.getByRole("form", { name: "Connect urgent to another step" });
  expect(within(form).getAllByRole("option").filter((o) => o.closest("select")?.id.endsWith("-from")).map((o) => o.textContent)).toEqual(["true", "false"]);
  const targets = within(within(form).getByLabelText("To input")).getAllByRole("option").map((o) => o.textContent);
  // Not itself, not a trigger (no input), and not approve via "true" (already connected).
  expect(targets).not.toContain("urgent: main");
  expect(targets.some((t) => t?.startsWith("webhook"))).toBe(false);
  expect(targets).not.toContain("approve: main");
  expect(targets).toContain("triage: main");
});

test("the outline reads in run order, whatever order the graph stores", () => {
  const g = sampleDraft();
  renderIn(<Host initial={{ ...g, nodes: [g.nodes[4], g.nodes[2], g.nodes[0], g.nodes[3], g.nodes[1]] }} mode="readonly" />);
  expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
    "1. webhook (Webhook)",
    "2. triage (Agent)",
    "3. urgent (If)",
    "4. approve (Approval)",
    "5. reply (Respond to webhook)",
  ]);
});

test("read-only and run outlines list everything and offer no edit", () => {
  for (const mode of ["readonly", "run"] as const) {
    const { unmount } = renderIn(<Host initial={sampleDraft()} mode={mode} onOpen={() => {}} />);
    expect(screen.queryByRole("button", { name: /Remove|Disconnect|Connect|Add step/ })).toBeNull();
    expect(screen.queryByLabelText("Kind")).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Open step / })).toHaveLength(5);
    unmount();
  }
});

test("problems show M08's own text, in English and Spanish, on the step or above the list", () => {
  const problems: GraphProblem[] = [
    { code: "workflow.graph_invalid", reason: "no_entry_trigger", message_key: "graph.no_entry_trigger" },
    { code: "workflow.graph_invalid", reason: "settings_invalid", node_id: "urgent", message_key: "graph.settings_invalid" },
    { code: "expression.syntax", reason: "expression_invalid", node_id: "urgent", message_key: "expression.syntax" },
  ];
  const { unmount } = renderIn(<Host initial={sampleDraft()} problems={problems} />);
  const urgent = screen.getByRole("listitem", { name: /urgent/ });
  expect(within(urgent).getByText("This step's settings are not complete or not valid.")).toBeInTheDocument();
  expect(within(urgent).getByText("The expression has a mistake at the marked position.")).toBeInTheDocument();
  expect(screen.getByText("The workflow needs a trigger to start it.").closest("li[data-node]")).toBeNull();
  unmount();
  renderIn(<Host initial={sampleDraft()} problems={problems} />, "es");
  expect(screen.getByText("El flujo de trabajo necesita un disparador que lo inicie.")).toBeInTheDocument();
  expect(screen.getByText("La configuración de este paso no está completa o no es válida.")).toBeInTheDocument();
});

test("the graph and expression texts are oaf-kernel's, word for word (oaf-kernel#194 messages)", () => {
  // From oaf-kernel src/oaf_kernel/messages/{en,es}.json at 431a5bf.
  expect(translate("en", "errors.graph.cycle_outside_loop")).toBe("Steps can only repeat inside a loop.");
  expect(translate("es", "errors.graph.cycle_outside_loop")).toBe("Los pasos solo pueden repetirse dentro de un bucle.");
  expect(translate("en", "errors.graph.respond_paths_conflict")).toBe('Two "respond to webhook" steps are on the same path.');
  expect(translate("es", "errors.graph.deadline_outcome_not_allowed")).toBe("Al vencer el plazo, una solicitud solo puede rechazarse o hacer fallar la ejecución.");
  expect(translate("es", "errors.workflow.stale_draft")).toBe("El flujo de trabajo cambió desde que lo abriste. Vuelve a cargarlo.");
  expect(translate("en", "errors.graph.node_unreachable")).toBe("This step is not connected to a trigger, so it never runs. Connect it to the step before it.");
  expect(translate("es", "errors.graph.node_unreachable")).toBe("Este paso no está conectado a un disparador, así que nunca se ejecuta. Conéctalo al paso anterior.");
  // The two agent reasons are the UI's own, shorter than the kernel's and without its JSON example (oaf-ui#380,
  // the user's decision of 2026-12-31): the step's panel and the connection say where the fix is.
  // `connection_does_not_fit` is in the lazy `stepConnection` catalogue, in the kernel's words.
  const reasons = [
    "duplicate_node_id",
    "unknown_node_kind",
    "settings_invalid",
    "no_entry_trigger",
    "trigger_has_input",
    "port_not_found",
    "cycle_outside_loop",
    "respond_paths_conflict",
    "deadline_outcome_not_allowed",
    "expression_invalid",
    "agent_task_missing",
    "agent_input_missing",
    "node_unreachable",
  ];
  for (const lang of [en, es]) expect(Object.keys(lang.errors.graph).sort()).toEqual([...reasons].sort());
});

test("every kind in the catalogue has a label in both languages", () => {
  for (const k of CATALOGUE_V1) {
    for (const lang of ["en", "es"] as const) expect(translate(lang, k.label_key), `${lang} ${k.slug}`).not.toBe(k.label_key);
  }
  expect(translate("es", "node_kind.logic.if")).toBe("Si");
});

test("React Flow's own labels come from the catalogues", () => {
  const es_t = createI18n("es").t as unknown as (k: string, v?: Record<string, unknown>) => string;
  const labels = flowLabels(es_t);
  expect(labels["controls.zoomIn.ariaLabel"]).toBe("Acercar");
  expect(labels["node.a11yDescription.ariaLiveMessage"]({ direction: "left", x: 10.4, y: 20 })).toBe("Moviste el paso seleccionado hacia la izquierda. Nueva posición: x 10, y 20.");
  for (const value of Object.values(flowLabels(createI18n("en").t as never))) if (typeof value === "string") expect(value).not.toMatch(/^canvas\./);
});

test("the outline passes axe with problems and a run state on show", async () => {
  const problems: GraphProblem[] = [{ code: "workflow.graph_invalid", reason: "settings_invalid", node_id: "urgent", message_key: "graph.settings_invalid" }];
  const { container } = renderIn(<Host initial={sampleDraft()} problems={problems} onOpen={() => {}} />);
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  expect(result.violations.map((v) => v.id)).toEqual([]);
});

test("useWorkflowDraft shows a change at once, coalesces saves with If-Match, and keeps the save's problems", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const source = new InMemoryDraft({ graph: sampleDraft(), kinds: CATALOGUE_V1 });
    const save = vi.spyOn(source, "save");
    let state!: ReturnType<typeof useWorkflowDraft>;
    const report = (s: ReturnType<typeof useWorkflowDraft>) => {
      state = s;
    };
    function Probe() {
      const s = useWorkflowDraft(source, { saveDelayMs: 100 });
      report(s);
      return null;
    }
    renderIn(<Probe />);
    await waitFor(() => expect(state.status).toBe("saved"));
    const g0 = state.graph!;
    const g1 = { ...g0, nodes: g0.nodes.filter((n) => n.id !== "webhook"), edges: g0.edges.filter((e) => e.from_node !== "webhook") };
    const g2 = { ...g1, nodes: g1.nodes.filter((n) => n.id !== "reply"), edges: g1.edges.filter((e) => e.to_node !== "reply") };
    act(() => state.change(g1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(80);
    });
    act(() => state.change(g2));
    // A change inside the delay restarts it: nothing is saved while edits keep coming.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });
    expect(save).not.toHaveBeenCalled();
    expect(state.graph).toBe(g2);
    expect(state.status).toBe("saving");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    await waitFor(() => expect(state.status).toBe("saved"));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(g2, 1);
    expect(state.problems.map((p) => p.reason)).toEqual(["no_entry_trigger"]);
    // The next save carries the revision the last one returned (an integer, oaf-kernel#194 ruling 1).
    act(() => state.change(g0));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1][1]).toBe(2);
    // Somebody else saved: the next save is refused by its code and the draft says so.
    source.replaceBehindTheScenes(sampleDraft());
    act(() => state.change(g1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    await waitFor(() => expect(state.status).toBe("error"));
    expect(state.error).toBe("workflow.stale_draft");
    await expect(source.save(g1, 1)).rejects.toBeInstanceOf(DraftSaveError);
  } finally {
    vi.useRealTimers();
  }
});

test("the outline moves a step by keyboard: a grid step per press, or to typed coordinates", async () => {
  const user = userEvent.setup();
  const seen: WorkflowGraph[] = [];
  renderIn(<Host initial={sampleDraft()} seen={seen} />);
  const last = () => seen[seen.length - 1];
  const step = screen.getByRole("listitem", { name: /triage/ });
  within(step).getByRole("button", { name: "Move right: triage" }).focus();
  await user.keyboard("{Enter}");
  expect(last().nodes.find((n) => n.id === "triage")!.position).toEqual({ x: 320, y: 0 });
  within(step).getByRole("button", { name: "Move down: triage" }).focus();
  await user.keyboard("{Enter}");
  expect(last().nodes.find((n) => n.id === "triage")!.position).toEqual({ x: 320, y: 40 });
  expect(screen.getByRole("status")).toHaveTextContent("Moved step triage to x 320, y 40.");
  expect(within(step).getByText("Position: x 320, y 40")).toBeInTheDocument();
  // Typed coordinates; the fields follow the moves made above.
  const x = within(step).getByLabelText("X");
  expect(x).toHaveValue("320");
  await user.clear(x);
  await user.type(x, "-80");
  await user.clear(within(step).getByLabelText("Y"));
  await user.type(within(step).getByLabelText("Y"), "200{Enter}");
  expect(last().nodes.find((n) => n.id === "triage")!.position).toEqual({ x: -80, y: 200 });
  // Only that step moved.
  expect(last().nodes.filter((n) => n.id !== "triage").map((n) => n.position)).toEqual(sampleDraft().nodes.filter((n) => n.id !== "triage").map((n) => n.position));
  // A field left empty moves nothing.
  const count = seen.length;
  await user.clear(x);
  within(step).getByRole("button", { name: "Set position: triage" }).focus();
  await user.keyboard("{Enter}");
  expect(seen).toHaveLength(count);
});

test("duplicate names are listed, flagged with their problem, and one can be removed alone", async () => {
  const user = userEvent.setup();
  const g = sampleDraft();
  const dup: WorkflowGraph = { ...g, nodes: [...g.nodes, { ...g.nodes[1], position: { x: 1, y: 1 } }] };
  const seen: WorkflowGraph[] = [];
  const problems: GraphProblem[] = [{ code: "workflow.graph_invalid", reason: "duplicate_node_id", node_id: "triage", message_key: "graph.duplicate_node_id" }];
  renderIn(<Host initial={dup} problems={problems} seen={seen} />);
  const items = screen.getAllByRole("listitem", { name: /triage/ });
  expect(items).toHaveLength(2);
  expect(within(items[1]).getByText("Same name as another step")).toBeInTheDocument();
  for (const item of items) expect(within(item).getByText("Two steps have the same name.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Remove step triage (step 3)" }));
  const after = seen[seen.length - 1];
  expect(after.nodes.filter((n) => n.id === "triage").map((n) => n.position)).toEqual([g.nodes[1].position]);
  expect(after.edges).toEqual(g.edges);
});

test("a problem naming a step the graph does not hold goes in the general list", () => {
  const problems: GraphProblem[] = [{ code: "workflow.graph_invalid", reason: "port_not_found", node_id: "gone", message_key: "graph.port_not_found" }];
  renderIn(<Host initial={sampleDraft()} problems={problems} />);
  const text = screen.getByText("This connection points to a step or port that does not exist.");
  expect(text.closest("li[data-node]")).toBeNull();
  expect(text.closest("section")).not.toBeNull();
});

test("each step's meta is on the side of its row, from the same component as the drawn node's, and an unused step's title is muted (oaf-ui#134)", async () => {
  const graph = sampleDraft();
  const [first, second] = graph.nodes;
  const seen: string[] = [];
  // A host's meta: says something about the first step only, and nothing about the others.
  function Meta(props: CanvasNodeContentProps) {
    seen.push(props.node.id);
    return props.node.id === first.id ? <span>Paused</span> : null;
  }
  const { container } = renderIn(<CanvasOutline graph={graph} kinds={CATALOGUE_V1} mode="readonly" label="Flow" nodeMeta={Meta} unused={new Set([first.id])} />);
  const row = (id: string) => container.querySelector<HTMLElement>(`li[data-node="${id}"]`)!;
  expect(within(row(first.id)).getByTestId("outline-meta")).toHaveTextContent("Paused");
  expect(row(first.id)).toHaveAttribute("data-status", "unused");
  expect(within(row(first.id)).getByRole("heading", { level: 3 })).toHaveClass("text-fg-muted");
  // Nothing to say, nothing drawn: the slot hides when empty, and the title keeps its weight.
  expect(within(row(second.id)).getByTestId("outline-meta")).toBeEmptyDOMElement();
  expect(row(second.id)).not.toHaveAttribute("data-status");
  expect(within(row(second.id)).getByRole("heading", { level: 3 })).toHaveClass("font-semibold");
  expect(new Set(seen)).toEqual(new Set(graph.nodes.map((n) => n.id)));
});

test("a run's state wins over unused in the outline", () => {
  const graph = sampleDraft();
  const [first] = graph.nodes;
  const { container } = renderIn(<CanvasOutline graph={graph} kinds={CATALOGUE_V1} mode="run" label="Flow" states={{ [first.id]: "running" }} unused={new Set([first.id])} />);
  expect(container.querySelector(`li[data-node="${first.id}"]`)).not.toHaveAttribute("data-status");
});

test("a refused edit and the problems say so with an error icon, not red text alone", async () => {
  const user = userEvent.setup();
  const problems: GraphProblem[] = [{ code: "workflow.graph_invalid", reason: "no_entry_trigger", message_key: "graph.no_entry_trigger" }];
  renderIn(<Host initial={{ nodes: [], edges: [] }} problems={problems} />);
  const problem = screen.getByText("The workflow needs a trigger to start it.").closest("li")!;
  expect(problem.querySelector("svg")).toHaveClass("lucide-circle-alert");
  for (let i = 0; i < 2; i++) {
    await user.selectOptions(screen.getByLabelText("Kind"), "Manual start");
    await user.click(screen.getByLabelText("Kind"));
    await user.keyboard("{Tab}start{Enter}");
  }
  const alert = screen.getByRole("alert");
  expect(alert).toHaveClass("text-danger");
  expect(alert.querySelector("svg")).toHaveClass("lucide-circle-alert");
  expect(alert.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  expect(alert.textContent).not.toBe("");
});

test("an agent step's row shows its agent's avatar, as the drawn node does; other steps keep their kind's icon", () => {
  const { container } = renderIn(<CanvasOutline graph={sampleDraft()} kinds={CATALOGUE_V1} mode="run" label="Flow" />);
  const row = (id: string) => container.querySelector<HTMLElement>(`li[data-node="${id}"]`)!;
  const avatar = within(row("triage")).getByTestId("agent-avatar");
  expect(within(avatar).getByTestId("agent-avatar-robot")).toBeInTheDocument();
  expect(avatar).toHaveClass("size-5");
  expect(within(row("webhook")).queryByTestId("agent-avatar")).toBeNull();
});

// The service lists kinds ordered by slug, so `agent.*` comes before `trigger.*` (oaf-ui#177).
const BY_SLUG = [...CATALOGUE_V1].sort((a, b) => a.slug.localeCompare(b.slug));

test("the add-step form starts on a trigger while the graph has none, even though the catalogue lists agents first", () => {
  expect(BY_SLUG[0].slug.startsWith("agent.")).toBe(true);
  renderIn(<Host initial={{ nodes: [], edges: [] }} kinds={BY_SLUG} />);
  const kind = screen.getByLabelText("Kind") as HTMLSelectElement;
  expect(kind.value.startsWith("trigger.")).toBe(true);
  // What the form shows first is what it will add.
  expect(kind.selectedIndex).toBe(0);
  const agent = { id: "ask", kind: { slug: "agent.published", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "per_item" as const };
  // A graph with steps but no trigger still asks for one.
  renderIn(<Host initial={{ nodes: [agent], edges: [] }} kinds={BY_SLUG} />);
  expect((screen.getAllByLabelText("Kind")[1] as HTMLSelectElement).value.startsWith("trigger.")).toBe(true);
});

test("once the graph has a trigger, the add-step form starts on the first kind in group order; a pick is kept", async () => {
  const user = userEvent.setup();
  const trigger = { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" as const };
  renderIn(<Host initial={{ nodes: [trigger], edges: [] }} kinds={BY_SLUG} />);
  const kind = screen.getByLabelText("Kind") as HTMLSelectElement;
  expect(kind.selectedIndex).toBe(0);
  const first = kind.value;
  await user.selectOptions(kind, "Filter");
  expect(kind.value).toBe("data.filter@1");
  expect(first).not.toBe(kind.value);
});

test("with no trigger kind to add, the form starts on the first kind in group order", () => {
  renderIn(<Host initial={{ nodes: [], edges: [] }} kinds={BY_SLUG.filter((k) => k.group !== "trigger")} />);
  const kind = screen.getByLabelText("Kind") as HTMLSelectElement;
  expect(kind.selectedIndex).toBe(0);
  expect(kind.value.startsWith("agent.")).toBe(true);
});
