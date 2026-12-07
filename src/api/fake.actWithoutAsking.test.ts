// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The fake's assistants honour the workspace's *Act without asking* (M15 section 3, M09 *Amendments
 * (2026-11-27, OpenAgenticFramework#572)* item 2), as the real M9 does: while it is on, the build's
 * test-run and publish requests are stored approved by `setting` at creation, the run's
 * `run.pending_action.approved` names `act_without_asking`, and the build goes on to publish with
 * no card left open. A connection set-up is never answered by it. Turned off, cards come back.
 */
import { expect, test } from "vitest";
import { FakeApi } from "./fake";

async function call(fake: FakeApi, method: string, path: string, body?: unknown) {
  const response = await fake.fetch(`${fake.baseUrl}${path}`, {
    method,
    headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

function assistantFake(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "admin" };
  fake.makeAssistantReady();
  fake.onboardingProfile().completed = true;
  fake.enableAgentAssistant();
  fake.enableWorkflowAssistant();
  return fake;
}

async function build(fake: FakeApi, mode: "build_agent" | "build_workflow", text: string): Promise<{ id: string; run_id: string }> {
  const created = await call(fake, "POST", "/v1/assistant/conversations", { mode });
  expect(created.status).toBe(201);
  const conversation = created.body as { id: string; run_id: string };
  expect((await call(fake, "POST", `/v1/assistant/conversations/${conversation.id}/messages`, { text })).status).toBe(202);
  return conversation;
}

const openCards = (fake: FakeApi, runId: string) => fake.pendingActions.filter((a) => a.run_id === runId && a.status === "open");
const approvedBySetting = (fake: FakeApi, runId: string) =>
  fake.pendingActions.filter((a) => a.run_id === runId && a.status === "approved" && (a.answered_by_kind as string) === "setting").map((a) => a.confirms?.operation_id);

async function turnOn(fake: FakeApi, on: boolean) {
  const put = await call(fake, "PUT", "/v1/assistant/settings", { act_without_asking: on });
  expect(put.status).toBe(200);
  expect(put.body.act_without_asking).toBe(on);
}

test("with the setting on, a workflow build tests and publishes with no card", async () => {
  const fake = assistantFake();
  await turnOn(fake, true);
  const conversation = await build(fake, "build_workflow", "Reply to open tickets.");
  expect(fake.workflowAssistant.calls.filter((c) => c.runId === conversation.run_id).map((c) => c.operation)).toContain("publishWorkflow");
  expect(openCards(fake, conversation.run_id)).toEqual([]);
  expect(approvedBySetting(fake, conversation.run_id)).toEqual(["startWorkflowTestRun", "publishWorkflow"]);
});

test("with the setting on, an agent build tests and publishes with no card", async () => {
  const fake = assistantFake();
  await turnOn(fake, true);
  const conversation = await build(fake, "build_agent", "Answer questions about our refund policy.");
  expect(fake.agentAssistant.calls.filter((c) => c.runId === conversation.run_id).map((c) => c.operation)).toContain("publishAgent");
  expect(openCards(fake, conversation.run_id)).toEqual([]);
  expect(approvedBySetting(fake, conversation.run_id)).toEqual(["startAgentTestRun", "publishAgent"]);
});

test("the setting never answers a connection set-up", async () => {
  const fake = assistantFake();
  await turnOn(fake, true);
  const conversation = await build(fake, "build_agent", "Sort the support inbox by urgency.");
  const open = openCards(fake, conversation.run_id);
  expect(open.map((a) => a.kind)).toEqual(["form"]);
  expect(approvedBySetting(fake, conversation.run_id)).toEqual([]);
});

test("turned off, the next build asks again: the test request is an open card", async () => {
  const fake = assistantFake();
  await turnOn(fake, true);
  await turnOn(fake, false);
  const conversation = await build(fake, "build_workflow", "Reply to open tickets.");
  expect(openCards(fake, conversation.run_id).map((a) => a.confirms?.operation_id)).toEqual(["startWorkflowTestRun"]);
  expect(approvedBySetting(fake, conversation.run_id)).toEqual([]);
  expect(fake.workflowAssistant.calls.map((c) => c.operation)).not.toContain("publishWorkflow");
});

test("each answer is on the run's stream as act_without_asking", async () => {
  const fake = assistantFake();
  await turnOn(fake, true);
  const conversation = await build(fake, "build_workflow", "Reply to open tickets.");
  const events = (await call(fake, "GET", `/v1/runs/${conversation.run_id}/events`)).body.items as { type: string; payload: Record<string, unknown> }[];
  const approvals = events.filter((e) => e.type === "run.pending_action.approved").map((e) => e.payload.approval);
  expect(approvals).toEqual(["act_without_asking", "act_without_asking"]);
});
