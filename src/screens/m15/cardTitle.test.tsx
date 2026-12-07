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
import { cardTitleOf } from "./cardTitle";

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
