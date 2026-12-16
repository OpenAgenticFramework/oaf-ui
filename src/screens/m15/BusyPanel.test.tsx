// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The builder's target panel is held while the assistant works on it (OpenAgenticFramework#624):
 * inert and announced during a turn, still held but with its approval card usable while a request
 * waits, and back the moment the turn ends. For the agent builder and the workflow builder.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentBuilder from "./AgentBuilder";
import WorkflowBuilder from "./WorkflowBuilder";
import { forgetUnstored, rememberUnstored } from "./assistant";

afterEach(() => forgetUnstored());

async function post(fake: FakeApi, path: string, body: unknown) {
  const r = await fake.fetch(`${fake.baseUrl}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  return (await r.json()) as { id: string };
}

const panel = () => screen.getByTestId("busy-panel");
const held = (state: string) => waitFor(() => expect(panel()).toHaveAttribute("data-busy", state), { timeout: 5_000 });
const inner = () => panel().firstElementChild as HTMLElement;

// The agent builder has no panel to hold (redesign C4b: it edits on the agent page), so what the rule
// holds there is said on its canvas (`data-busy`), in its save state, and by Publish.
const canvas = () => screen.getByTestId("builder-canvas");
const agentHeld = (state: string) => waitFor(() => expect(canvas()).toHaveAttribute("data-busy", state), { timeout: 5_000 });

test("agent builder: held during a turn, the card usable while it waits, free once the build is done", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);

  // The build asked to test: held for the person, and Publish steps aside for the card's Approve.
  await agentHeld("approval");
  expect(screen.queryByTestId("builder-publish")).toBeNull();
  const card = screen.getByTestId("approval-card");

  // The card works: approving the test, then publish, ends the requests.
  await user.click(within(card).getByRole("button", { name: "Approve" }));
  // Answered on the card, in one step (decision 8, oaf-ui#128): no confirm dialog.
  expect(screen.queryByRole("dialog")).toBeNull();
  const publish = await screen.findByTestId("approval-card");
  await waitFor(() => expect(publish).toHaveTextContent("Publish"));
  await user.click(within(publish).getByRole("button", { name: "Approve" }));
  // Answered on the card, in one step (decision 8, oaf-ui#128): no confirm dialog.
  expect(screen.queryByRole("dialog")).toBeNull();

  // No request and no turn owed: free again, without a reload, and published with nothing new to publish.
  await agentHeld("no");
  // "Publishing…" stays until the agent is read again with its new version, which is a poll after the
  // turn is free (AgentBuilder's `publishing`): wait for the words, never read them the moment it is free.
  await waitFor(() => expect(screen.getByTestId("save-state")).toHaveTextContent("All changes saved"), { timeout: 5_000 });
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toBeVisible());
  expect(screen.queryByTestId("builder-publish")).toBeNull();
});

test("agent builder: a turn still being written holds the page as working, and the reply frees it", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  // A conversation whose agent is built and has no request left.
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  for (const action of fake.pendingActions) Object.assign(action, { status: "cancelled" });
  // The next turn is stored only after a while, as a long turn is.
  fake.assistantTurnMs = 1_500;
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await agentHeld("no");
  expect(await screen.findByTestId("builder-publish")).toBeEnabled();
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Message the assistant"), "Make it more formal.");
  await user.click(screen.getByRole("button", { name: "Send" }));

  await agentHeld("working");
  expect(screen.getByTestId("save-state")).toHaveTextContent("Saving…");
  expect(screen.getByTestId("builder-publish")).toBeDisabled();
  // The Edit tab says the assistant is changing the draft.
  expect(screen.getByText(/The assistant is changing the draft right now/)).toBeInTheDocument();
  // The chat stays usable meanwhile.
  expect(screen.getByLabelText("Message the assistant")).not.toHaveAttribute("disabled");

  await agentHeld("no");
  expect(await screen.findByTestId("builder-publish")).toBeEnabled();
});

test("workflow builder: held while its request waits, its card usable", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.onboardingProfile().completed = true;
  fake.enableWorkflowAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_workflow" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer open support tickets." });
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={conversation.id} pollMs={20} />);
  await held("approval");
  expect(inner()).toHaveAttribute("inert");
  const card = await screen.findByTestId("approval-card");
  expect(panel()).not.toContainElement(card);
  expect(within(card).getByRole("button", { name: "Approve" })).toBeEnabled();
});

test("a builder opened while the turns cannot be read holds the panel, a message sent or not", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  for (const action of fake.pendingActions) Object.assign(action, { status: "cancelled" });
  // A fresh session (nothing sent from here) on a turn that may still be running elsewhere.
  for (let i = 0; i < 50; i++) fake.failNext("GET", `/v1/assistant/conversations/${conversation.id}/turns`, 503, "service.unavailable");
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await agentHeld("working");
});

test("a message just sent holds the panel even before the turns can be read", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  for (const action of fake.pendingActions) Object.assign(action, { status: "cancelled" });
  // The person's message is out and the turns cannot be read: the turn is owed, so the panel is held.
  rememberUnstored(conversation.id, "Make it more formal.", 99);
  for (let i = 0; i < 50; i++) fake.failNext("GET", `/v1/assistant/conversations/${conversation.id}/turns`, 503, "service.unavailable");
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await agentHeld("working");
  // And it stays held while they still cannot be read: not knowing is not "nothing owed".
  await new Promise((r) => setTimeout(r, 300));
  expect(canvas()).toHaveAttribute("data-busy", "working");
});
