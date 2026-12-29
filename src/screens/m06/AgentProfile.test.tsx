// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi, type FakeThreadMessage } from "../../api/fake";
import { markupOf, queryClientOf, renderFully, renderSignedIn } from "../harness";
import AgentPage from "./AgentProfile";
import { fillIn } from "./agentPageTest";

/** A runs row's way in, by the run it opens: its words are the run's title, not its id. */
function runLinkIn(container: HTMLElement, runId: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`a[href="/runs/${encodeURIComponent(runId)}"]`);
}

// A test that puts `?thread=` in the address must not leave it for the next one, pass or fail.
afterEach(() => window.history.pushState(null, "", "/"));

/** Fast enough for a test, and the same polling code the screen runs at one second. */
const POLL = 5;

/** What the fake's thread run answers: the question, and how many earlier turns it was given. */
const echo = (question: string, history: readonly FakeThreadMessage[]) => `Re: ${question} (${history.length} earlier turns)`;

/** The conversation on screen, oldest first, as `role: text`. */
function history(): string[] {
  const list = screen.queryByRole("list", { name: "Conversation history" });
  if (!list) return [];
  return [...list.querySelectorAll("li[data-role]")].map((li) => `${li.getAttribute("data-role")}: ${li.querySelector("p")?.textContent}`);
}

function chatAgent(fake: FakeApi) {
  return fake.publishAgent({ name: "Support bot", memory: true });
}

async function ask(user: ReturnType<typeof userEvent.setup>, text: string) {
  // The composer opens once the conversations are known (see the test of that rule).
  await waitFor(() => expect(screen.getByLabelText("Your message")).toBeEnabled());
  await fillIn(user, screen.getByLabelText("Your message"), text);
  await user.click(screen.getByRole("button", { name: "Send" }));
}

test("test_agent_page_follow_up_shows_both_turns_in_one_thread", async () => {
  const fake = new FakeApi();
  fake.threadAnswer = echo;
  const agent = chatAgent(fake);
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  expect(await screen.findByRole("heading", { name: "Support bot" })).toBeVisible();
  // The diagram's Memory row says it, where the summary box used to.
  expect(screen.getByRole("button", { name: /^Memory/ })).toHaveTextContent("Remembers the conversation");

  await ask(user, "Where is Lima?");
  // A whole page read back from nothing: given longer than the default second, which a loaded suite outruns.
  await waitFor(() => expect(history()).toEqual(["user: Where is Lima?", "assistant: Re: Where is Lima? (0 earlier turns)"]), { timeout: 5000 });
  // The box is cleared once the turn is kept.
  expect(screen.getByLabelText("Your message")).toHaveValue("");

  await ask(user, "And its population?");
  await waitFor(() =>
    expect(history()).toEqual([
      "user: Where is Lima?",
      "assistant: Re: Where is Lima? (0 earlier turns)",
      "user: And its population?",
      // The second run was given the first two turns: same thread, which is what the key is for.
      "assistant: Re: And its population? (2 earlier turns)",
    ]),
  );

  const starts = fake.requestsTo("/v1/runs", "POST");
  expect(starts).toHaveLength(2);
  const keys = starts.map((r) => (r.body as { thread_key: string }).thread_key);
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[1]).toBe(keys[0]);
  expect(starts[1].body).toMatchObject({ definition: { kind: "agent", id: agent.id, version: 1 }, input: { message: "And its population?" } });
  // Two runs, two distinct idempotency keys: a follow-up is a new operation.
  expect(starts[0].headers.get("idempotency-key")).not.toBe(starts[1].headers.get("idempotency-key"));
  expect(fake.threads).toHaveLength(1);
});

test("test_agent_page_reload_keeps_history", async () => {
  const fake = new FakeApi();
  fake.threadAnswer = echo;
  const agent = chatAgent(fake);
  const first = await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  await ask(user, "Where is Lima?");
  await waitFor(() => expect(history()).toHaveLength(2));

  // A reload: the page is gone and so is everything it had read.
  first.unmount();
  queryClientOf(fake).clear();
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  // The newest conversation of the person's own opens, read back from the service.
  // A whole page read back from nothing: given longer than the default second, which a loaded suite outruns.
  await waitFor(() => expect(history()).toEqual(["user: Where is Lima?", "assistant: Re: Where is Lima? (0 earlier turns)"]), { timeout: 5000 });
  const reads = fake.requestsTo(`/v1/threads/${fake.threads[0].id}/messages`, "GET");
  expect(reads.length).toBeGreaterThan(0);

  // And asking again continues it rather than starting over.
  await ask(user, "Again?");
  await waitFor(() => expect(history()).toHaveLength(4));
  expect(history()[3]).toBe("assistant: Re: Again? (2 earlier turns)");
});

test("test_agent_page_busy_run_disables_ask", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  // A poll slow enough that the run is still in flight for the whole test.
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={60_000} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  await ask(user, "Slow one");

  expect(await screen.findByTestId("chat-in-flight")).toBeVisible();
  await fillIn(user, screen.getByLabelText("Your message"), "Another");
  // Send is held and says why (aria-disabled with its reason, feedback states 7a).
  expect(screen.getByRole("button", { name: "Send" })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText("Wait for the answer before sending another message.")).toBeVisible();
  // New chat is held too, with its own reason.
  expect(screen.getByRole("button", { name: "New chat" })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText("Wait until the current action finishes.")).toBeVisible();
  // The question being worked on is on screen as the person's turn, with a way to the run.
  expect(history()).toEqual(["user: Slow one"]);
  expect(screen.getByRole("link", { name: "Open the run" })).toHaveAttribute("href", `/runs/${[...fake.runs.keys()][0]}`);
  // Still one run: nothing on the page could start a second while the first is in flight.
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1);
});

test("test_agent_page_shows_thread_busy_and_memory_off_by_their_text", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  fake.failNext("POST", "/v1/runs", 409, "thread.busy");
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  await ask(user, "Hello");
  expect(await screen.findByRole("alert")).toHaveTextContent("This conversation already has a run in progress. Wait for it to finish.");
  // The question stays, to send again once the other run ends.
  expect(screen.getByLabelText("Your message")).toHaveValue("Hello");
});

test("test_agent_page_memory_off_agent_answers_each_message_as_its_own_run", async () => {
  // Slice C3b: a version that does not remember gets one message = one run with no thread, instead of
  // the thread-keeping chat that the service would only refuse (`agent.memory_off`).
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Forgetful", memory: false });
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Forgetful" });
  expect(screen.getByRole("button", { name: /^Memory/ })).toHaveTextContent("No memory");
  expect(await screen.findByTestId("chat-memory")).toHaveTextContent("Doesn't remember earlier messages");
  await ask(user, "Hello");
  const turn = await screen.findByTestId("chat-turn");
  expect(turn).toHaveTextContent("Hello");
  await waitFor(() => expect(within(turn).getByTestId("live-run")).toHaveAttribute("data-look", "done"));
  const [sent] = fake.requestsTo("/v1/runs", "POST");
  expect(sent.body).toMatchObject({ definition: { kind: "agent", id: agent.id, version: 1 }, input: { message: "Hello" }, test: false });
  expect(sent.body).not.toHaveProperty("thread_key");
  expect(fake.runs.size).toBe(1);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("test_agent_page_failed_turn_adds_nothing_and_says_so", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  fake.runOutcome = "failed";
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  await ask(user, "Will fail");
  const ended = await screen.findByTestId("chat-turn-end");
  expect(ended).toHaveTextContent("This turn ended without an answer, so nothing was added to the conversation.");
  expect(ended.querySelector("[data-run-status]")?.getAttribute("data-run-status")).toBe("failed");
  expect(screen.getByRole("alert")).toHaveTextContent("The provider could not be reached");
  expect(history()).toEqual([]);
  expect(fake.threadMessages.get(fake.threads[0].id)).toEqual([]);
  expect(screen.getByLabelText("Your message")).toHaveValue("Will fail");

  // A success afterwards in the same conversation appends only its own two turns.
  fake.runOutcome = "succeeded";
  await user.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(history()).toEqual(["user: Will fail", "assistant: Lima is the capital of Peru."]));
});

test("test_agent_page_new_chat_uses_a_fresh_key_and_the_picker_returns_to_the_old_one", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  const older = fake.plantThread(agent.id, "older-key", [["Old question", "Old answer"]]);
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await waitFor(() => expect(history()).toEqual(["user: Old question", "assistant: Old answer"]), { timeout: 5000 });

  await user.click(screen.getByRole("button", { name: "New chat" }));
  expect(history()).toEqual([]);
  expect(screen.getByText("Ask something to start this conversation.")).toBeVisible();
  await ask(user, "Fresh start");
  await waitFor(() => expect(history()).toEqual(["user: Fresh start", "assistant: Lima is the capital of Peru."]));
  const key = (fake.requestsTo("/v1/runs", "POST")[0].body as { thread_key: string }).thread_key;
  expect(fake.requestsTo("/v1/runs", "POST")[0].body).not.toHaveProperty("awaited");
  expect(key).not.toBe("older-key");
  expect(fake.threads.map((t) => t.thread_key)).toEqual(["older-key", key]);

  // The older conversation is still there to go back to.
  await user.click(screen.getByRole("combobox", { name: "Conversation" }));
  const options = await screen.findAllByRole("option");
  expect(options).toHaveLength(2);
  await user.click(options[1]);
  await waitFor(() => expect(history()).toEqual(["user: Old question", "assistant: Old answer"]));
  expect(fake.requestsTo(`/v1/threads/${older.id}/messages`, "GET").length).toBeGreaterThan(0);
});

test("test_agent_page_orders_history_by_seq_not_by_arrival_or_time", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  const thread = fake.plantThread(agent.id, "k1", [["First", "One"], ["Second", "Two"]]);
  // Answered out of order, with `created_at` running backwards: only `seq` says which came first.
  const rows = fake.threadMessages.get(thread.id)!;
  const scrambled = [rows[3], rows[0], rows[2], rows[1]].map((m, i) => ({ ...m, created_at: `2026-11-12T10:00:0${i}.000Z` }));
  fake.on("GET", `/v1/threads/${thread.id}/messages`, () => new Response(JSON.stringify({ items: scrambled, next_cursor: null }), { status: 200, headers: { "content-type": "application/json" } }), Infinity);
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  await waitFor(() => expect(history()).toEqual(["user: First", "assistant: One", "user: Second", "assistant: Two"]));
});

test("test_agent_page_another_members_thread_is_read_only_for_an_admin", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  fake.plantThread(agent.id, "theirs", [["Their question", "Their answer"]], "usr_other");
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  // The owner sees the thread in the picker; the default is a new chat of their own.
  await user.click(screen.getByRole("combobox", { name: "Conversation" }));
  await user.click(await screen.findByRole("option", { name: /by another member/ }));
  await waitFor(() => expect(history()).toEqual(["user: Their question", "assistant: Their answer"]));
  expect(screen.getByText("This conversation belongs to another member. You can read it, not add to it.")).toBeVisible();
  expect(screen.queryByLabelText("Your message")).toBeNull();
});

test("test_agent_page_draft_is_chatted_with_as_the_draft_only", async () => {
  // Slice C3b: a never-published draft is chatted with as Draft (one message, one test run); whoever
  // only uses agents has nothing to chat with until it is published.
  const fake = new FakeApi();
  const draft = fake.draftAgent("Half built");
  const page = await renderSignedIn(fake, () => <AgentPage agentId={draft.id} pollMs={POLL} />);
  // A draft opens on Edit; the chat is one tab away.
  await userEvent.setup().click(await screen.findByRole("tab", { name: "Chat" }));
  const chat = screen.getByRole("tabpanel", { name: "Chat" });
  expect(await within(chat).findByText("Not published yet: each message is a run of the draft.")).toBeVisible();
  expect(within(chat).getByTestId("composer-target")).toHaveTextContent("To: Draft");
  expect(within(chat).queryByRole("radiogroup")).toBeNull();
  expect(within(chat).queryByRole("button", { name: "Test" })).toBeNull();
  page.unmount();

  const viewing = new FakeApi();
  viewing.me.role = "viewer";
  const theirs = viewing.draftAgent("Half built");
  await renderSignedIn(viewing, () => <AgentPage agentId={theirs.id} pollMs={POLL} />);
  await screen.findByRole("heading", { name: "Half built" });
  expect(await screen.findByText("Publish this agent before chatting with it.")).toBeVisible();
  expect(screen.queryByLabelText("Your message")).toBeNull();
});

test("test_agent_page_runs_tab_lists_only_this_agents_runs", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  const other = fake.publishAgent({ name: "Other" });
  const mine = fake.plantRun({ agentId: agent.id });
  const theirs = fake.plantRun({ agentId: other.id });
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  await user.click(screen.getByRole("tab", { name: "Runs" }));
  const table = await screen.findByRole("table", { name: "Runs" });
  await waitFor(() => expect(runLinkIn(table, mine)).toBeVisible());
  expect(runLinkIn(table, theirs)).toBeNull();
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("agent_id")).toBe(agent.id);
  // No agent column: it would say the same name on every row.
  expect(within(table).queryByRole("columnheader", { name: "Agent" })).toBeNull();
});

test("test_agent_page_unknown_agent_says_so", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <AgentPage agentId="agt_missing" pollMs={POLL} />);
  await renderFully(fake);
  expect(await screen.findByRole("heading", { level: 1, name: "We can't find this agent, or you can't open it" })).toBeVisible();
  await act(async () => {});
});

test("an agent this person may not open reads exactly as one that does not exist", async () => {
  const screens: string[] = [];
  for (const [status, code] of [
    [404, "agent.not_found"],
    [403, "auth.forbidden"],
  ] as const) {
    const fake = new FakeApi();
    fake.on("GET", "/v1/agents/agt_x", () => jsonResponse({ error: { code, message: "x", message_key: `errors.${code}`, details: {}, request_id: "req_1" } }, status), Infinity);
    const view = await renderSignedIn(fake, () => <AgentPage agentId="agt_x" pollMs={POLL} />);
    await renderFully(fake);
    const page = await screen.findByTestId("definition-unavailable");
    expect(within(page).getByRole("heading", { level: 1 })).toHaveTextContent("We can't find this agent, or you can't open it");
    expect(screen.getByRole("link", { name: "All agents" })).toHaveAttribute("href", "/agents");
    expect(screen.queryByRole("alert")).toBeNull();
    screens.push(markupOf(view.container));
    view.unmount();
  }
  expect(screens[1]).toBe(screens[0]);
});

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

test("test_agent_page_composer_waits_for_the_conversations_before_a_send", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  const existing = fake.plantThread(agent.id, "existing-key", [["Earlier", "Kept"]]);
  // Hold the list: until it answers, the screen cannot know there is a conversation to continue.
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  fake.on(
    "GET",
    `/v1/agents/${agent.id}/threads`,
    async () => {
      await held;
      return jsonResponse({ items: [existing], next_cursor: null });
    },
    Infinity,
  );
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  expect(screen.getByLabelText("Your message")).toBeDisabled();
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "New chat" })).toBeDisabled();

  release();
  await ask(user, "Continue please");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1));
  // The send continued the existing conversation rather than silently opening a new one.
  expect((fake.requestsTo("/v1/runs", "POST")[0].body as { thread_key: string }).thread_key).toBe("existing-key");
});

test("test_agent_page_conversations_that_cannot_be_read_need_an_explicit_new_chat", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  fake.on("GET", `/v1/agents/${agent.id}/threads`, () => jsonResponse({ error: { code: "agent.not_found", message: "x", message_key: "errors.agent.not_found", details: {}, request_id: "req_1" } }, 404), Infinity);
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  expect(await screen.findByRole("alert")).toHaveTextContent("The agent was not found.");
  expect(screen.getByLabelText("Your message")).toBeDisabled();

  await user.click(screen.getByRole("button", { name: "New chat" }));
  await ask(user, "Fresh");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1));
});

test("test_agent_page_opens_the_thread_the_address_names_even_on_a_later_page", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  const target = fake.plantThread(agent.id, "target-key", [["Old question", "Old answer"]]);
  // Twenty newer conversations push the named one onto the second page of `listThreads`.
  for (let i = 0; i < 20; i++) fake.plantThread(agent.id, `newer-${i}`, [[`Newer ${i}`, "x"]]);
  window.history.pushState(null, "", `/agents/${agent.id}?thread=${target.id}`);
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await waitFor(() => expect(history()).toEqual(["user: Old question", "assistant: Old answer"]), { timeout: 5000 });
  expect(fake.requestsTo(`/v1/agents/${agent.id}/threads`, "GET").some((r) => r.query.get("cursor") !== null)).toBe(true);

  await ask(user, "Follow-up");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1));
  expect((fake.requestsTo("/v1/runs", "POST")[0].body as { thread_key: string }).thread_key).toBe("target-key");
});

test("test_agent_page_a_lost_poll_keeps_the_turn_and_checks_again", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  // The first run's event reads are refused twice — a refusal stops `usePolledRun` outright —
  // and then answered normally.
  fake.on("GET", "/v1/runs/run_1/events", () => jsonResponse({ error: { code: "run.not_found", message: "x", message_key: "errors.run.not_found", details: {}, request_id: "req_2" } }, 404), 2);
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  // Recorded as it happens: the notice is up only between two quick restarts of the poll, so a
  // `findByText` then `toBeVisible` is a race the test would lose by the notice going away.
  const seen: { status: string; sendDisabled: boolean }[] = [];
  const observer = new MutationObserver(() => {
    // The card's state word (the chat's one status line says it aloud; the card has no live region of its own).
    const status = document.querySelector('[data-testid="chat-in-flight"] [data-run-card-state]')?.textContent;
    const send = [...document.querySelectorAll("button")].find((b) => b.textContent === "Send");
    // Held is `disabled` or `aria-disabled` with its reason (feedback states, 7a).
    const held = send ? send.disabled || send.getAttribute("aria-disabled") === "true" : false;
    if (status && seen.at(-1)?.status !== status) seen.push({ status, sendDisabled: held });
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  await ask(user, "Are you there?");

  // Only a terminal status ends the turn: the answer arrives, from the one run started.
  await waitFor(() => expect(history()).toEqual(["user: Are you there?", "assistant: Lima is the capital of Peru."]), { timeout: 5000 });
  observer.disconnect();
  expect(seen).toContainEqual({ status: "Still checking how this turn ended...", sendDisabled: true });
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByTestId("chat-turn-end")).toBeNull();
});

test("test_agent_page_a_poll_lost_for_good_keeps_the_key_so_a_resend_resumes_the_run", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  fake.on("GET", "/v1/runs/run_1/events", () => jsonResponse({ error: { code: "run.not_found", message: "x", message_key: "errors.run.not_found", details: {}, request_id: "req_3" } }, 404), Infinity);
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  await ask(user, "Hello?");

  const notice = await screen.findByTestId("chat-unconfirmed", {}, { timeout: 5000 });
  expect(notice).toHaveTextContent("could not be confirmed");
  expect(within(notice).getByRole("link", { name: "Open the run" })).toHaveAttribute("href", "/runs/run_1");
  // The question stays, and sending it again is the same operation: the same key, the same run.
  expect(screen.getByLabelText("Your message")).toHaveValue("Hello?");
  await user.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(2));
  const [a, b] = fake.requestsTo("/v1/runs", "POST");
  expect(b.headers.get("idempotency-key")).toBe(a.headers.get("idempotency-key"));
  expect(fake.runs.size).toBe(1);
});

test("test_agent_page_a_cancelled_turn_says_nothing_was_added_with_its_status", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  fake.runOutcome = "cancelled";
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  await ask(user, "Never mind");
  const ended = await screen.findByTestId("chat-turn-end");
  expect(ended).toHaveTextContent("This turn ended without an answer, so nothing was added to the conversation.");
  expect(ended.querySelector("[data-run-status]")?.getAttribute("data-run-status")).toBe("cancelled");
  expect(within(ended).getByText("Cancelled")).toBeVisible();
  expect(history()).toEqual([]);
});

test("test_agent_page_a_named_thread_that_is_missing_never_falls_back_to_another", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  // A conversation of the person's own exists: the old fallback would have opened it.
  fake.plantThread(agent.id, "own-key", [["Mine", "Yes"]]);
  window.history.pushState(null, "", `/agents/${agent.id}?thread=thr_gone`);
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  expect(await screen.findByTestId("chat-missing")).toHaveTextContent("That conversation could not be found.");
  expect(history()).toEqual([]);
  expect(screen.getByLabelText("Your message")).toBeDisabled();
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "New chat" })).toBeEnabled();

  // The picker still offers the person's conversations, and choosing one is an explicit choice.
  await user.click(screen.getByRole("combobox", { name: "Conversation" }));
  await user.click(await screen.findByRole("option", { name: /Started/ }));
  await waitFor(() => expect(history()).toEqual(["user: Mine", "assistant: Yes"]));
  expect(screen.queryByTestId("chat-missing")).toBeNull();
  await ask(user, "Continue");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1));
  expect((fake.requestsTo("/v1/runs", "POST")[0].body as { thread_key: string }).thread_key).toBe("own-key");
});

test("test_agent_page_a_named_thread_past_the_page_bound_is_reported_missing", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  const target = fake.plantThread(agent.id, "deep-key", [["Deep", "Down"]]);
  // Ten full pages of newer conversations (20 a page): the named one is on the eleventh.
  for (let i = 0; i < 200; i++) fake.plantThread(agent.id, `newer-${i}`);
  window.history.pushState(null, "", `/agents/${agent.id}?thread=${target.id}`);
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  expect(await screen.findByTestId("chat-missing", {}, { timeout: 5000 })).toBeVisible();
  // It read the bound and no further.
  const cursors = new Set(fake.requestsTo(`/v1/agents/${agent.id}/threads`, "GET").map((r) => r.query.get("cursor")));
  expect(cursors.size).toBe(10);
  expect(screen.getByLabelText("Your message")).toBeDisabled();

  // New chat is the way on, with a key of its own.
  await user.click(screen.getByRole("button", { name: "New chat" }));
  await ask(user, "Fresh");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1));
  const key = (fake.requestsTo("/v1/runs", "POST")[0].body as { thread_key: string }).thread_key;
  expect(fake.threads.filter((t) => t.thread_key === key)).toHaveLength(1);
  expect(key).not.toBe("deep-key");
  // Ten pages of conversations take longer to read and draw than the default five seconds allow.
}, 20_000);

test("test_agent_page_default_is_the_newest_thread_the_person_created_even_past_page_one", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  const mine = fake.plantThread(agent.id, "mine-key", [["My question", "My answer"]]);
  // An admin sees everyone's threads, newest first: a full page of other people's comes before theirs.
  for (let i = 0; i < 25; i++) fake.plantThread(agent.id, `other-${i}`, [[`Q${i}`, "A"]], "usr_other");
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await waitFor(() => expect(history()).toEqual(["user: My question", "assistant: My answer"]), { timeout: 5000 });
  await ask(user, "Next");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1));
  expect((fake.requestsTo("/v1/runs", "POST")[0].body as { thread_key: string }).thread_key).toBe(mine.thread_key);
});

test("test_agent_page_with_no_thread_of_their_own_the_default_is_a_fresh_chat", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  for (let i = 0; i < 3; i++) fake.plantThread(agent.id, `other-${i}`, [[`Q${i}`, "A"]], "usr_other");
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  await waitFor(() => expect(screen.getByText("Ask something to start this conversation.")).toBeVisible());
  expect(screen.queryByText("This conversation belongs to another member. You can read it, not add to it.")).toBeNull();
  await ask(user, "Mine now");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1));
  const key = (fake.requestsTo("/v1/runs", "POST")[0].body as { thread_key: string }).thread_key;
  expect(key).toMatch(/^[0-9a-f-]{36}$/);
});

test("test_agent_page_a_pending_key_survives_talking_in_another_conversation", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  // The first conversation's run can never be confirmed; the second's runs normally.
  fake.on("GET", "/v1/runs/run_1/events", () => jsonResponse({ error: { code: "run.not_found", message: "x", message_key: "errors.run.not_found", details: {}, request_id: "req_4" } }, 404), Infinity);
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  await ask(user, "Hello?");
  await screen.findByTestId("chat-unconfirmed", {}, { timeout: 5000 });
  const first = fake.requestsTo("/v1/runs", "POST")[0];
  const firstKey = (first.body as { thread_key: string }).thread_key;

  // Talk elsewhere — with the very same words, so only the conversation tells the two apart.
  await user.click(screen.getByRole("button", { name: "New chat" }));
  // The unconfirmed question is still in the box; type it afresh rather than appending to it.
  await user.clear(screen.getByLabelText("Your message"));
  await ask(user, "Hello?");
  await waitFor(() => expect(history()).toEqual(["user: Hello?", "assistant: Lima is the capital of Peru."]));
  const second = fake.requestsTo("/v1/runs", "POST")[1];
  expect(second.headers.get("idempotency-key")).not.toBe(first.headers.get("idempotency-key"));

  // Back in the first conversation, resending is still the same operation: its key, its run.
  await user.click(screen.getByRole("combobox", { name: "Conversation" }));
  const firstThread = fake.threads.find((t) => t.thread_key === firstKey)!;
  const options = await screen.findAllByRole("option");
  await user.click(options[fake.threads.length - 1 - fake.threads.indexOf(firstThread)]);
  await waitFor(() => expect(screen.getByLabelText("Your message")).toBeEnabled());
  await user.clear(screen.getByLabelText("Your message"));
  await ask(user, "Hello?");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(3));
  const third = fake.requestsTo("/v1/runs", "POST")[2];
  expect((third.body as { thread_key: string }).thread_key).toBe(firstKey);
  expect(third.headers.get("idempotency-key")).toBe(first.headers.get("idempotency-key"));
  expect(fake.runs.size).toBe(2);
});

test("test_agent_page_success_keeps_words_typed_while_the_agent_worked", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  fake.holdRuns = true;
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });
  await ask(user, "First");
  await screen.findByTestId("chat-in-flight");
  // The next message, started while the first is still being answered.
  await user.clear(screen.getByLabelText("Your message"));
  await fillIn(user, screen.getByLabelText("Your message"), "Second, drafted meanwhile");
  fake.holdRuns = false;
  await waitFor(() => expect(history()).toEqual(["user: First", "assistant: Lima is the capital of Peru."]));
  expect(screen.getByLabelText("Your message")).toHaveValue("Second, drafted meanwhile");
});

/**
 * M09 marks a run `succeeded` and appends its two turns afterwards. This plays that gap: the thread's
 * reads leave out `hidden`'s turns for the next `staleReads` reads that would have held them (all of
 * them when `Infinity`), then answer with the real history.
 */
function holdBackTurns(fake: FakeApi, threadId: string, staleReads: number) {
  let stale = 0;
  /** `stale`: how many reads left the turns out; `release`: the turns are in from the next read on. */
  const reads = { stale: () => stale, release: () => (staleReads = 0) };
  fake.on(
    "GET",
    `/v1/threads/${threadId}/messages`,
    () => {
      const rows = [...(fake.threadMessages.get(threadId) ?? [])].sort((a, b) => a.seq - b.seq);
      const last = rows.at(-1);
      const shown = last && stale < staleReads ? rows.filter((m) => m.run_id !== last.run_id) : rows;
      if (shown.length < rows.length) stale += 1;
      return new Response(JSON.stringify({ items: shown, next_cursor: null }), { headers: { "content-type": "application/json" } });
    },
    Number.MAX_SAFE_INTEGER,
  );
  return reads;
}

test("test_agent_page_waits_for_a_succeeded_runs_turns_that_land_after_the_status", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  // The first thread the fake opens; the hold is in place before the run can append.
  const reads = holdBackTurns(fake, "thr_1", 3);
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} turnsWait={{ pollMs: 5, maxMs: 5_000 }} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });

  await ask(user, "Where is Lima?");
  await waitFor(() => expect(history()).toEqual(["user: Where is Lima?", "assistant: Lima is the capital of Peru."]));
  // The reads right after `succeeded` came back without the turns, and the screen kept reading.
  expect(reads.stale()).toBe(3);
  expect(screen.queryByTestId("chat-in-flight")).toBeNull();
  expect(screen.queryByTestId("chat-turns-late")).toBeNull();
  expect(screen.getByLabelText("Your message")).toHaveValue("");
});

test("test_agent_page_turns_that_never_land_stop_the_wait_and_offer_a_reload", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  const reads = holdBackTurns(fake, "thr_1", Infinity);
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} turnsWait={{ pollMs: 5, maxMs: 100 }} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });

  await ask(user, "Where is Lima?");
  const late = await screen.findByTestId("chat-turns-late");
  expect(late).toHaveTextContent("The answer is taking longer than usual to appear in this conversation.");
  expect(screen.queryByTestId("chat-in-flight")).toBeNull();
  expect(history()).toEqual([]);
  // The wait is bounded: once the notice is up, nothing reads the thread on its own.
  const readsAtNotice = fake.requestsTo("/v1/threads/thr_1/messages", "GET").length;
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
  expect(fake.requestsTo("/v1/threads/thr_1/messages", "GET")).toHaveLength(readsAtNotice);
  // It did read, and while it read the turns had not landed (how many times is the runner's to decide).
  expect(reads.stale()).toBeGreaterThan(0);

  // The turns land; Reload reads them and the notice goes.
  reads.release();
  await user.click(within(late).getByRole("button", { name: "Reload" }));
  await waitFor(() => expect(history()).toEqual(["user: Where is Lima?", "assistant: Lima is the capital of Peru."]));
  expect(screen.queryByTestId("chat-turns-late")).toBeNull();
});

test("test_agent_page_a_hung_history_read_after_success_still_ends_in_the_reload_notice", async () => {
  const fake = new FakeApi();
  const agent = chatAgent(fake);
  let hang = true;
  const respond = () => new Response(JSON.stringify({ items: fake.threadMessages.get("thr_1") ?? [], next_cursor: null }), { headers: { "content-type": "application/json" } });
  // Reads answer until the run has appended, then never answer (until released).
  fake.on(
    "GET",
    "/v1/threads/thr_1/messages",
    () => (hang && (fake.threadMessages.get("thr_1") ?? []).length > 0 ? new Promise<Response>(() => {}) : respond()),
    Number.MAX_SAFE_INTEGER,
  );
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} turnsWait={{ pollMs: 5, maxMs: 150 }} />);
  await renderFully(fake);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Support bot" });

  await ask(user, "Where is Lima?");
  const late = await screen.findByTestId("chat-turns-late", {}, { timeout: 3_000 });
  expect(screen.queryByTestId("chat-in-flight")).toBeNull();

  hang = false;
  await user.click(within(late).getByRole("button", { name: "Reload" }));
  await waitFor(() => expect(history()).toEqual(["user: Where is Lima?", "assistant: Lima is the capital of Peru."]));
  expect(screen.queryByTestId("chat-turns-late")).toBeNull();
});

test("test_agent_page_warns_before_publish_when_the_draft_has_no_model", async () => {
  // OpenAgenticFramework#573: an assistant-built draft ended with "Model: None chosen" and nothing
  // said so until a publish was refused.
  const fake = new FakeApi();
  const draft = fake.draftAgent("No model yet");
  await renderSignedIn(fake, () => <AgentPage agentId={draft.id} pollMs={POLL} />);
  await renderFully(fake);
  const notice = await screen.findByTestId("agent-no-model");
  expect(notice).toHaveTextContent("This agent has no model, so it cannot answer.");
  // A warning in its own tone (F-041): amber, not the danger red of a failure.
  expect(notice).toHaveAttribute("data-tone", "warning");
  expect(notice).toHaveAttribute("role", "status");
});

test("test_agent_page_no_model_warning_is_absent_once_a_model_is_chosen", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Has a model");
  draft.model = { provider_id: "prv_1", model_name: "model-1" };
  await renderSignedIn(fake, () => <AgentPage agentId={draft.id} pollMs={POLL} />);
  await renderFully(fake);
  expect(await screen.findByRole("heading", { name: "Has a model" })).toBeVisible();
  expect(screen.queryByTestId("agent-no-model")).toBeNull();
});

test("test_agent_page_published_agent_shows_no_model_warning", async () => {
  // A published version always has a model; the warning is about a draft that can still change.
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Live bot" });
  // The row the page reads, with no model: only the published state may keep the warning away.
  agent.model = null;
  await renderSignedIn(fake, () => <AgentPage agentId={agent.id} pollMs={POLL} />);
  await renderFully(fake);
  expect(await screen.findByRole("heading", { name: "Live bot" })).toBeVisible();
  expect(screen.queryByTestId("agent-no-model")).toBeNull();
});
