// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Discard from inside the builders (`DiscardBuild`): the draft is deleted and its conversation ends, after a
 * confirmation that names what is lost; a refused delete ends nothing; a build with no draft yet only ends
 * its conversation; a role that may not delete is not offered it.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import NewWorkflowDialog from "../m08/NewWorkflowDialog";
import AgentBuilder from "./AgentBuilder";
import { forgetUnstored } from "./assistant";
import WorkflowBuilder from "./WorkflowBuilder";

vi.setConfig({ testTimeout: 30_000 });

afterEach(async () => {
  forgetUnstored();
  window.history.pushState(null, "", "/");
  await act(() => i18n.changeLanguage("en"));
});

async function post(fake: FakeApi, path: string, body: unknown) {
  const r = await fake.fetch(`${fake.baseUrl}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  return (await r.json()) as { id: string; run_id: string };
}

/** An agent build the assistant has made a draft in, with its requests answered elsewhere. */
async function agentBuild() {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  for (const action of fake.pendingActions) Object.assign(action, { status: "cancelled" });
  const agentId = fake.agentAssistant.changes.find((c) => c.conversation_id === conversation.id && c.operation_id === "createAgent")!.target_id;
  return { fake, conversation, agentId };
}

const discardPath = (id: string) => `/v1/assistant/conversations/${id}/discard`;

async function openDiscard(user: ReturnType<typeof userEvent.setup>, item: string) {
  await user.click(await screen.findByRole("button", { name: "More actions" }, { timeout: 5_000 }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
  return screen.findByRole("dialog");
}

test("Discard draft names the agent and the conversation it ends; Cancel keeps both; Discard removes the draft, ends the conversation and goes Home", async () => {
  const { fake, conversation, agentId } = await agentBuild();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByTestId("builder-publish", {}, { timeout: 5_000 });
  const name = fake.agents.find((a) => a.id === agentId)!.name;

  let dialog = await openDiscard(user, "Discard draft");
  expect(within(dialog).getByRole("heading", { name: `Discard ${name}?` })).toBeVisible();
  expect(dialog).toHaveTextContent(`You lose the agent ${name} and everything set in it so far. The conversation that builds it ends. This can't be undone.`);
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo(`/v1/agents/${agentId}`, "DELETE")).toEqual([]);
  expect(fake.requestsTo(discardPath(conversation.id), "POST")).toEqual([]);

  dialog = await openDiscard(user, "Discard draft");
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  await waitFor(() => expect(window.location.pathname).toBe("/"));
  expect(fake.requestsTo(`/v1/agents/${agentId}`, "DELETE")).toHaveLength(1);
  expect(fake.requestsTo(discardPath(conversation.id), "POST")).toHaveLength(1);
  // The draft goes first: the conversation ends only once it is gone.
  const order = fake.requests.filter((r) => (r.method === "DELETE" && r.path === `/v1/agents/${agentId}`) || (r.method === "POST" && r.path === discardPath(conversation.id)));
  expect(order.map((r) => r.method)).toEqual(["DELETE", "POST"]);
});

test("a refused delete says why in the dialog and ends nothing", async () => {
  const { fake, conversation, agentId } = await agentBuild();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByTestId("builder-publish", {}, { timeout: 5_000 });
  fake.failNext("DELETE", `/v1/agents/${agentId}`, 503, "platform.unavailable");
  const dialog = await openDiscard(user, "Discard draft");
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  expect(await within(dialog).findByRole("alert")).toBeVisible();
  expect(fake.requestsTo(discardPath(conversation.id), "POST")).toEqual([]);
  // The dialog stays, with the draft and the conversation as they were.
  expect(dialog).toBeVisible();
  expect(fake.agents.some((a) => a.id === agentId)).toBe(true);
});

test("a build with no draft yet offers Discard build, which only ends the conversation", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByTestId("builder-empty");
  const dialog = await openDiscard(user, "Discard build");
  expect(within(dialog).getByRole("heading", { name: "Discard this build?" })).toBeVisible();
  expect(dialog).toHaveTextContent("The conversation with the assistant ends. Nothing has been built yet, so nothing else is lost.");
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  await waitFor(() => expect(window.location.pathname).toBe("/"));
  expect(fake.requestsTo(discardPath(conversation.id), "POST")).toHaveLength(1);
  expect(fake.requests.filter((r) => r.method === "DELETE")).toEqual([]);
});

test("a role that may not delete agents is not offered Discard draft", async () => {
  const { fake, conversation } = await agentBuild();
  fake.on(
    "GET",
    "/v1/roles",
    () => new Response(JSON.stringify([{ role: "owner", actions: ["provider.read", "assistant.read", "assistant.converse", "agent.read", "agent.edit"] }]), { status: 200, headers: { "content-type": "application/json" } }),
    Infinity,
  );
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByTestId("builder-publish", {}, { timeout: 5_000 });
  await user.click(screen.getByRole("button", { name: "More actions" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Edit by hand"]);
});

test("in Spanish the dialog says Descartar, and what is lost", async () => {
  const { fake, conversation, agentId } = await agentBuild();
  await act(() => i18n.changeLanguage("es"));
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const name = fake.agents.find((a) => a.id === agentId)!.name;
  await user.click(await screen.findByRole("button", { name: "Más acciones" }, { timeout: 5_000 }));
  await user.click(await screen.findByRole("menuitem", { name: "Descartar borrador" }));
  const dialog = await screen.findByRole("dialog", { name: `¿Descartar ${name}?` });
  expect(dialog).toHaveTextContent(`Pierdes el agente ${name} y todo lo que tiene configurado hasta ahora.`);
  expect(within(dialog).getByRole("button", { name: "Descartar" })).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeVisible();
});

test("the workflow builder discards its draft workflow and ends the conversation", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.onboardingProfile().completed = true;
  fake.enableWorkflowAssistant();
  const user = userEvent.setup();
  // Started the way a person does, in New workflow's "With the assistant".
  const started = await renderSignedIn(fake, () => <NewWorkflowDialog onClose={() => {}} initialWay="assistant" />);
  const start = await screen.findByRole("dialog");
  await waitFor(() => expect(within(start).getByRole("radio", { name: "With the assistant" })).toBeChecked());
  await user.type(within(start).getByRole("textbox", { name: /^Describe the workflow in one sentence/ }), "Answer open support tickets.");
  await user.click(within(start).getByRole("button", { name: "Start with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/build\/asc_/));
  started.unmount();
  const id = decodeURIComponent(window.location.pathname.split("/").at(-1)!);

  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  // The assistant has made the workflow: its name heads the page.
  await waitFor(() => expect(fake.workflows.rows.length).toBe(1), { timeout: 5_000 });
  const workflow = fake.workflows.rows[0];
  await screen.findByRole("heading", { level: 1, name: workflow.name }, { timeout: 5_000 });
  const dialog = await openDiscard(user, "Discard draft");
  expect(dialog).toHaveTextContent(`You lose the workflow ${workflow.name} and everything set in it so far. The conversation that builds it ends.`);
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  await waitFor(() => expect(window.location.pathname).toBe("/"));
  expect(fake.requestsTo(`/v1/workflows/${workflow.id}`, "DELETE")).toHaveLength(1);
  expect(fake.requestsTo(discardPath(id), "POST")).toHaveLength(1);
});
