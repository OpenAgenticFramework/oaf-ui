// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import type { Change } from "./BuilderLog";
import AgentBuilder, { agentOf, cardLacksModel } from "./AgentBuilder";
import { ApprovalCard } from "./ApprovalCard";
import { connectionKindOf } from "../m09/connectionForm";
import type { PendingAction } from "../m09/PendingActions";
import { useT } from "../../i18n";

const change = (over: Partial<Change>): Change =>
  ({
    id: "chg_1",
    conversation_id: "asc_1",
    created_at: "2026-11-19T00:00:00Z",
    operation_id: "updateAgentDraft",
    request_id: "req_1",
    reversing_call: null,
    revision_after: 2,
    state: "applied",
    target_id: "agt_1",
    target_kind: "agent",
    undoable: true,
    ...over,
  }) as Change;

test("a build's agent is the one its oldest createAgent names, and a change_agent's is its target", () => {
  // Newest first, as `listAssistantChanges` answers.
  const changes = [change({ id: "c3", target_id: "agt_9" }), change({ id: "c2", operation_id: "createAgent", target_id: "agt_2" }), change({ id: "c1", operation_id: "createAgent", target_id: "agt_1" })];
  expect(agentOf({ mode: "build_agent", target_id: null }, changes)).toBe("agt_1");
  expect(agentOf({ mode: "change_agent", target_id: "agt_7" }, changes)).toBe("agt_7");
  // An undone create is not the build's agent any more.
  expect(agentOf({ mode: "build_agent", target_id: null }, [change({ operation_id: "createAgent", state: "undone" })])).toBeNull();
});

test("only a form a run made naming a connection kind is a connection request", () => {
  // The shape oaf-box creates (`connections.request_setup`), as a tester's install stored it (#667).
  const asked = { kind: "form", created_by_run: "run_1", confirms: null, form_schema: { type: "object", properties: {}, additionalProperties: false, "x-oaf-connection-kind": "gmail" } };
  const of = (over: object) => connectionKindOf({ ...asked, ...over } as unknown as PendingAction);
  expect(of({})).toBe("gmail");
  expect(of({ kind: "assistant_change" })).toBeNull();
  expect(of({ created_by_run: null })).toBeNull();
  expect(of({ form_schema: { type: "object" } })).toBeNull();
  expect(of({ form_schema: null })).toBeNull();
  expect(of({ form_schema: { "x-oaf-connection-kind": 1 } })).toBeNull();
});

test("a request the run makes shows without a reload, though no tool call completed beside it", async () => {
  // oaf-ui#112: a tool approval (the first `agents.create`, then publish) waits *before* its call,
  // so nothing new reaches the log; the open requests were read again only when the log moved.
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const opened = await fake.fetch(
    new Request(`${fake.baseUrl}/v1/assistant/conversations`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${fake.mintToken()}` },
      body: JSON.stringify({ mode: "build_agent" }),
    }),
  );
  const conversation = (await opened.json()) as { id: string; run_id: string };
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} pendingPollMs={20} />);
  expect(await screen.findByText("Its diagram appears as soon as the assistant creates the agent, and grows while it works.")).toBeVisible();
  expect(screen.queryByTestId("approval-card")).toBeNull();

  fake.plantPendingAction({ run_id: conversation.run_id, created_by_run: conversation.run_id, subject: "Create the agent Invoice reader", tool_id: "agents.create" });
  const card = await screen.findByTestId("approval-card", {}, { timeout: 2_000 });
  expect(within(card).getByText("Create the agent Invoice reader")).toBeVisible();
});

test("an Approve pressed while the open requests are read again is one press, and one answer (oaf-ui#121)", async () => {
  // The open requests are read again every few seconds while the run goes on, and the card is drawn
  // again from each read. A press that starts before such a read and ends after it is still one
  // press: it opens the answer dialog, which a read does not close, and the dialog's own Approve sends
  // exactly one answer.
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const opened = await fake.fetch(
    new Request(`${fake.baseUrl}/v1/assistant/conversations`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${fake.mintToken()}` },
      body: JSON.stringify({ mode: "build_agent" }),
    }),
  );
  const conversation = (await opened.json()) as { id: string; run_id: string };
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} pendingPollMs={20} />);
  const actionId = fake.plantPendingAction({ run_id: conversation.run_id, created_by_run: conversation.run_id, subject: "Create the agent Invoice reader", tool_id: "agents.create" });
  const card = await screen.findByTestId("approval-card", {}, { timeout: 2_000 });
  const reads = () => fake.requestsTo("/v1/pending-actions", "GET").length;
  const answers = () => fake.requestsTo(`/v1/pending-actions/${actionId}/approve`, "POST").length;
  const readAgain = async () => {
    const before = reads();
    await waitFor(() => expect(reads()).toBeGreaterThanOrEqual(before + 2), { timeout: 2_000 });
  };

  // Down on the card's Approve, a read that changes what the card shows (so it is drawn again from
  // it, not skipped as identical data), then up.
  const approve = within(card).getByRole("button", { name: "Approve" });
  await user.pointer({ keys: "[MouseLeft>]", target: approve });
  fake.pendingActions.find((a) => a.id === actionId)!.description = "Read again while the button was held";
  await readAgain();
  expect(await within(card).findByText("Read again while the button was held")).toBeVisible();
  await user.pointer({ keys: "[/MouseLeft]", target: approve });
  const dialog = await screen.findByRole("dialog", { name: "Approve this?" });
  expect(answers()).toBe(0);
  // The dialog outlives the reads that follow.
  await readAgain();
  expect(screen.getByRole("dialog", { name: "Approve this?" })).toBe(dialog);

  // The same on the dialog's Approve: one press, one answer, and the card goes.
  const confirm = within(dialog).getByRole("button", { name: "Approve" });
  await user.pointer({ keys: "[MouseLeft>]", target: confirm });
  await readAgain();
  await user.pointer({ keys: "[/MouseLeft]", target: confirm });
  await waitFor(() => expect(screen.queryByTestId("approval-card")).toBeNull(), { timeout: 2_000 });
  expect(answers()).toBe(1);
});

test("the person's first message reads as what they wrote, without the run's input glued in front", async () => {
  // oaf-ui#116: the agent builder's first turn is stored the same way as the workflow builder's.
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const opened = await fake.fetch(
    new Request(`${fake.baseUrl}/v1/assistant/conversations`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${fake.mintToken()}` },
      body: JSON.stringify({ mode: "build_agent" }),
    }),
  );
  const conversation = (await opened.json()) as { id: string; run_id: string };
  const said = "Read invoices and file them.";
  fake.turnsOf(conversation.id).push({
    id: "atn_first",
    conversation_id: conversation.id,
    seq: 1,
    created_at: "2026-11-27T00:00:00Z",
    message: { role: "user", parts: [{ type: "text", text: `{"mode": "build_agent", "target_id": null}{"kind": "message", "text": ${JSON.stringify(said)}}` }] },
  } as ReturnType<FakeApi["turnsOf"]>[number]);
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  expect(await screen.findByText(said)).toBeVisible();
  expect(screen.queryByText(/build_agent/)).toBeNull();
});

test("a publish or test-run card for an agent with no model says so (OpenAgenticFramework#573)", () => {
  const action = (confirms: PendingAction["confirms"]) => ({ kind: "assistant_change", confirms }) as PendingAction;
  const publish = action({ operation_id: "publishAgent", target_kind: "agent", target_id: "agt_1", revision: 3 });
  const test_run = action({ operation_id: "startAgentTestRun", target_kind: "agent", target_id: "agt_1", revision: 3 });
  expect(cardLacksModel({ id: "agt_1", model: null }, publish)).toBe(true);
  expect(cardLacksModel({ id: "agt_1", model: null }, test_run)).toBe(true);
  // Controls: a model is chosen, another agent's card, a request that is not a publish or a run.
  expect(cardLacksModel({ id: "agt_1", model: { provider_id: "prv_1", model_name: "m" } }, publish)).toBe(false);
  expect(cardLacksModel({ id: "agt_2", model: null }, publish)).toBe(false);
  expect(cardLacksModel({ id: "agt_1", model: null }, action({ operation_id: "createConnection", target_kind: "connection_kind", target_id: "gmail", revision: 1 }))).toBe(false);
  expect(cardLacksModel(null, publish)).toBe(false);
});

test("the publish card renders the no-model warning, and a card for an agent with a model does not (OpenAgenticFramework#573)", async () => {
  const fake = new FakeApi();
  const publish = { id: "pa_1", kind: "assistant_change", status: "open", subject: "Publish this agent: Digest", description: null, change_diff: null, confirms: { operation_id: "publishAgent", target_kind: "agent", target_id: "agt_1", revision: 3 } } as unknown as PendingAction;
  const Card = ({ model }: { model: { provider_id: string; model_name: string } | null }) => {
    const t = useT();
    return <ApprovalCard action={publish} warning={cardLacksModel({ id: "agt_1", model }, publish) ? t("agents.profile.no_model_warning") : undefined} onAnswered={() => undefined} />;
  };
  const view = await renderSignedIn(fake, () => <Card model={null} />);
  const card = await screen.findByTestId("approval-card");
  expect(within(card).getByTestId("approval-warning")).toHaveTextContent("This agent has no model, so it cannot answer.");
  view.unmount();
  await renderSignedIn(fake, () => <Card model={{ provider_id: "prv_1", model_name: "model-1" }} />);
  expect(within(await screen.findByTestId("approval-card")).queryByTestId("approval-warning")).toBeNull();
});
