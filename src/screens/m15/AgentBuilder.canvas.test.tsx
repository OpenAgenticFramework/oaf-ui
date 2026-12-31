// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent builder as a canvas page (redesign slice C4b): the draft's diagram and one right panel
 * (Assistant · Edit · Steps · History) whose head is the page header; Publish asks the assistant, so it
 * comes back as an approval card; the next steps when the assistant is done; Steps and History as tabs,
 * never modals (decision 20, oaf-ui#101); ⋯ with Edit by hand and Discard draft; and `/agents/build`
 * opening the New agent modal.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { robotFeatures } from "../../ds/avatar/robot";
import { ShellRoutes } from "../../App";
import { renderSignedIn } from "../harness";
import AgentBuilder from "./AgentBuilder";
import { headingOrderProblems } from "./headingOrder";
import { forgetUnstored } from "./assistant";

vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  forgetUnstored();
  window.history.pushState(null, "", "/");
});

async function post(fake: FakeApi, path: string, body: unknown) {
  const r = await fake.fetch(`${fake.baseUrl}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  return (await r.json()) as { id: string; run_id: string };
}

/** A build the assistant has done: the agent made, and the requests it made answered elsewhere. */
async function builtAndQuiet(sentence = "Answer questions about our refund policy.") {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: sentence });
  for (const action of fake.pendingActions) Object.assign(action, { status: "cancelled" });
  const agentId = fake.agentAssistant.changes.find((c) => c.conversation_id === conversation.id && c.operation_id === "createAgent")!.target_id;
  return { fake, conversation, agentId };
}

test("the canvas: the draft's diagram, and one panel whose head names the agent, its state and Publish", async () => {
  const { fake, conversation } = await builtAndQuiet();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const heading = await screen.findByRole("heading", { level: 1, name: /Answer questions about our refund policy/ }, { timeout: 5_000 });
  expect(heading).toBeVisible();
  const panel = screen.getByRole("region", { name: "Builder panel" });
  expect(within(panel).getByText("Draft")).toBeVisible();
  expect(within(panel).getByRole("tab", { name: "Assistant" })).toHaveAttribute("aria-selected", "true");
  expect(within(panel).getByRole("tab", { name: "Edit" })).toBeVisible();
  // The diagram, read from the draft the assistant wrote.
  expect(await screen.findByRole("region", { name: /diagram/i })).toBeVisible();
  expect(await screen.findByTestId("builder-publish")).toBeEnabled();
  // Nothing waits: no "Needs you".
  expect(screen.queryByTestId("needs-you")).toBeNull();
});

test("Publish asks the assistant through the chat, so publishing comes back as its approval card", async () => {
  const { fake, conversation } = await builtAndQuiet();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await user.click(await screen.findByTestId("builder-publish", {}, { timeout: 5_000 }));
  await waitFor(() => expect(fake.requestsTo(`/v1/assistant/conversations/${conversation.id}/messages`, "POST").at(-1)?.body).toEqual({ text: "Please publish this agent." }));
  // Nothing was published from the page itself.
  expect(fake.requests.filter((r) => r.method === "POST" && /\/publish$/.test(r.path))).toEqual([]);
  // The message is in the conversation, as the person's own.
  expect(await screen.findByText("Please publish this agent.")).toBeVisible();
});

test("while a request waits the head says Needs you and Publish steps aside for the card's Approve", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const card = await screen.findByTestId("approval-card", {}, { timeout: 5_000 });
  expect(screen.getByTestId("needs-you")).toHaveTextContent("Needs you");
  // The solid Needs you chip (its teal fill and hand), not the outline badge of a plain state.
  expect(screen.getByTestId("needs-you").querySelector("[data-tone]")).toHaveAttribute("data-tone", "needs-you");
  expect(screen.queryByTestId("builder-publish")).toBeNull();
  // The card's Approve is the one primary on the page.
  expect(within(card).getByRole("button", { name: "Approve" })).toBeEnabled();
  // Inline, in the conversation.
  expect(screen.getAllByRole("region", { name: "Conversation with the assistant" })[0]).toContainElement(card);
});

test("when the assistant is done: Try it opens the agent's chat on the draft, Publish asks, Keep building goes back to the box; never Run", async () => {
  const { fake, conversation, agentId } = await builtAndQuiet();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const next = await screen.findByTestId("builder-next-steps", {}, { timeout: 5_000 });
  expect(within(next).getByRole("link", { name: "Try it" })).toHaveAttribute("href", `/agents/${agentId}?tab=chat`);
  expect(within(next).getByRole("button", { name: "Publish" })).toBeVisible();
  expect(within(next).queryByRole("button", { name: /Run/ })).toBeNull();
  expect(within(next).queryByRole("link", { name: /Run/ })).toBeNull();
  await user.click(within(next).getByRole("button", { name: "Keep building" }));
  await waitFor(() => expect(screen.getByLabelText("Message the assistant")).toHaveFocus());
  expect(screen.queryByTestId("builder-next-steps")).toBeNull();
});

test("the Assistant tab skips no heading level under the panel's h1: the done card is an h2 (oaf-ui#167)", async () => {
  const { fake, conversation } = await builtAndQuiet();
  const view = await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const next = await screen.findByTestId("builder-next-steps", {}, { timeout: 5_000 });
  expect(within(next).getByRole("heading", { level: 2, name: "The draft is ready" })).toBeVisible();
  expect(await headingOrderProblems(view.container)).toEqual([]);
});

test("the Assistant tab skips no heading level while an approval card waits (oaf-ui#167)", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  const view = await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const card = await screen.findByTestId("approval-card", {}, { timeout: 5_000 });
  expect(within(card).getByRole("heading", { level: 2 })).toBeVisible();
  expect(await headingOrderProblems(view.container)).toEqual([]);
});

test("the Assistant tab skips no heading level while the builder waits for a connection (oaf-ui#167)", async () => {
  const { fake, conversation } = await builtAndQuiet();
  const view = await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  fake.plantPendingAction({
    kind: "form",
    run_id: conversation.run_id,
    created_by_run: conversation.run_id,
    subject: "Connect an account: gmail",
    form_schema: { type: "object", properties: {}, additionalProperties: false, "x-oaf-connection-kind": "gmail" },
  });
  const setup = await screen.findByTestId("inline-connection-setup", {}, { timeout: 5_000 });
  expect(within(setup).getByRole("heading", { level: 2, name: "Connect an account" })).toBeVisible();
  // The form's own title (Connect Gmail) sits one level under the card's.
  expect(await within(setup).findByRole("heading", { level: 3, name: "Connect Gmail" })).toBeVisible();
  expect(await headingOrderProblems(view.container)).toEqual([]);
});

test("the last step opens the Steps tab, not a modal: every step and the changes, beside the diagram", async () => {
  const { fake, conversation } = await builtAndQuiet();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const last = await screen.findByTestId("builder-last-step", {}, { timeout: 5_000 });
  expect(last).toHaveTextContent(/^Last step: /);
  expect(last).not.toHaveAttribute("aria-haspopup");
  await user.click(last);
  expect(screen.getByRole("tab", { name: "Steps" })).toHaveAttribute("aria-selected", "true");
  const steps = screen.getByRole("tabpanel", { name: "Steps" });
  await waitFor(() => expect(within(steps).getByRole("heading", { name: "What the assistant did" })).toHaveFocus());
  expect(within(steps).getAllByTestId("builder-log-line").length).toBeGreaterThan(1);
  expect(within(steps).getAllByText("Created the agent")[0]).toBeVisible();
  // The changes, with their Undo, are there too; and nothing opened a dialog.
  expect(within(steps).getAllByRole("button", { name: /^Undo/ }).length).toBeGreaterThan(0);
  expect(screen.queryByRole("dialog")).toBeNull();
  // The diagram stays on screen beside it.
  expect(screen.getByRole("region", { name: /diagram/i })).toBeVisible();
});

test("Steps and History are tabs with their shortcuts", async () => {
  const { fake, conversation } = await builtAndQuiet();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByTestId("builder-publish", {}, { timeout: 5_000 });
  expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Assistant", "Edit", "Steps", "History"]);
  expect(screen.getByRole("tab", { name: "Steps" })).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+S");
  expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+H");
});

test("⋯ offers Edit by hand (the agent page on Edit) and Discard draft; History is a tab, not in ⋯", async () => {
  const { fake, conversation, agentId } = await builtAndQuiet();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByTestId("builder-publish", {}, { timeout: 5_000 });
  await user.click(screen.getByRole("button", { name: "More actions" }));
  expect(await screen.findByRole("menuitem", { name: "Discard draft" })).toBeVisible();
  expect(screen.queryByRole("menuitem", { name: "History" })).toBeNull();
  await user.click(screen.getByRole("menuitem", { name: "Edit by hand" }));
  await waitFor(() => expect(`${window.location.pathname}${window.location.search}`).toBe(`/agents/${agentId}?tab=edit`));
});

test("Edit links to the agent page's Edit, and a node of the diagram opens Edit on itself", async () => {
  const { fake, conversation, agentId } = await builtAndQuiet();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByTestId("builder-publish", {}, { timeout: 5_000 });
  await user.click(screen.getByRole("tab", { name: "Edit" }));
  const edit = screen.getByRole("tabpanel", { name: "Edit" });
  expect(within(edit).getByRole("link", { name: "Edit by hand" })).toHaveAttribute("href", `/agents/${agentId}?tab=edit`);

  await user.click(screen.getByRole("tab", { name: "Assistant" }));
  const diagram = await screen.findByRole("region", { name: /diagram/i });
  // The first node (the tools row, run picker and Legend, comes before the nodes).
  await user.click(diagram.querySelector<HTMLElement>("[data-node-id] button")!);
  expect(screen.getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-selected", "true");
  const details = await screen.findByTestId("node-details");
  expect(within(details).getByRole("link", { name: "Change this by hand" })).toHaveAttribute("href", `/agents/${agentId}?tab=edit`);
  // The hidden label of the details is a word, never i18next's "returned an object" text (oaf-ui#149).
  expect(within(details).getByRole("term")).toHaveTextContent(/^Part$/);
});

test("History lists this agent's conversations with the assistant, read-only, and opens one", async () => {
  const { fake, conversation, agentId } = await builtAndQuiet();
  // A later change conversation about the same agent, and a build of another agent.
  const change = await post(fake, "/v1/assistant/conversations", { mode: "change_agent", target_id: agentId });
  const other = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${other.id}/messages`, { text: "Sort the invoices by date." });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByTestId("builder-publish", {}, { timeout: 5_000 });
  await user.click(screen.getByRole("tab", { name: "History" }));
  const history = screen.getByRole("tabpanel", { name: "History" });
  expect(within(history).getByRole("heading", { name: "Conversations with the assistant" })).toBeVisible();
  await waitFor(() => expect(within(history).getAllByTestId("builder-history-row")).toHaveLength(2));
  expect(screen.queryByRole("dialog")).toBeNull();
  const rows = within(history).getAllByTestId("builder-history-row");
  expect(rows.map((r) => r.dataset.conversation).sort()).toEqual([conversation.id, change.id].sort());
  expect(within(rows.find((r) => r.dataset.conversation === conversation.id)!).getByText("This conversation")).toBeVisible();
  // Nothing in it changes anything: the only controls are the ways to open a conversation.
  const changeRow = rows.find((r) => r.dataset.conversation === change.id)!;
  expect(within(changeRow).getByText(/^Change · /)).toBeVisible();
  await user.click(within(changeRow).getByRole("link", { name: /^Open the conversation of / }));
  await waitFor(() => expect(window.location.pathname).toBe(`/agents/build/${change.id}`));
});

test("before the assistant has made an agent, History lists the person's agent builds", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const earlier = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await screen.findByTestId("builder-empty");
  await user.click(screen.getByRole("tab", { name: "History" }));
  const history = screen.getByRole("tabpanel", { name: "History" });
  await waitFor(() => expect(within(history).getAllByTestId("builder-history-row").map((r) => r.dataset.conversation)).toEqual([conversation.id, earlier.id]));
  // No agent yet: nothing to edit, and Discard build ends the conversation only.
  await user.click(screen.getByRole("button", { name: "More actions" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Discard build"]);
});

test("/agents/build opens the New agent modal, keeping what the address carried", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  window.history.pushState(null, "", "/agents/build?description=Refunds");
  await renderSignedIn(fake, () => <ShellRoutes path="/agents/build" />);
  await waitFor(() => expect(`${window.location.pathname}${window.location.search}`).toBe("/agents?new=1&description=Refunds"));
});

test("the built draft's sub-agents take name and robot from the agent directory; one the person cannot read is named in words, never by id", async () => {
  const { fake, conversation, agentId } = await builtAndQuiet();
  const helper = fake.publishAgent({ name: "Refund helper" });
  const hidden = "agt_0123456789abcdef0123456789abcdef";
  const hue = (seed: string) => String(robotFeatures(seed).hue);
  // A stored seed whose robot is neither the helper id's nor the hidden child's, so a robot drawn from the id, or
  // one robot for both children, would show.
  const seed = ["robot-seed-b", "robot-seed-d", "robot-seed-e"].find((s) => hue(s) !== hue(helper.id) && hue(s) !== hue(hidden))!;
  expect(seed).toBeDefined();
  helper.avatar_seed = seed;
  fake.agents.find((a) => a.id === agentId)!.child_agents = [helper.id, hidden];
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const diagram = await screen.findByRole("region", { name: "Agent diagram" }, { timeout: 5_000 });
  const nodeOf = (id: string) => diagram.querySelector<HTMLElement>(`[data-node-id="cap-child-${id}"]`)!;

  await within(diagram).findByRole("button", { name: /^Refund helper/ }, { timeout: 8_000 });
  // The helper's own robot, drawn from its stored seed.
  await waitFor(() => expect(within(nodeOf(helper.id)).getByTestId("agent-avatar")).toHaveAttribute("data-hue", hue(seed)));
  expect(within(nodeOf(helper.id)).getByTestId("agent-avatar-robot")).toBeInTheDocument();

  const unreadable = nodeOf(hidden);
  expect(within(unreadable).getByRole("button", { name: /^An agent you can't see/ })).toBeVisible();
  expect(unreadable).not.toHaveTextContent(hidden);
  // A robot drawn from its id once its seed cannot be read, never the empty tile left pending.
  await waitFor(() => expect(within(unreadable).getByTestId("agent-avatar")).toHaveAttribute("data-hue", hue(hidden)));
  expect(within(unreadable).getByTestId("agent-avatar")).not.toHaveAttribute("data-pending");
  expect(within(unreadable).getByTestId("agent-avatar-robot")).toBeInTheDocument();
});
