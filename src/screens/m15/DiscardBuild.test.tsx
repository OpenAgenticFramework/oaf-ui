// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Discard from inside the builders (`DiscardBuild`): the draft is deleted and its conversation ends, after a
 * confirmation that names what is lost; a refused delete ends nothing; a build with no draft yet only ends
 * its conversation; a role that may not delete is not offered it. Only a true draft is offered (a stopped agent
 * or workflow was published), nothing is offered before the draft is read, and a failed read discards nothing.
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
import { discardOffer, type DiscardOfferInput } from "./DiscardBuild";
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

/**
 * A workflow build started the way a person does, in New workflow's "With the assistant", once the assistant
 * has made its draft workflow. The builder is not rendered yet.
 */
async function workflowBuild(user: ReturnType<typeof userEvent.setup>) {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.onboardingProfile().completed = true;
  fake.enableWorkflowAssistant();
  const started = await renderSignedIn(fake, () => <NewWorkflowDialog onClose={() => {}} initialWay="assistant" />);
  const start = await screen.findByRole("dialog");
  await waitFor(() => expect(within(start).getByRole("radio", { name: "With the assistant" })).toBeChecked());
  await user.type(within(start).getByRole("textbox", { name: /^Describe the workflow in one sentence/ }), "Answer open support tickets.");
  await user.click(within(start).getByRole("button", { name: "Start with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/build\/asc_/));
  started.unmount();
  const id = decodeURIComponent(window.location.pathname.split("/").at(-1)!);
  await waitFor(() => expect(fake.workflows.rows.length).toBe(1), { timeout: 5_000 });
  return { fake, id, workflow: fake.workflows.rows[0] };
}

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
  const user = userEvent.setup();
  const { fake, id, workflow } = await workflowBuild(user);
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  // The assistant has made the workflow: its name heads the page.
  await screen.findByRole("heading", { level: 1, name: workflow.name }, { timeout: 5_000 });
  const dialog = await openDiscard(user, "Discard draft");
  expect(dialog).toHaveTextContent(`You lose the workflow ${workflow.name} and everything set in it so far. The conversation that builds it ends.`);
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  await waitFor(() => expect(window.location.pathname).toBe("/"));
  expect(fake.requestsTo(`/v1/workflows/${workflow.id}`, "DELETE")).toHaveLength(1);
  expect(fake.requestsTo(discardPath(id), "POST")).toHaveLength(1);
});

test("the workflow builder: the draft deleted but the close refused, the builder no longer shows the workflow, and trying again ends the conversation", async () => {
  const user = userEvent.setup();
  const { fake, id, workflow } = await workflowBuild(user);
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  await screen.findByRole("heading", { level: 1, name: workflow.name }, { timeout: 5_000 });
  fake.failNext("POST", discardPath(id), 503, "platform.unavailable");
  let dialog = await openDiscard(user, "Discard draft");
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  expect(await within(dialog).findByRole("alert")).toBeVisible();
  expect(fake.workflows.rows.some((w) => w.id === workflow.id)).toBe(false);
  // Read again at once: the not-found wins over the copy read before, so only the conversation is left to end.
  await waitFor(() => expect(dialog).toHaveTextContent("Its draft has been removed already."));
  expect(dialog).not.toHaveTextContent(`You lose the workflow ${workflow.name}`);
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByRole("heading", { level: 1, name: workflow.name })).toBeNull();
  expect(screen.queryByTestId("builder-publish")).toBeNull();
  await user.click(screen.getByRole("button", { name: "More actions" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Discard build"]);
  await user.keyboard("{Escape}");
  dialog = await openDiscard(user, "Discard build");
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  await waitFor(() => expect(window.location.pathname).toBe("/"));
  expect(fake.requestsTo(`/v1/workflows/${workflow.id}`, "DELETE")).toHaveLength(1);
  expect(fake.requestsTo(discardPath(id), "POST")).toHaveLength(2);
});

test("the workflow builder: a draft already gone offers Discard build, which only ends the conversation", async () => {
  const user = userEvent.setup();
  const { fake, id, workflow } = await workflowBuild(user);
  fake.workflows.rows.splice(fake.workflows.rows.indexOf(workflow), 1);
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  const dialog = await openDiscard(user, "Discard build");
  expect(dialog).toHaveTextContent("Its draft has been removed already.");
  expect(screen.queryByRole("heading", { level: 1, name: workflow.name })).toBeNull();
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  await waitFor(() => expect(window.location.pathname).toBe("/"));
  expect(fake.requests.filter((r) => r.method === "DELETE")).toEqual([]);
  expect(fake.requestsTo(discardPath(id), "POST")).toHaveLength(1);
});

test("the workflow builder: a draft that fails to load is not taken for gone, and nothing is discarded", async () => {
  const user = userEvent.setup();
  const { fake, id, workflow } = await workflowBuild(user);
  fake.on("GET", `/v1/workflows/${workflow.id}`, () => new Response(JSON.stringify({ error: { code: "platform.unavailable", message: "down" } }), { status: 503, headers: { "content-type": "application/json" } }), Infinity);
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  const dialog = await openDiscard(user, "Discard build");
  expect(within(dialog).getByRole("heading", { name: "Can't discard yet" })).toBeVisible();
  expect(dialog).not.toHaveTextContent("Its draft has been removed already.");
  expect(within(dialog).queryByRole("button", { name: "Discard" })).toBeNull();
  expect(within(dialog).getByRole("button", { name: "Try again" })).toBeVisible();
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requests.filter((r) => r.method === "DELETE")).toEqual([]);
  expect(fake.requestsTo(discardPath(id), "POST")).toEqual([]);
});

// ---- what is offered (review of #299: P1-1, P1-2, P2-3) --------------------------------------------------

const known: DiscardOfferInput = {
  kind: "agent",
  changesKnown: true,
  changesFailed: false,
  id: "agt_1",
  item: { name: "Refunds", state: "draft", first_published_at: null, last_live_version: null },
  readFailed: false,
  mayDelete: true,
  mayClose: true,
  ended: false,
};

test("discardOffer: only a true draft, and only once it is known", () => {
  expect(discardOffer(known)).toEqual({ kind: "draft", draft: { kind: "agent", id: "agt_1", name: "Refunds" } });
  // Stopped: state draft again, but it was published.
  expect(discardOffer({ ...known, item: { name: "Refunds", state: "draft", first_published_at: "2026-12-01T00:00:00Z", last_live_version: 2 } })).toBeNull();
  expect(discardOffer({ ...known, item: { name: "Refunds", state: "published", first_published_at: "2026-12-01T00:00:00Z", last_live_version: 2 } })).toBeNull();
  // Still reading what the conversation made, or the draft itself: nothing yet.
  expect(discardOffer({ ...known, changesKnown: false, id: null, item: undefined })).toBeNull();
  expect(discardOffer({ ...known, item: undefined })).toBeNull();
  // A failed read: the dialog says it cannot tell, never "nothing built".
  expect(discardOffer({ ...known, item: undefined, readFailed: true })).toEqual({ kind: "unavailable" });
  expect(discardOffer({ ...known, changesKnown: false, changesFailed: true, id: null, item: undefined })).toEqual({ kind: "unavailable" });
  // Nothing made yet, or the draft gone: only the conversation.
  expect(discardOffer({ ...known, id: null, item: undefined })).toEqual({ kind: "nothing" });
  expect(discardOffer({ ...known, item: null })).toEqual({ kind: "gone" });
});

test("discardOffer: the draft goes only with its conversation, so no conversation is left open on nothing", () => {
  // Someone who may delete but cannot end the owner's open conversation (an admin): not offered.
  expect(discardOffer({ ...known, mayClose: false })).toBeNull();
  expect(discardOffer({ ...known, mayClose: false, id: null, item: undefined })).toBeNull();
  // Once the conversation has ended, the draft alone may go.
  expect(discardOffer({ ...known, mayClose: false, ended: true })).toEqual({ kind: "draft", draft: { kind: "agent", id: "agt_1", name: "Refunds" } });
  expect(discardOffer({ ...known, mayDelete: false })).toBeNull();
});

test("a stopped agent, which was published, is not offered Discard draft in the builder", async () => {
  const { fake, conversation, agentId } = await agentBuild();
  const agent = fake.agents.find((a) => a.id === agentId)!;
  Object.assign(agent, { state: "draft", current_version: null, first_published_at: "2026-12-01T00:00:00Z", last_live_version: 1 });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByRole("heading", { level: 1, name: agent.name }, { timeout: 5_000 });
  await user.click(await screen.findByRole("button", { name: "More actions" }, { timeout: 5_000 }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Edit by hand"]);
});

test("a stopped workflow, which was published, is not offered Discard draft in the builder", async () => {
  const user = userEvent.setup();
  const { fake, id, workflow } = await workflowBuild(user);
  Object.assign(workflow, { state: "draft", first_published_at: "2026-12-01T00:00:00Z", last_live_version: 1 });

  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  await screen.findByRole("heading", { level: 1, name: workflow.name }, { timeout: 5_000 });
  await user.click(await screen.findByRole("button", { name: "More actions" }, { timeout: 5_000 }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Edit by hand"]);
});

test("a draft that fails to load is not taken for nothing built: the dialog says so and discards nothing", async () => {
  const { fake, conversation, agentId } = await agentBuild();
  fake.on("GET", `/v1/agents/${agentId}`, () => new Response(JSON.stringify({ error: { code: "platform.unavailable", message: "down" } }), { status: 503, headers: { "content-type": "application/json" } }), Infinity);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const dialog = await openDiscard(user, "Discard build");
  expect(within(dialog).getByRole("heading", { name: "Can't discard yet" })).toBeVisible();
  expect(dialog).toHaveTextContent("The draft couldn't be loaded, so it isn't clear what discarding would remove. Nothing has been discarded.");
  expect(dialog).not.toHaveTextContent("nothing else is lost");
  expect(within(dialog).queryByRole("button", { name: "Discard" })).toBeNull();
  expect(within(dialog).getByRole("button", { name: "Try again" })).toBeVisible();
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requests.filter((r) => r.method === "DELETE")).toEqual([]);
  expect(fake.requestsTo(discardPath(conversation.id), "POST")).toEqual([]);
});

test("a delete refused because something uses the draft lists what uses it", async () => {
  const { fake, conversation, agentId } = await agentBuild();
  fake.agentReferrers.set(agentId, [{ kind: "workflow", id: "wf_7", version: 3 }]);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByTestId("builder-publish", {}, { timeout: 5_000 });
  const dialog = await openDiscard(user, "Discard draft");
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  expect(await within(dialog).findByRole("alert")).toBeVisible();
  expect(within(dialog).getByRole("list", { name: "Used by" })).toHaveTextContent("workflow wf_7, version 3");
  expect(fake.requestsTo(discardPath(conversation.id), "POST")).toEqual([]);
});

test("the draft deleted but the close refused: the builder no longer shows the draft, and trying again ends the conversation", async () => {
  const { fake, conversation, agentId } = await agentBuild();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByTestId("builder-publish", {}, { timeout: 5_000 });
  fake.failNext("POST", discardPath(conversation.id), 503, "platform.unavailable");
  let dialog = await openDiscard(user, "Discard draft");
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  expect(await within(dialog).findByRole("alert")).toBeVisible();
  expect(fake.agents.some((a) => a.id === agentId)).toBe(false);
  // Read again at once: the dialog now says the draft is gone, and only the conversation is left to end.
  await waitFor(() => expect(dialog).toHaveTextContent("Its draft has been removed already."));
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByTestId("builder-publish")).toBeNull();
  dialog = await openDiscard(user, "Discard build");
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  await waitFor(() => expect(window.location.pathname).toBe("/"));
  expect(fake.requestsTo(discardPath(conversation.id), "POST")).toHaveLength(2);
});

test("closing the dialog gives focus back to ⋯", async () => {
  const { fake, conversation } = await agentBuild();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByTestId("builder-publish", {}, { timeout: 5_000 });
  let dialog = await openDiscard(user, "Discard draft");
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "More actions" })).toHaveFocus());
  dialog = await openDiscard(user, "Discard draft");
  expect(dialog).toBeVisible();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.getByRole("button", { name: "More actions" })).toHaveFocus());
});

test("Discard leaves no request of the conversation waiting for a person", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  const runId = fake.assistantConversations.find((c) => c.id === conversation.id)!.run_id;
  expect(fake.pendingActions.some((a) => a.run_id === runId && a.status === "open")).toBe(true);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const dialog = await openDiscard(user, "Discard draft");
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  await waitFor(() => expect(window.location.pathname).toBe("/"));
  expect(fake.pendingActions.filter((a) => a.run_id === runId && a.status === "open")).toEqual([]);
});
