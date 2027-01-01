// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `listAssistantBuilds` in the fake answers what the service answers (oaf-ui#8): of what a build made and did not
 * undo, the never-published draft touched last, an agent's or a workflow's. The fake used to look at agents only, so
 * a `build_workflow` conversation never showed up and every UI test of that path passed for the wrong reason.
 */
import { expect, test } from "vitest";
import { FakeApi } from "./fake";

type Build = { conversation: { id: string }; draft?: { kind: string; id: string; name: string; updated_at: string } | null; waiting: boolean };

function readyFake(): FakeApi {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  fake.enableWorkflowAssistant();
  return fake;
}

async function call(fake: FakeApi, method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> {
  const response = await fake.fetch(`${fake.baseUrl}${path}`, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${fake.mintToken()}`, "idempotency-key": crypto.randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return response.json();
}

/** Opens a conversation in `mode` and sends one sentence, as the builder does. */
async function build(fake: FakeApi, mode: "build_agent" | "build_workflow", sentence: string): Promise<string> {
  const conversation = (await call(fake, "POST", "/v1/assistant/conversations", { mode })) as { id: string };
  await call(fake, "POST", `/v1/assistant/conversations/${conversation.id}/messages`, { text: sentence });
  return conversation.id;
}

const builds = async (fake: FakeApi, mode?: string) => ((await call(fake, "GET", `/v1/assistant/builds${mode ? `?mode=${mode}` : ""}`)) as { items: Build[] }).items;

test("a workflow build in progress is reported with its unpublished workflow as the draft", async () => {
  const fake = readyFake();
  const conversationId = await build(fake, "build_workflow", "Sort new support mail");
  const workflow = fake.workflows.rows.find((w) => w.id === fake.workflowAssistant.workflowOf(conversationId))!;
  expect(workflow).toBeDefined();

  const items = await builds(fake, "build_workflow");
  expect(items).toHaveLength(1);
  expect(items[0].conversation.id).toBe(conversationId);
  expect(items[0].waiting).toBe(false);
  expect(items[0].draft).toEqual({ kind: "workflow", id: workflow.id, name: workflow.name, updated_at: workflow.updated_at });
});

test("a workflow build whose workflow has been published is no longer in progress", async () => {
  const fake = readyFake();
  const conversationId = await build(fake, "build_workflow", "Sort new support mail");
  const workflowId = fake.workflowAssistant.workflowOf(conversationId)!;
  expect((await builds(fake, "build_workflow")).map((b) => b.draft?.id)).toEqual([workflowId]);
  fake.workflows.publishAsSomebody(workflowId);
  expect(await builds(fake, "build_workflow")).toEqual([]);
});

test("the agent path stays as it was: an agent build reports its unpublished agent", async () => {
  const fake = readyFake();
  const conversationId = await build(fake, "build_agent", "Answer refund questions");
  const agent = fake.agents.find((a) => a.id === fake.agentAssistant.agentOf(conversationId))!;
  const items = await builds(fake, "build_agent");
  expect(items).toHaveLength(1);
  expect(items[0].draft).toEqual({ kind: "agent", id: agent.id, name: agent.name, updated_at: agent.updated_at });
  // Asked without a mode, both kinds of build are listed, newest conversation first.
  const workflowConversation = await build(fake, "build_workflow", "Sort new support mail");
  const all = await builds(fake);
  expect(all.map((b) => [b.conversation.id, b.draft?.kind])).toEqual([[workflowConversation, "workflow"], [conversationId, "agent"]]);
});

test("a create of the other kind is no draft of a build, and does not hide that it waits on the person", async () => {
  const fake = readyFake();
  // An agent made in an agent build, and the same create recorded against a workflow conversation that asked a question.
  const agentConversation = await build(fake, "build_agent", "Answer refund questions");
  const foreign = fake.agentAssistant.changes.find((c) => c.conversation_id === agentConversation && c.operation_id === "createAgent")!;
  const asking = fake.plantConversation({ mode: "build_workflow", turns: [["assistant", "Which inbox should it read?"]] });
  fake.agentAssistant.changes.push({ ...foreign, id: `${foreign.id}x`, conversation_id: asking.id });

  const items = await builds(fake, "build_workflow");
  expect(items.map((b) => [b.conversation.id, b.draft ?? null, b.waiting])).toEqual([[asking.id, null, true]]);
  // The agent build keeps its own draft.
  expect((await builds(fake, "build_agent")).map((b) => b.draft?.kind)).toEqual(["agent"]);
});
