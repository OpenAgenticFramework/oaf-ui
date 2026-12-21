// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The chat never sits silent (proposal v1 section 4.2): the question shows and the starting card
 * appears the moment it is sent, while `startRun` is still out; then the turn follows the run over
 * the event stream to its answer.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FAKE_RUN_ANSWER, FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };

async function ask(question: string) {
  const box = (await screen.findByLabelText("Your message")) as HTMLTextAreaElement;
  await waitFor(() => expect(box.disabled).toBe(false));
  await userEvent.type(box, question);
  const send = screen.getByRole("button", { name: "Send" });
  await waitFor(() => expect(send.hasAttribute("disabled")).toBe(false));
  await userEvent.click(send);
}

const history = () => screen.getByRole("list", { name: "Conversation history" });

test("a_sent_question_shows_at_once_with_the_starting_card_and_then_its_answer_from_the_stream", async () => {
  const fake = new FakeApi();
  fake.liveRunStreams = "full";
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", "/v1/runs", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("What is the capital of Peru?");

  // Before the service has answered: the person's bubble, the starting card, a busy send button.
  await waitFor(() => expect(within(history()).getByText("What is the capital of Peru?")).toBeVisible());
  expect(within(history()).getByTestId("run-starting")).toHaveTextContent("Starting…");
  // Busy (feedback states, saving A): the gerund as its name, aria-busy and aria-disabled.
  const sending = screen.getByRole("button", { name: "Sending" });
  expect(sending).toHaveAttribute("aria-busy", "true");
  expect(sending).toHaveAttribute("aria-disabled", "true");

  release();
  await waitFor(() => expect(within(history()).queryByTestId("run-starting")).toBeNull());
  await waitFor(() => expect(within(history()).getByText(FAKE_RUN_ANSWER)).toBeVisible(), { timeout: 8000 });
  const [run] = [...fake.runs.keys()];
  expect(fake.requestsTo(`/v1/runs/${run}/events/stream`).length).toBeGreaterThanOrEqual(1);
}, 15_000);

test("a_start_the_service_refuses_takes_the_bubble_and_the_starting_card_away_and_says_why", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  fake.failNext("POST", "/v1/runs", 409, "thread.busy");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("Hello?");
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByTestId("run-starting")).toBeNull();
  // The words stay in the box, ready to send again.
  expect(screen.getByLabelText("Your message")).toHaveValue("Hello?");
});
