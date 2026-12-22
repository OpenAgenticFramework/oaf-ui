// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The memory chat's feedback states (d-activity in-context agent chat): the run card with the activity
 * ring and the gerund while the agent works, the outcome looks when a turn ends without an answer
 * (timed out is a warning with Try again), the warnings of a turn not confirmed, and the blocked lines.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };

async function ask(question: string) {
  const box = (await screen.findByLabelText("Your message")) as HTMLTextAreaElement;
  await waitFor(() => expect(box.disabled).toBe(false));
  await userEvent.type(box, question);
  const send = screen.getByRole("button", { name: "Send" });
  await waitFor(() => expect(send.getAttribute("aria-disabled")).not.toBe("true"));
  await userEvent.click(send);
}

test("the_turn_in_flight_is_a_run_card_with_the_activity_ring_the_spinner_and_the_gerund", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} pollMs={60_000} />);
  await ask("Slow one");

  const card = await screen.findByTestId("chat-run-card");
  expect(card).toHaveClass("fb-sweep-ring");
  // Never busy: a busy card lets a screen reader hold back what the chat's status line says.
  expect(card).not.toHaveAttribute("aria-busy");
  const state = card.querySelector("[data-run-card-state]");
  expect(state).not.toBeNull();
  // Words in the activity tone, never the accent. With a poll this slow the run is still queued: the
  // hourglass turns over slowly and the word has no dots (a wait on the system, not a gerund).
  expect(state).toHaveClass("text-activity");
  await waitFor(() => expect(state).toHaveTextContent(/^Queued$/));
  await waitFor(() => expect(screen.getByTestId("chat-live-line")).toHaveTextContent("Status: Queued"));
  expect(state!.querySelector("[data-hourglass]")).toHaveClass("fb-spin-slow");
  expect(state!.querySelector("[data-thinking-dots]")).toBeNull();
});

test("a_run_card_waiting_on_a_person_is_not_busy", async () => {
  // Busy while the system works; once the run waits on a person nothing is under way, and a busy region
  // would let a screen reader hold the Needs you badge and the answer controls.
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  fake.runOutcome = "waits";
  // The turn stops at a tool approval a person must answer (as `plantWaitingRun` plants one).
  fake.on("POST", "/v1/runs", async (req) => {
    const answer = await fake.answerUnheld(req);
    const state = [...fake.runs.values()].at(-1)!;
    const actionId = fake.plantPendingAction({ run_id: state.run.id, created_by_run: state.run.id });
    for (const step of state.script)
      for (const event of step.events) if (event.type === "run.pending_action.created") event.payload = { ...event.payload, pending_action_id: actionId };
    return answer;
  });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("Needs a yes");
  const card = await screen.findByTestId("chat-run-card");
  await waitFor(() => expect(card).toHaveAttribute("data-run-status", "waiting"), { timeout: 8000 });
  await waitFor(() => expect(within(card).getAllByText("Needs you").length).toBeGreaterThan(0));
  expect(card).toHaveClass("rounded-lg");
  expect(card).not.toHaveAttribute("aria-busy");
}, 20_000);

/**
 * Each text a live region came to hold, in order, one entry per change of the page under it: what a screen
 * reader would hear from it. Emptying it says nothing.
 */
function listen(region: Element): string[] {
  const heard: string[] = [];
  const note = () => {
    const text = region.textContent ?? "";
    if (text !== "") heard.push(text);
  };
  new MutationObserver(note).observe(region, { childList: true, subtree: true, characterData: true });
  note();
  return heard;
}

test("a_turn_says_each_change_once_in_the_chats_one_status_line_and_its_card_is_never_busy", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  fake.runOutcome = "tools";
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const line = await screen.findByTestId("chat-live-line");
  expect(line).toHaveAttribute("role", "status");
  const heard = listen(line);
  // Every card the turn draws, checked as it comes: never busy, and no live region of its own.
  const problems: string[] = [];
  const check = () => {
    const card = document.querySelector('[data-testid="chat-run-card"]');
    if (!card) return;
    if (card.hasAttribute("aria-busy")) problems.push(`busy at ${card.getAttribute("data-run-status")}`);
    const own = [...card.querySelectorAll('[role="status"], [aria-live]')].filter((el) => el.closest('[data-testid="run-needs-you"]') === null);
    if (own.length > 0) problems.push(`its own live region at ${card.getAttribute("data-run-status")}`);
  };
  const watch = new MutationObserver(check);
  watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-busy", "role"] });
  await ask("Open a pull request");
  await screen.findByTestId("chat-run-card");
  await waitFor(() => expect(screen.queryByTestId("chat-run-card")).toBeNull(), { timeout: 15_000 });
  watch.disconnect();
  expect(problems).toEqual([]);
  // The run's states and its steps as they came, each once, ending with the answer.
  expect(heard).toContain("Status: Working");
  expect(heard.some((said) => said.startsWith("Now: "))).toBe(true);
  expect(heard.at(-1)).toBe("Answer ready");
  expect(new Set(heard).size).toBe(heard.length);
  // Still said after the card has gone: the line is the chat's, not the card's.
  expect(line).toHaveTextContent("Answer ready");
}, 30_000);

test("a_stream_never_served_is_no_pause_on_the_run_card", async () => {
  // The fake serves no event stream: the card falls back to the poll at once, which pauses nothing.
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} pollMs={60_000} />);
  await ask("Slow one");
  const card = await screen.findByTestId("chat-run-card");
  await waitFor(() => expect(card.querySelector("[data-run-card-state]")).toHaveTextContent(/^Queued$/));
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(screen.queryByText(/Live updates paused/)).toBeNull();
});

test("reconnecting_on_the_run_card_is_the_run_page_line_with_its_still_twin_and_dots", async () => {
  // Every read of the run reaches nobody: the card says Reconnecting the way the run page does (m09
  // `LiveReadState`), in the offline look, with a still WifiOff for reduced motion and the moving dots.
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  const down = () => {
    throw new TypeError("Failed to fetch");
  };
  fake.on("GET", "/v1/runs/run_1", down, Infinity);
  fake.on("GET", "/v1/runs/run_1/events", down, Infinity);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("Hello?");

  const card = await screen.findByTestId("chat-run-card");
  const line = await within(card).findByTestId("run-reconnecting");
  // Words to read: the chat's one status line says it.
  expect(line).not.toHaveAttribute("role");
  await waitFor(() => expect(screen.getByTestId("chat-live-line")).toHaveTextContent("Reconnecting"));
  expect(card.querySelectorAll('[role="status"], [aria-live]')).toHaveLength(0);
  expect(line).toHaveAttribute("data-tone", "offline");
  expect(line).toHaveTextContent("Reconnecting");
  expect(line.querySelector("[data-reconnecting]")).toHaveClass("fb-spin-slow", "motion-reduce:hidden");
  expect(line.querySelector("[data-static-twin]")).toHaveClass("motion-reduce:inline");
  expect(line.querySelector("[data-thinking-dots]")).not.toBeNull();
});

test("a_turn_that_timed_out_is_a_warning_and_try_again_sends_the_same_message", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  fake.runOutcome = "failed";
  // The first run ends on its time limit instead of failing.
  fake.on("POST", "/v1/runs", async (req) => {
    const answer = await fake.answerUnheld(req);
    const state = [...fake.runs.values()].at(-1)!;
    state.script = [...state.script.slice(0, -1), { status: "timed_out", events: [{ type: "run.run.timed_out", payload: { limit: "max_run_time" } }] }];
    Object.assign(state.run, { limit_hit: "max_run_time" });
    return answer;
  });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("Long job");

  const warning = await screen.findByTestId("chat-timed-out", {}, { timeout: 8000 });
  expect(warning).toHaveAttribute("data-tone", "warning");
  expect(within(warning).getByText("Timed out")).toBeVisible();
  // Not a danger alert: a limit stopped the turn, nothing broke.
  expect(screen.queryByRole("alert")).toBeNull();
  // A note: the chat's one status line has said the limit already, the warning does not say it again.
  expect(warning).toHaveAttribute("role", "note");
  expect(screen.getByTestId("chat-live-line")).toHaveTextContent("This run was stopped by a limit: longest run time.");

  fake.runOutcome = "succeeded";
  await userEvent.click(within(warning).getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(2));
  const bodies = fake.requestsTo("/v1/runs", "POST").map((r) => (r.body as { input: Record<string, unknown> }).input);
  expect(bodies[1]).toEqual(bodies[0]);
}, 20_000);

test("a_turn_whose_ending_cannot_be_confirmed_is_a_warning_with_the_way_to_the_run", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  fake.on("GET", "/v1/runs/run_1/events", () => jsonResponse({ error: { code: "run.not_found", message: "x", message_key: "errors.run.not_found", details: {}, request_id: "req_9" } }, 404), Infinity);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("Hello?");

  const notice = await screen.findByTestId("chat-unconfirmed", {}, { timeout: 8000 });
  expect(notice).toHaveAttribute("data-tone", "warning");
  expect(within(notice).getByRole("link", { name: "Open the run" })).toHaveAttribute("href", "/runs/run_1");
}, 20_000);

test("a_conversation_of_another_member_is_a_blocked_line_with_the_lock", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  fake.plantThread(agent.id, "theirs", [["Their question", "Their answer"]], "usr_other");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("combobox", { name: "Conversation" }));
  await user.click(await screen.findByRole("option", { name: /by another member/ }));
  const line = await screen.findByTestId("chat-blocked");
  expect(line).toHaveTextContent("This conversation belongs to another member.");
  expect(line.querySelector("[data-lock]")).toHaveClass("text-blocked");
  expect(screen.queryByLabelText("Your message")).toBeNull();
});

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
