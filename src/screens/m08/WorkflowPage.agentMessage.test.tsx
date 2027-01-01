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
  expect((onChange.mock.lastCall![0] as WorkflowGraph).edges[0].mapping).toEqual({ fields: { task: "" } });
  await waitFor(() => expect(screen.getByLabelText("Value of task")).toHaveFocus());
  // Once a row has that name, the button goes; the words stay until the next save says otherwise.
  expect(within(needs).queryByRole("button", { name: "Add the task field" })).toBeNull();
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
    await user.click(within(connection).getByRole("button", { name: "Volver a summarize" }));
    const back = await screen.findByTestId("edit-step");
    expect(within(back).getByRole("heading", { level: 2, name: /^summarize/ })).toHaveFocus();
  } finally {
    await i18n.changeLanguage("en");
  }
});
