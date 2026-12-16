// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Explain on the agent page** (oaf-ui#102; proposal v1 decision 20), over `FakeApi`: a view of the Chat
 * tab in the right panel, never a dialog; "Back to Chat" shows the conversation again with focus on
 * Explain, and Explain again shows the same explanation without asking again.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE } from "./agentPageTest";

beforeEach(() => window.localStorage.clear());
afterEach(() => window.history.pushState(null, "", "/"));

const FAST = { pollMs: 5, lockRenewMs: 40, lockPollMs: 25, ...AUTOSAVE };

test("Explain shows in Chat's place in the panel, and Back to Chat returns to the conversation", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  const panel = screen.getByRole("region", { name: "Agent panel" });
  const user = userEvent.setup();

  await user.click(within(panel).getByRole("button", { name: "Explain" }));
  const view = await within(panel).findByTestId("explain-view");
  await waitFor(() => expect(within(view).getByRole("heading", { level: 2, name: "Explain this agent" })).toHaveFocus());
  await waitFor(() => expect(view).toHaveTextContent("Triage bot is a published agent."));
  expect(screen.queryByRole("dialog")).toBeNull();
  // Still the Chat tab, with its conversation out of the way meanwhile (kept, not unmounted).
  expect(within(panel).getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByTestId("chat-published")).not.toBeVisible();
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(1);

  await user.click(within(view).getByRole("button", { name: "Back to Chat" }));
  expect(within(panel).queryByTestId("explain-view")).toBeNull();
  expect(screen.getByTestId("chat-published")).toBeVisible();
  await waitFor(() => expect(within(panel).getByRole("button", { name: "Explain" })).toHaveFocus());

  await user.click(within(panel).getByRole("button", { name: "Explain" }));
  await waitFor(() => expect(within(panel).getByTestId("explain-view")).toHaveTextContent("Triage bot is a published agent."));
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(1);
});

