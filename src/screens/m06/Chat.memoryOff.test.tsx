// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A refused message must say why** (OpenAgenticFramework#417).
 *
 * Three live passes of the agents gate failed with an empty conversation and no explanation. The
 * api access log said `POST /v1/runs 409` and the code was `agent.memory_off`: chat reads the
 * setting from the agent's *published* version, and that version had conversation memory off. The
 * screen already renders `ApiErrorMessage` above the composer and the translation already existed,
 * so what was missing was the **hint** -- the message stated a fact and not what to do about it --
 * and any test at all that the refusal reaches the person.
 *
 * These drive the real profile rather than mounting `Chat` directly, for the reason the other tests
 * in this folder give: a screen nobody renders passes a unit test.
 *
 * Since slice C3b a published version with memory off is not sent a thread at all (each message is its
 * own run, `RunChat`), so the refusal is reached only when the service disagrees with the version the
 * screen read (a version published in between): it is planted here with `failNext`.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };

async function ask(question: string) {
  // Chat is the default tab for a published agent (`defaultValue={published ? "chat" : …}`), so no
  // tab is clicked -- clicking one is what broke this stage in the live gate twice.
  const box = (await screen.findByLabelText("Your message")) as HTMLTextAreaElement;
  // **Wait for `decided`.** Until the threads list answers, the textarea is `disabled` and the Send
  // button is too, so typing is silently dropped and the click does nothing: the first version of
  // this test recorded zero requests and read as "the screen shows no refusal", which is the exact
  // false negative it exists to rule out. Measured: with the wait, one POST /v1/runs and one alert.
  await waitFor(() => expect(box.disabled).toBe(false));
  await userEvent.type(box, question);
  const send = screen.getByRole("button", { name: "Send" });
  await waitFor(() => expect(send.hasAttribute("disabled")).toBe(false));
  await userEvent.click(send);
}

test("the_chat_says_why_a_message_was_refused_and_what_to_do", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: true });
  fake.failNext("POST", "/v1/runs", 409, "agent.memory_off");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("hello");

  // The request reached the API and was refused -- without this the assertions below could pass on
  // an alert raised by something else entirely.
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST").length).toBe(1));
  const alert = await screen.findByRole("alert");
  // The fact: without this the person sees an empty conversation and nothing else.
  expect(alert.textContent).toContain("Conversation memory is off");
  // **And the remedy**, which is the part that was missing: the setting is on the published
  // version, so turning it on in a draft is not enough and the message has to say so.
  expect(alert.textContent).toMatch(/Configuration/);
  expect(alert.textContent).toMatch(/publish/i);
});

test("an_agent_whose_memory_is_on_shows_no_refusal", async () => {
  // The control. Without it the test above passes on any alert from any cause -- including one
  // raised for a reason that has nothing to do with memory.
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: true });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("hello");

  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(screen.queryByText(/Conversation memory is off/)).toBeNull();
});

test("a_published_version_with_memory_off_is_answered_message_by_message_and_says_it_does_not_remember", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  expect(await screen.findByTestId("chat-memory")).toHaveTextContent("Doesn't remember earlier messages");
  await ask("hello");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST").length).toBe(1));
  expect(fake.requestsTo("/v1/runs", "POST")[0].body).not.toHaveProperty("thread_key");
  expect(await screen.findByTestId("chat-turn")).toHaveTextContent("hello");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a_published_version_with_memory_off_shows_the_steps_under_the_running_turn", async () => {
  // F-006: the step list was drawn for a draft run only; a published run's turn shows it too.
  const fake = new FakeApi();
  fake.runOutcome = "tools";
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  expect(await screen.findByTestId("chat-memory")).toBeVisible();
  await ask("hello");
  const turn = await screen.findByTestId("chat-turn");
  await waitFor(() => expect(turn.querySelector('[data-testid="draft-steps"]')).not.toBeNull(), { timeout: 8000 });
});

test("a_run_a_limit_stopped_offers_try_again_which_sends_the_same_message_once_more", async () => {
  // Approved 7c (F-055): timed out is a warning with Try again; in the chat it sends the turn's message again.
  const fake = new FakeApi();
  fake.runOutcome = "timed_out";
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  expect(await screen.findByTestId("chat-memory")).toBeVisible();
  await ask("hello");
  const again = await screen.findByTestId("run-timed-out-again", {}, { timeout: 8000 });
  expect(again).toHaveTextContent("Try again");
  fake.runOutcome = "succeeded";
  await userEvent.click(again);
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST").length).toBe(2));
  const sent = fake.requestsTo("/v1/runs", "POST").map((r) => (r.body as { input: Record<string, unknown> }).input);
  expect(sent[1]).toEqual(sent[0]);
  const turns = await screen.findAllByTestId("chat-turn");
  expect(turns).toHaveLength(2);
  expect(turns[1]).toHaveTextContent("hello");
});
