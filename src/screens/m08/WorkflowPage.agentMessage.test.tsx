// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A new agent step's message is mapped on the connection that leads to it, not in its settings (oaf-ui#380):
 * the step's panel says what is missing in words, offers to open that connection, and the connection offers to
 * add the `task` field. Back from the connection returns to the step.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { FAKE_NODE_KINDS } from "../../api/fake.workflows";
import type { GraphProblem, WorkflowGraph, WorkflowNode } from "../../ds/canvas/graph";
import { createI18n, i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import { EdgeMappingPanel } from "./EdgeMappingPanel";
import { NodePanel } from "./NodePanel";
import WorkflowPage from "./WorkflowPage";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 20_000 });

const AGENT = FAKE_NODE_KINDS.find((k) => k.slug === "agent.published");
const daily: WorkflowNode = { id: "daily", kind: { slug: "trigger.schedule", version: 1 }, settings: { cron: "0 9 * * *", time_zone: "UTC" }, position: { x: 0, y: 0 }, mode: "all_items" };
const summarize = (agentId: string): WorkflowNode => ({ id: "summarize", kind: { slug: "agent.published", version: 1 }, settings: { agent_id: agentId }, position: { x: 300, y: 0 }, mode: "per_item" });
const digest = (agentId: string, mapping: Record<string, string> | null = null): WorkflowGraph => ({
  nodes: [daily, summarize(agentId)],
  edges: [{ from_node: "daily", from_port: "main", to_node: "summarize", to_port: "main", mapping: mapping && { fields: mapping } }],
});
const TASK_MISSING: GraphProblem = { code: "workflow.graph_invalid", reason: "agent_task_missing", node_id: "summarize", edge_index: 0, message_key: "graph.agent_task_missing" };

test("the reasons the contract added have their own words, in English and Spanish (no generic fallback)", () => {
  for (const lang of ["en", "es"] as const) {
    const i18n = createI18n(lang);
    // `connection_does_not_fit` is in the lazy `stepConnection` catalogue, loaded with a tool step's connection.
    for (const reason of ["agent_task_missing", "agent_input_missing", "node_unreachable"]) {
      expect(i18n.exists(`errors.graph.${reason}`), `${lang} ${reason}`).toBe(true);
    }
  }
  expect(createI18n("es").t("errors.graph.agent_task_missing")).toBe('Este paso de agente aún no tiene mensaje. Llega por la conexión que entra a él: asigna ahí un campo llamado "task".');
});

test("the step's panel says the message is missing and opens the connection that leads to it", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  const opened: number[] = [];
  await renderSignedIn(fake, () => (
    <NodePanel node={summarize(lead.id)} kind={AGENT} problems={[TASK_MISSING]} editable onChange={() => {}} onClose={() => {}} graph={digest(lead.id)} onOpenConnection={(i) => opened.push(i)} />
  ));
  expect(screen.getByText('This agent step has no message yet. It comes from the connection that leads to it: map a field named "task" there.')).toBeVisible();
  expect(screen.queryByText("The workflow has a problem that stops it from running.")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Open the connection from daily" }));
  expect(opened).toEqual([0]);
});

test("without a way to open connections (a read-only view) the problem is words only", async () => {
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  await renderSignedIn(fake, () => <NodePanel node={summarize(lead.id)} kind={AGENT} problems={[TASK_MISSING]} editable={false} onChange={() => {}} onClose={() => {}} />);
  expect(screen.getByText(/This agent step has no message yet/)).toBeVisible();
  expect(screen.queryByTestId("step-open-connection")).toBeNull();
});

test("once mapped, the step says which connection gives its message, with a link to it", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  const opened: number[] = [];
  await renderSignedIn(fake, () => (
    <NodePanel node={summarize(lead.id)} kind={AGENT} problems={[]} editable onChange={() => {}} onClose={() => {}} graph={digest(lead.id, { task: "{{ item.slot }}" })} onOpenConnection={(i) => opened.push(i)} />
  ));
  expect(screen.getByTestId("step-message-sources")).toHaveTextContent("Its message comes from the connection from daily (task).");
  await user.click(screen.getByRole("button", { name: "Open the connection" }));
  expect(opened).toEqual([0]);
});

test("the connection says what its step needs and adds the task field, its value focused", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  const wf = fake.workflows.draft("Daily digest", digest(lead.id));
  const onChange = vi.fn();
  await renderSignedIn(fake, () => (
    <EdgeMappingPanel workflowId={wf.id} graph={digest(lead.id)} index={0} editable onChange={onChange} onClose={() => {}} problems={[TASK_MISSING]} />
  ));
  const needs = screen.getByTestId("mapping-needs");
  expect(needs).toHaveTextContent('summarize needs its message: add a field named "task" with what the agent should read.');
  await user.click(within(needs).getByRole("button", { name: "Add the task field" }));
  await waitFor(() => expect(screen.getByLabelText("Value of task")).toHaveFocus());
  // Not written while empty (review of #435, F1): the service would refuse an empty expression. The row says why.
  for (const [graph] of onChange.mock.calls as [WorkflowGraph][]) expect(graph.edges[0].mapping?.fields ?? {}).not.toHaveProperty("task");
  expect(screen.getByTestId("mapping-value-needed")).toHaveTextContent("Give task a value: pick a field or write an expression. It is saved once it has one.");
  // Read with the value box, where the focus is (review of #435, N1).
  expect(screen.getByLabelText("Value of task")).toHaveAccessibleDescription("Give task a value: pick a field or write an expression. It is saved once it has one.");
  // Once a row has that name, the button goes; the words stay until the next save says otherwise.
  expect(within(needs).queryByRole("button", { name: "Add the task field" })).toBeNull();
  await user.type(screen.getByLabelText("Value of task"), "item.slot");
  expect((onChange.mock.lastCall![0] as WorkflowGraph).edges[0].mapping).toEqual({ fields: { task: "item.slot" } });
  expect(screen.queryByTestId("mapping-value-needed")).toBeNull();
  expect(screen.getByLabelText("Value of task")).not.toHaveAccessibleDescription();
});

test("an agent with input fields is offered only the input field, even when the task reason comes too (review of #435, F5)", async () => {
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  const wf = fake.workflows.draft("Daily digest", digest(lead.id));
  const inputMissing: GraphProblem = { ...TASK_MISSING, reason: "agent_input_missing", message_key: "graph.agent_input_missing" };
  await renderSignedIn(fake, () => (
    <EdgeMappingPanel workflowId={wf.id} graph={digest(lead.id)} index={0} editable onChange={() => {}} onClose={() => {}} problems={[TASK_MISSING, inputMissing]} />
  ));
  const needs = screen.getByTestId("mapping-needs");
  expect(needs).toHaveTextContent('summarize has input fields: add one field named "input" with them');
  expect(within(needs).getByRole("button", { name: "Add the input field" })).toBeVisible();
  expect(within(needs).queryByRole("button", { name: "Add the task field" })).toBeNull();
});

test("an empty task gives no message: the step does not claim one (review of #435, F1)", async () => {
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  await renderSignedIn(fake, () => (
    <NodePanel node={summarize(lead.id)} kind={AGENT} problems={[]} editable onChange={() => {}} onClose={() => {}} graph={digest(lead.id, { task: "  " })} onOpenConnection={() => {}} />
  ));
  expect(screen.queryByTestId("step-message-sources")).toBeNull();
});

test("on the workflow page: step → its connection → back to the step, in Spanish", async () => {
  await i18n.changeLanguage("es");
  try {
    const user = userEvent.setup();
    const fake = new FakeApi();
    const lead = fake.publishAgent({ name: "Lead triage" });
    const wf = fake.workflows.draft("Daily digest", digest(lead.id));
    await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} lockRenewMs={60_000} lockPollMs={60_000} />);
    await screen.findByTestId("save-status", {}, { timeout: 5_000 });
    await user.click(await screen.findByRole("switch", { name: "Ver como lista" }));
    const outline = await screen.findByRole("region", { name: "Esquema de Daily digest" });
    await user.click(within(outline).getByRole("button", { name: "Abrir paso summarize" }));
    const step = await screen.findByTestId("edit-step");
    expect(within(step).getByText(/Este paso de agente aún no tiene mensaje/)).toBeVisible();
    await user.click(within(step).getByRole("button", { name: "Abrir la conexión desde daily" }));
    const connection = await screen.findByTestId("edit-connection");
    expect(within(connection).getByTestId("mapping-needs")).toHaveTextContent('summarize necesita su mensaje: añade un campo llamado "task"');
    expect(within(connection).getByRole("heading", { level: 2, name: /^Conexión daily/ })).toHaveFocus();
    // Added and left empty (review of #435, F1): nothing is saved, so the step keeps its own words and button,
    // never the service's answer to an empty expression.
    await user.click(within(connection).getByRole("button", { name: "Añadir el campo task" }));
    await waitFor(() => expect(screen.getByLabelText("Valor de task")).toHaveFocus());
    // Past the draft's save delay (500 ms), so a save of the empty field would have happened (review of #435, N2).
    await new Promise((r) => setTimeout(r, 800));
    await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
    expect((fake.workflows.row(wf.id)!.graph as unknown as WorkflowGraph).edges[0].mapping?.fields ?? {}).not.toHaveProperty("task");
    await user.click(within(connection).getByRole("button", { name: "Volver a summarize" }));
    const back = await screen.findByTestId("edit-step");
    expect(within(back).getByRole("heading", { level: 2, name: /^summarize/ })).toHaveFocus();
    expect(within(back).getByText(/Este paso de agente aún no tiene mensaje/)).toBeVisible();
    expect(within(back).getByRole("button", { name: "Abrir la conexión desde daily" })).toBeVisible();
    expect(within(back).queryByText("La expresión tiene un error en la posición marcada.")).toBeNull();
    expect((fake.workflows.row(wf.id)!.graph as unknown as WorkflowGraph).edges[0].mapping?.fields ?? {}).not.toHaveProperty("task");
  } finally {
    await i18n.changeLanguage("en");
  }
});
