// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A request's title in the person's language (OpenAgenticFramework#654): the platform writes the
 * subject in English, so a Spanish reader read "Aprobaste: Run a test of this agent: …". The known
 * requests are worded from the call they confirm and the target's name.
 */
import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import { AssistantChat } from "./AssistantChat";
import { ASSISTANT_TOOL_IDS } from "./assistantTools";
import { cardTitleOf, toolAskOf, toolStep } from "./cardTitle";

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

const confirms = (operation_id: string, target_kind = "agent", target_id = "agt_1") => ({ operation_id, target_kind, target_id, revision: 1 });

test("the known requests take their words from the call they confirm, and any other keeps its subject", () => {
  const card = (operation: string, kind?: string) => ({ subject: "Run a test of this agent: Digest", description: "", confirms: confirms(operation, kind) });
  expect(cardTitleOf(card("startAgentTestRun"))).toEqual({ kind: "test", target: "agt_1" });
  expect(cardTitleOf(card("startWorkflowTestRun", "workflow"))).toEqual({ kind: "test", target: "agt_1" });
  expect(cardTitleOf(card("publishAgent"))).toEqual({ kind: "publish", target: "agt_1" });
  expect(cardTitleOf(card("publishWorkflow", "workflow"))).toEqual({ kind: "publish", target: "agt_1" });
  expect(cardTitleOf(card("updateWorkflowDraft", "workflow"))).toEqual({ kind: "change", target: "agt_1" });
  // A connection request, and a request with nothing confirmed, keep the platform's words.
  expect(cardTitleOf(card("createConnection", "connection_kind"))).toBeNull();
  expect(cardTitleOf({ subject: "Something else", description: "", confirms: null })).toBeNull();
});

test("a person's approval of a test run reads in Spanish, with the agent's name", async () => {
  await act(async () => {
    await i18n.changeLanguage("es");
  });
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const agent = fake.draftAgent("Resumen diario");
  const conversation = fake.plantConversation();
  const id = fake.approvedBySetting(conversation.id, "act_without_asking", "Run a test of this agent: Resumen diario");
  // Answered by the person, and about this agent's test run.
  Object.assign(fake.pendingActions.find((a) => a.id === id)!, { answered_by_kind: "user", confirms: confirms("startAgentTestRun", "agent", agent.id) });
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} />);
  const shown = await screen.findByTestId("assistant-approval");
  await waitFor(() => expect(shown).toHaveTextContent("Aprobaste: Probar Resumen diario"));
  expect(shown).not.toHaveTextContent(/Run a test/);
});

const platformAsk = (tool: string, toolId: string | null = tool) => ({
  kind: "tool_approval" as const,
  subject: `Approve ${tool}`,
  description: `The run wants to call ${tool}, which writes or acts. Approve to let the call happen; reject to refuse it.`,
  confirms: null,
  tool_id: toolId,
});

test("a tool approval the platform words by its tool id is named by the tool, and any other keeps its subject", () => {
  expect(toolAskOf(platformAsk("agents.create"))).toBe("agents.create");
  // The id is read from the subject when the action does not carry it.
  expect(toolAskOf(platformAsk("workflows.add_node", null))).toBe("workflows.add_node");
  // A subject in words, another kind of request, or a subject naming another tool keep their words.
  expect(toolAskOf({ ...platformAsk("agents.create"), subject: "Create the agent Invoice reader" })).toBeNull();
  expect(toolAskOf({ ...platformAsk("agents.create"), kind: "assistant_change" })).toBeNull();
  expect(toolAskOf({ ...platformAsk("agents.create"), tool_id: "agents.update_draft" })).toBeNull();
});

test("a tool's step reads in words in both languages, and a tool with no words reads as its name cleaned up, never as its id", async () => {
  expect(toolStep("agents.create", i18n.t.bind(i18n))).toBe("Create the agent");
  expect(toolStep("workflows.connect_nodes", i18n.t.bind(i18n))).toBe("Connect two steps");
  expect(toolStep("email.send", i18n.t.bind(i18n))).toBe("Use “email send”");
  expect(toolStep("crm.contacts.update_owner", i18n.t.bind(i18n))).toBe("Use “crm contacts update owner”");
  await act(async () => {
    await i18n.changeLanguage("es");
  });
  expect(toolStep("agents.create", i18n.t.bind(i18n))).toBe("Crear el agente");
  expect(toolStep("email.send", i18n.t.bind(i18n))).toBe("Usar “email send”");
});

test("every assistant tool that can ask for approval has its step in words in both languages", async () => {
  for (const lang of ["en", "es"]) {
    await act(async () => {
      await i18n.changeLanguage(lang);
    });
    for (const tool of ASSISTANT_TOOL_IDS) expect(toolStep(tool, i18n.t.bind(i18n)), `${lang} ${tool}`).not.toMatch(/[._]|“/);
  }
});

test("the chat's line for a person's approval of a tool call names the step, not the tool id", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const conversation = fake.plantConversation();
  const id = fake.approvedBySetting(conversation.id, "act_without_asking", "Approve agents.create");
  Object.assign(fake.pendingActions.find((a) => a.id === id)!, {
    answered_by_kind: "user",
    ...platformAsk("agents.create"),
  });
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} />);
  const shown = await screen.findByTestId("assistant-approval");
  await waitFor(() => expect(shown).toHaveTextContent("You approved: Create the agent"));
  expect(shown).not.toHaveTextContent("agents.create");
});
