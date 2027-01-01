// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Keys of the assistant's chat box** (oaf-ui#381): the same rule as the agent chat. With a fine pointer Enter
 * sends and Shift+Enter adds a line, with its hint; on a phone or tablet Return adds a line. The Enter that
 * confirms an IME composition sends nothing, nor does one while a message is on its way or while the box waits
 * for an answer to a request.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { coarsePointer } from "../../testing/pointerMedia";
import { renderSignedIn } from "../harness";
import AgentBuilder from "./AgentBuilder";
import { forgetUnstored } from "./assistant";

afterEach(() => {
  forgetUnstored();
  vi.restoreAllMocks();
});

async function post(fake: FakeApi, path: string, body: unknown) {
  const r = await fake.fetch(`${fake.baseUrl}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  return (await r.json()) as { id: string };
}

/** A built agent: with nothing left to approve the box is free; with `waiting` a request holds it ("answer first"). */
async function builder({ waiting = false, turnHeld = false } = {}) {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  if (!waiting) for (const action of fake.pendingActions) Object.assign(action, { status: "cancelled" });
  // The next turn is stored only when the test lets it go (it stays "on its way").
  if (turnHeld) fake.assistantTurnMs = 600_000;
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const box = (await screen.findByLabelText("Message the assistant")) as HTMLTextAreaElement;
  if (waiting) await screen.findByTestId("approval-card", {}, { timeout: 5_000 });
  if (!waiting) await waitFor(() => expect(screen.getByTestId("builder-publish")).not.toHaveAttribute("aria-disabled"), { timeout: 5_000 });
  return { fake, box, messages: () => fake.requestsTo(`/v1/assistant/conversations/${conversation.id}/messages`, "POST").length };
}

/** The messages of the conversation (its list), not the box under it. */
const shown = () => within(within(screen.getAllByRole("region", { name: "Conversation with the assistant" })[0]).getAllByRole("list")[0]);

const HINT = "Enter to send, Shift+Enter for a new line";

test("Enter sends the message; Shift+Enter adds a line first; the hint says so", async () => {
  const { box } = await builder();
  const user = userEvent.setup();
  expect(screen.getByText(HINT)).toBeInTheDocument();
  await user.type(box, "Make it{Shift>}{Enter}{/Shift}more formal.");
  expect(box.value).toBe("Make it\nmore formal.");
  expect(shown().queryByText(/more formal\./)).toBeNull();

  await user.keyboard("{Enter}");
  await waitFor(() => expect(shown().getByText(/more formal\./)).toBeInTheDocument());
  expect(box.value).toBe("");
  expect(box).toHaveAttribute("aria-keyshortcuts", expect.stringMatching(/^Enter /));
});

test("on a phone or tablet Return adds a line, the button sends, and no hint is shown", async () => {
  coarsePointer();
  const { box, messages } = await builder();
  const user = userEvent.setup();
  expect(screen.queryByText(HINT)).toBeNull();
  expect(box).toHaveAttribute("aria-keyshortcuts", "Meta+Enter Control+Enter");
  const before = messages();
  await user.type(box, "Make it{Enter}more formal.");
  expect(box.value).toBe("Make it\nmore formal.");
  expect(messages()).toBe(before);
  await user.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(shown().getByText(/more formal\./)).toBeInTheDocument());
});

test("the Enter that confirms an IME composition sends nothing", async () => {
  const { box } = await builder();
  await userEvent.setup().type(box, "ほん");
  expect(fireEvent.keyDown(box, { key: "Enter", isComposing: true })).toBe(true);
  expect(fireEvent.keyDown(box, { key: "Enter", keyCode: 229 })).toBe(true);
  expect(box.value).toBe("ほん");
  expect(shown().queryByText("ほん")).toBeNull();
});

test("Enter while a message is on its way sends nothing more", async () => {
  const { box, messages } = await builder({ turnHeld: true });
  const user = userEvent.setup();
  const before = messages();
  await user.type(box, "First change{Enter}");
  await waitFor(() => expect(messages()).toBe(before + 1));
  await user.type(box, "A second one{Enter}");
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(messages()).toBe(before + 1);
  expect(box.value).toBe("A second one");
});

test("Enter while the box waits for an answer to a request sends nothing", async () => {
  const { box, messages } = await builder({ waiting: true, turnHeld: true });
  const user = userEvent.setup();
  const before = messages();
  // A message with the request still waiting goes (the run stopped at it); the next one is held: answer first.
  await user.type(box, "First change{Enter}");
  await waitFor(() => expect(messages()).toBe(before + 1));
  await screen.findByText("Answer the waiting request first, or reject it to ask something else.", {}, { timeout: 3_000 });
  await user.type(box, "A second one{Enter}");
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(messages()).toBe(before + 1);
  expect(box.value).toBe("A second one");
});
