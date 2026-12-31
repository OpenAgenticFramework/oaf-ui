// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Keys of the assistant's chat box** (oaf-ui#381): the same rule as the agent chat. Enter sends,
 * Shift+Enter adds a line, and the Enter that confirms an IME composition sends nothing.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentBuilder from "./AgentBuilder";
import { forgetUnstored } from "./assistant";

afterEach(() => forgetUnstored());

async function post(fake: FakeApi, path: string, body: unknown) {
  const r = await fake.fetch(`${fake.baseUrl}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  return (await r.json()) as { id: string };
}

/** A built agent with nothing left to approve, so the box is free. */
async function freeBox() {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  for (const action of fake.pendingActions) Object.assign(action, { status: "cancelled" });
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  await waitFor(() => expect(screen.getByTestId("builder-publish")).not.toHaveAttribute("aria-disabled"), { timeout: 5_000 });
  return screen.getByLabelText("Message the assistant") as HTMLTextAreaElement;
}

/** The messages of the conversation (its list), not the box under it. */
const shown = () => within(within(screen.getAllByRole("region", { name: "Conversation with the assistant" })[0]).getAllByRole("list")[0]);

test("Enter sends the message; Shift+Enter adds a line first", async () => {
  const box = await freeBox();
  const user = userEvent.setup();
  await user.type(box, "Make it{Shift>}{Enter}{/Shift}more formal.");
  expect(box.value).toBe("Make it\nmore formal.");
  expect(shown().queryByText(/more formal\./)).toBeNull();

  await user.keyboard("{Enter}");
  await waitFor(() => expect(shown().getByText(/more formal\./)).toBeInTheDocument());
  expect(box.value).toBe("");
  expect(box).toHaveAttribute("aria-keyshortcuts", expect.stringMatching(/^Enter /));
});

test("the Enter that confirms an IME composition sends nothing", async () => {
  const box = await freeBox();
  await userEvent.setup().type(box, "ほん");
  expect(fireEvent.keyDown(box, { key: "Enter", isComposing: true })).toBe(true);
  expect(fireEvent.keyDown(box, { key: "Enter", keyCode: 229 })).toBe(true);
  expect(box.value).toBe("ほん");
  expect(shown().queryByText("ほん")).toBeNull();
});
