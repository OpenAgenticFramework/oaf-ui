// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Cancel while a run starts** (oaf-ui#99, option B) where the starting card shows: Chat with memory, a
 * published version's message-by-message chat, and the Run dialog. A start held past the slow line offers
 * Cancel run; one press says Cancelling; once the id comes back the cancel goes, the run's card says it
 * stopped as soon as it started, and the message is still in the box to send again.
 *
 * The slow line comes at the real 5 s (`SLOW_START_MS`), so each case waits for it.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { RunAgent } from "./RunAgent";
import "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };
const SLOW_WAIT = { timeout: 9000 };

/** Holds the next `POST /v1/runs` until the returned function is called, then answers it as the service would. */
function holdStart(fake: FakeApi) {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", "/v1/runs", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  return () => release();
}

async function ask(question: string) {
  const box = (await screen.findByLabelText("Your message")) as HTMLTextAreaElement;
  await waitFor(() => expect(box.disabled).toBe(false));
  await userEvent.type(box, question);
  const send = screen.getByRole("button", { name: "Send" });
  await waitFor(() => expect(send.hasAttribute("disabled")).toBe(false));
  await userEvent.click(send);
}

const cancelsSent = (fake: FakeApi) => fake.requests.filter((r) => r.method === "POST" && /^\/v1\/runs\/[^/]+\/cancel$/.test(r.path));

test("in_chat_a_slow_start_can_be_cancelled_and_the_turn_says_it_stopped_with_the_words_back_in_the_box", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  const release = holdStart(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("Summarise this week");
  const card = await screen.findByTestId("run-starting");
  await userEvent.click(await within(card).findByRole("button", { name: "Cancel run" }, SLOW_WAIT));
  expect(within(card).getByTestId("run-working")).toHaveTextContent("Cancelling");
  // The message box stays held until the run has stopped, and says so under it.
  expect(screen.getByLabelText("Your message")).toHaveValue("Summarise this week");
  expect(screen.getByTestId("composer-note")).toHaveTextContent("Wait until this run has stopped.");

  release();
  await waitFor(() => expect(cancelsSent(fake)).toHaveLength(1));
  const end = await screen.findByTestId("chat-turn-end", {}, SLOW_WAIT);
  expect(end).toHaveTextContent("Cancelled");
  expect(within(end).getByTestId("run-cancel-note")).toHaveTextContent("It stopped as soon as it started. Nothing else will run.");
  expect(screen.getByLabelText("Your message")).toHaveValue("Summarise this week");
  const note = screen.getByTestId("composer-note");
  expect(note).toHaveTextContent("Your message is back in the box, ready to send again.");
  expect(screen.getByLabelText("Your message")).toHaveAttribute("aria-describedby", note.id);
  // Said only while the box holds those words.
  await userEvent.type(screen.getByLabelText("Your message"), "!");
  expect(screen.queryByTestId("composer-note")).toBeNull();
}, 20_000);

test("in_chat_an_unclear_start_frees_the_box_with_the_words_in_it_and_keeps_check_again", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  let fail: () => void = () => {};
  const failing = new Promise<void>((resolve) => (fail = resolve));
  fake.on("POST", "/v1/runs", async () => {
    await failing;
    return new Response("Bad gateway", { status: 502 });
  });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("Summarise this week");
  const card = await screen.findByTestId("run-starting");
  await userEvent.click(await within(card).findByRole("button", { name: "Cancel run" }, SLOW_WAIT));
  fail();
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));
  // Free again: Send is no longer held, and the words are in the box.
  await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).not.toHaveAttribute("aria-disabled", "true"));
  expect(screen.getByLabelText("Your message")).toHaveValue("Summarise this week");
  expect(screen.getByTestId("composer-note")).toHaveTextContent("Your message is back in the box, ready to send again.");
  expect(within(card).getByRole("button", { name: "Check again" })).toBeVisible();
  expect(within(card).getByRole("link", { name: "Open Runs" })).toBeVisible();
  // Check again sends the same request; the run it finds is cancelled and takes the card's place.
  await userEvent.click(within(card).getByRole("button", { name: "Check again" }));
  await waitFor(() => expect(cancelsSent(fake)).toHaveLength(1));
  const starts = fake.requestsTo("/v1/runs", "POST");
  expect(new Set(starts.map((r) => r.headers.get("Idempotency-Key"))).size).toBe(1);
  expect(await screen.findByTestId("chat-turn-end", {}, SLOW_WAIT)).toHaveTextContent("Cancelled");
}, 20_000);

test("in_a_message_by_message_chat_the_turn_says_it_stopped_and_the_words_stay_in_the_box", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  const release = holdStart(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  expect(await screen.findByTestId("chat-memory")).toBeVisible();
  await ask("hello");
  const turn = await screen.findByTestId("chat-turn");
  await userEvent.click(await within(turn).findByRole("button", { name: "Cancel run" }, SLOW_WAIT));
  release();
  await waitFor(() => expect(cancelsSent(fake)).toHaveLength(1));
  const live = await within(turn).findByTestId("live-run");
  await waitFor(() => expect(within(live).getByTestId("run-cancel-note")).toHaveTextContent("It stopped as soon as it started."), SLOW_WAIT);
  expect(screen.getByLabelText("Your message")).toHaveValue("hello");
}, 20_000);

test("in_the_run_dialog_cancel_run_is_in_the_card_the_footer_cancel_stays_held_and_the_run_shows_it_stopped", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Slow starter" });
  const release = holdStart(fake);
  await renderSignedIn(fake, () => <RunAgent agent={{ ...fake.agents.find((a) => a.id === agent.id)!, lock: null }} version={1} inputSchema={null} />);
  const user = userEvent.setup();
  const run = await screen.findByRole("button", { name: "Run" }, { timeout: 5000 });
  await waitFor(() => expect(run).toBeEnabled());
  await user.click(run);
  const dialog = await screen.findByRole("dialog", { name: "Run Slow starter" });
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  const card = within(dialog).getByTestId("run-starting");
  await user.click(await within(card).findByRole("button", { name: "Cancel run" }, SLOW_WAIT));
  // The footer's Cancel closes the form; it stays held while the run starts, so there is one way to cancel the run.
  expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
  // The busy button says what the card says.
  expect(within(dialog).getByRole("button", { name: "Cancelling" })).toHaveAttribute("aria-busy", "true");
  expect(within(dialog).queryByRole("button", { name: "Starting" })).toBeNull();
  expect(within(card).getByTestId("run-start-cancelling")).toHaveTextContent("It stops as soon as it starts.");

  release();
  // The id came back: the form's work is done, and the run shows where it is read, saying it stopped.
  const live = within(await screen.findByTestId("run-started")).getByTestId("live-run");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(cancelsSent(fake)).toHaveLength(1);
  await waitFor(() => expect(within(live).getByTestId("run-cancel-note")).toHaveTextContent("It stopped as soon as it started."), SLOW_WAIT);
}, 20_000);

test("in_the_run_dialog_an_unclear_start_frees_the_dialog_and_keeps_the_card", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Slow starter" });
  let fail: () => void = () => {};
  const failing = new Promise<void>((resolve) => (fail = resolve));
  fake.on("POST", "/v1/runs", async () => {
    await failing;
    return new Response("Bad gateway", { status: 502 });
  });
  await renderSignedIn(fake, () => <RunAgent agent={{ ...fake.agents.find((a) => a.id === agent.id)!, lock: null }} version={1} inputSchema={null} />);
  const user = userEvent.setup();
  const run = await screen.findByRole("button", { name: "Run" }, { timeout: 5000 });
  await waitFor(() => expect(run).toBeEnabled());
  await user.click(run);
  const dialog = await screen.findByRole("dialog", { name: "Run Slow starter" });
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  const card = within(dialog).getByTestId("run-starting");
  await user.click(await within(card).findByRole("button", { name: "Cancel run" }, SLOW_WAIT));
  fail();
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));
  // The dialog can be closed again; the card stays with Check again and the way to Runs.
  await waitFor(() => expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeEnabled());
  expect(within(card).getByRole("button", { name: "Check again" })).toBeVisible();
  expect(within(card).getByRole("link", { name: "Open Runs" })).toBeVisible();
}, 20_000);

/** A start that fails without the service's answer (502) until `refuse()`, after which the next start is refused (409). */
function failThenRefuse(fake: FakeApi) {
  let fail: () => void = () => {};
  const failing = new Promise<void>((resolve) => (fail = resolve));
  fake.on("POST", "/v1/runs", async () => {
    await failing;
    return new Response("Bad gateway", { status: 502 });
  });
  const refuse = () => fake.on("POST", "/v1/runs", () => Response.json({ error: { code: "thread.busy", message: "Busy" } }, { status: 409 }));
  return { fail: () => fail(), refuse };
}

test("in_chat_check_again_answered_with_a_refusal_shows_it_and_leaves_no_starting_card", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  const start = failThenRefuse(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("Summarise this week");
  const card = await screen.findByTestId("run-starting");
  await userEvent.click(await within(card).findByRole("button", { name: "Cancel run" }, SLOW_WAIT));
  start.fail();
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));
  start.refuse();
  await userEvent.click(within(card).getByRole("button", { name: "Check again" }));
  // The run did not start: the refusal shows, the card goes, and the words stay in the box.
  expect(await screen.findByRole("alert")).toBeVisible();
  await waitFor(() => expect(screen.queryByTestId("run-starting")).toBeNull());
  expect(screen.getByLabelText("Your message")).toHaveValue("Summarise this week");
}, 20_000);

test("in_the_run_dialog_check_again_answered_with_a_refusal_shows_it", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Slow starter" });
  const start = failThenRefuse(fake);
  await renderSignedIn(fake, () => <RunAgent agent={{ ...fake.agents.find((a) => a.id === agent.id)!, lock: null }} version={1} inputSchema={null} />);
  const user = userEvent.setup();
  const run = await screen.findByRole("button", { name: "Run" }, { timeout: 5000 });
  await waitFor(() => expect(run).toBeEnabled());
  await user.click(run);
  const dialog = await screen.findByRole("dialog", { name: "Run Slow starter" });
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  const card = within(dialog).getByTestId("run-starting");
  await user.click(await within(card).findByRole("button", { name: "Cancel run" }, SLOW_WAIT));
  start.fail();
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));
  start.refuse();
  await user.click(within(card).getByRole("button", { name: "Check again" }));
  expect(await within(dialog).findByRole("alert")).toBeVisible();
  await waitFor(() => expect(within(dialog).queryByTestId("run-starting")).toBeNull());
}, 20_000);
