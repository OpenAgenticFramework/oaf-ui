// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The chat's approval line reads by who answered (OpenAgenticFramework#611). With *Act without
 * asking* on, three actions approved by the setting each read "You approved: …" although the person
 * approved nothing. Only a person's answer is "You approved"; an action M9 approved at creation
 * (`answered_by_kind = "setting"`) is "Approved automatically", with the rule from the run's
 * `run.pending_action.approved` event when the builder has it.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentBuilder from "./AgentBuilder";
import { AssistantChat } from "./AssistantChat";
import { approvalRulesOf } from "./assistant";

const SUBJECT = "Publish this agent: Digest";

function planted(approval: string) {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const conversation = fake.plantConversation();
  const id = fake.approvedBySetting(conversation.id, approval, SUBJECT);
  return { fake, conversation, id };
}

test("the rules are read from the run's approved events, and nothing else", () => {
  const rules = approvalRulesOf([
    { type: "run.pending_action.approved", payload: { pending_action_id: "pact_1", approval: "act_without_asking" } },
    { type: "run.pending_action.approved", payload: { pending_action_id: "pact_2", approval: "first_build" } },
    { type: "run.pending_action.approved", payload: { pending_action_id: "pact_3", by: { kind: "user", id: "usr_1" } } },
    { type: "run.pending_action.created", payload: { pending_action_id: "pact_4", approval: "first_build" } },
    { type: "run.pending_action.approved" },
  ]);
  expect([...rules]).toEqual([
    ["pact_1", "act_without_asking"],
    ["pact_2", "first_build"],
  ]);
});

test.each([
  ["act_without_asking", `Approved automatically (acting without asking): ${SUBJECT}`],
  ["first_build", `Approved automatically (first build): ${SUBJECT}`],
  ["build_without_asking", `Approved automatically (building without asking): ${SUBJECT}`],
  ["change_without_asking", `Approved automatically (changing without asking): ${SUBJECT}`],
])("an action the %s rule approved reads as approved automatically, never as the person's", async (approval, line) => {
  const { fake, conversation, id } = planted(approval);
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} onShowSteps={() => undefined} approvalRules={new Map([[id, approval]])} />);
  const shown = await screen.findByTestId("assistant-approval");
  await waitFor(() => expect(shown).toHaveTextContent(line));
  expect(shown).not.toHaveTextContent(/You approved/);
});

test("outside a builder, with no events, a setting's approval still reads as automatic", async () => {
  const { fake, conversation } = planted("act_without_asking");
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} />);
  const shown = await screen.findByTestId("assistant-approval");
  await waitFor(() => expect(shown).toHaveTextContent(`Approved automatically: ${SUBJECT}`));
  expect(shown).not.toHaveTextContent(/You approved/);
});

test("a person's approval still reads 'You approved'", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const id = fake.plantPendingAction({ kind: "assistant_change", subject: SUBJECT, status: "approved", answered_by_kind: "session", answered_by: { kind: "user", id: fake.me.user_id } });
  const conversation = fake.plantConversation({ turns: [["user", JSON.stringify({ approved_action_id: id })]] });
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} onShowSteps={() => undefined} approvalRules={new Map()} />);
  const shown = await screen.findByTestId("assistant-approval");
  await waitFor(() => expect(shown).toHaveTextContent(`You approved: ${SUBJECT}`));
});

test("in the builder, the line names the rule from the run's own events", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const response = await fake.fetch(`${fake.baseUrl}/v1/assistant/conversations`, {
    method: "POST",
    headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify({ mode: "build_agent" }),
  });
  const conversation = (await response.json()) as { id: string };
  fake.approvedBySetting(conversation.id, "act_without_asking", SUBJECT);
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} pendingPollMs={20} />);
  const chat = (await screen.findAllByRole("region", { name: "Conversation with the assistant" }))[0];
  const shown = await within(chat).findByTestId("assistant-approval", {}, { timeout: 5_000 });
  await waitFor(() => expect(shown).toHaveTextContent(`Approved automatically (acting without asking): ${SUBJECT}`), { timeout: 5_000 });
});
