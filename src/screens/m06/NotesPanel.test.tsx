// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The profile's Memory tab (oaf-ui#15) over `FakeApi`: notes with delete for `note.delete`, threads
 * (own; all for admins) with API-key threads one row per key, and a thread's notes for own threads
 * only.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { openSection } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };

function seed(fake: FakeApi) {
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  agent.memory = { conversation: true, notes: true, notes_scope: "agent" };
  return agent;
}

async function openMemory(fake: FakeApi, agentId: string) {
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agentId} {...FAST} />);
  await openSection(user, "Memory");
  return user;
}

const notesList = () => screen.findByRole("list", { name: "Notes" });

test("note_deleted_disappears_for_agent_runs", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  const agent = seed(fake);
  fake.plantNote(agent.id, "The customer prefers email.");
  fake.plantNote(agent.id, "Invoices go to finance@example.test.");
  const user = await openMemory(fake, agent.id);

  const list = await notesList();
  expect(within(list).getAllByTestId("note").map((n) => n.querySelector("p")!.textContent)).toEqual([
    "Invoices go to finance@example.test.",
    "The customer prefers email.",
  ]);
  await user.click(within(list).getByRole("button", { name: "Delete the note “The customer prefers email.”" }));
  const dialog = await screen.findByRole("dialog", { name: "Delete this note?" });
  await user.click(within(dialog).getByRole("button", { name: "Delete" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(within(screen.getByRole("list", { name: "Notes" })).getAllByTestId("note")).toHaveLength(1));
  expect(screen.queryByText("The customer prefers email.")).toBeNull();
  // Gone for the agent's runs too, not only from this list.
  expect(fake.notesForRun(agent.id)).toEqual(["Invoices go to finance@example.test."]);
  expect(fake.requestsTo(`/v1/agents/${agent.id}/notes/note_1`, "DELETE")).toHaveLength(1);
});

test("delete_is_offered_only_to_roles_with_note_delete_and_a_refusal_is_shown", async () => {
  const viewer = new FakeApi();
  viewer.me.role = "viewer";
  const a = seed(viewer);
  viewer.plantNote(a.id, "Kept fact.");
  const { unmount } = await renderSignedIn(viewer, () => <AgentProfile agentId={a.id} {...FAST} />);
  // A viewer sees Chat and Runs only (decision 15): the notes, under Edit, are not offered at all.
  await screen.findByRole("tab", { name: "Chat" });
  expect(screen.queryByRole("tab", { name: "Edit" })).toBeNull();
  expect(screen.queryByText("Kept fact.")).toBeNull();
  expect(screen.queryByRole("button", { name: /Delete/ })).toBeNull();
  unmount();

  const fake = new FakeApi();
  fake.me.role = "builder";
  const agent = seed(fake);
  fake.plantNote(agent.id, "Kept fact.");
  fake.failNext("DELETE", `/v1/agents/${agent.id}/notes/note_1`, 404, "note.not_found");
  const user = await openMemory(fake, agent.id);
  await user.click(within(await notesList()).getByRole("button", { name: /Delete the note/ }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Delete" }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Note not found.");
});

test("notes_setting_is_shown_from_the_version", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  await openMemory(fake, agent.id);
  // The fake freezes notes off; the draft's own setting is not what a published agent runs with.
  expect(await screen.findByTestId("notes-setting")).toHaveTextContent("This agent keeps no notes.");
});

test("threads_list_own_and_every_members_for_an_admin_one_row_per_api_key", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  fake.plantThread(agent.id, "chat-1");
  fake.plantThread(agent.id, "chat-bruno", [], "usr_2");
  // Two API keys sent the same thread key: two threads, no shared history (oaf-api#481 ruling 1).
  fake.plantThread(agent.id, "order-42", [], "key_alpha");
  fake.plantThread(agent.id, "order-42", [], "key_beta");
  await openMemory(fake, agent.id);

  const table = await screen.findByRole("table", { name: "Conversations" });
  const rows = await within(table).findAllByTestId("thread-row");
  expect(rows).toHaveLength(4);
  const text = rows.map((r) => r.textContent ?? "");
  expect(text.filter((t) => t.includes("order-42"))).toHaveLength(2);
  expect(text.some((t) => t.includes("order-42") && t.includes("API key key_alpha"))).toBe(true);
  expect(text.some((t) => t.includes("order-42") && t.includes("API key key_beta"))).toBe(true);
  expect(text.some((t) => t.includes("chat-bruno") && t.includes("Bruno Díaz"))).toBe(true);
  expect(text.some((t) => t.includes("chat-1") && t.includes("You"))).toBe(true);
  // Notes of a thread only for this person's own.
  const withNotes = rows.filter((r) => within(r).queryByRole("button", { name: /Show the notes/ }));
  expect(withNotes).toHaveLength(1);
  expect(withNotes[0]).toHaveTextContent("chat-1");
});

test("a_builder_sees_only_their_own_threads", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  const agent = seed(fake);
  fake.plantThread(agent.id, "mine");
  fake.plantThread(agent.id, "theirs", [], "usr_2");
  await openMemory(fake, agent.id);
  const rows = await within(await screen.findByRole("table", { name: "Conversations" })).findAllByTestId("thread-row");
  expect(rows).toHaveLength(1);
  expect(rows[0]).toHaveTextContent("mine");
});

test("notes_of_threads_the_person_does_not_own_are_never_shown_even_if_answered", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const theirs = fake.plantThread(agent.id, "chat-bruno", [], "usr_2");
  // A looser answer than the contract's: the service hands back another member's thread note.
  fake.on("GET", `/v1/agents/${agent.id}/notes`, () =>
    new Response(
      JSON.stringify({
        items: [
          { id: "note_9", agent_id: agent.id, text: "Fact from Bruno's chat.", thread_id: theirs.id, run_id: "run_9", created_at: "2026-11-18T00:00:00Z" },
          { id: "note_8", agent_id: agent.id, text: "Agent-wide fact.", thread_id: null, run_id: "run_8", created_at: "2026-11-18T00:00:00Z" },
        ],
        next_cursor: null,
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
  10);
  await openMemory(fake, agent.id);
  const list = await notesList();
  await waitFor(() => expect(within(list).getAllByTestId("note")).toHaveLength(1));
  expect(within(list).getByText("Agent-wide fact.")).toBeVisible();
  expect(screen.queryByText("Fact from Bruno's chat.")).toBeNull();
});

test("a_note_from_an_own_thread_on_a_later_threads_page_is_still_shown", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const mine = fake.plantThread(agent.id, "chat-old");
  for (let i = 0; i < 55; i++) fake.plantThread(agent.id, `chat-${i}`, [], "usr_2");
  fake.plantNote(agent.id, "Fact from my old chat.", mine.id);
  await openMemory(fake, agent.id);
  expect(await screen.findByText("Fact from my old chat.")).toBeVisible();
});

test("a_threads_notes_narrow_to_that_thread_and_others_threads_notes_never_show", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const mine = fake.plantThread(agent.id, "chat-1");
  const theirs = fake.plantThread(agent.id, "chat-bruno", [], "usr_2");
  fake.plantNote(agent.id, "Agent-wide fact.");
  fake.plantNote(agent.id, "Fact from my chat.", mine.id);
  fake.plantNote(agent.id, "Fact from Bruno's chat.", theirs.id);
  const user = await openMemory(fake, agent.id);

  const list = await notesList();
  await waitFor(() => expect(within(list).getAllByTestId("note")).toHaveLength(2));
  expect(screen.queryByText("Fact from Bruno's chat.")).toBeNull();
  await waitFor(() => expect(within(list).getByText("Fact from my chat.").closest("li")).toHaveTextContent(/From the conversation started .* \(chat-1\)/));

  await user.click(screen.getByRole("button", { name: /Show the notes from the conversation started/ }));
  await waitFor(() => expect(within(screen.getByRole("list", { name: "Notes" })).getAllByTestId("note")).toHaveLength(1));
  expect(screen.getByText("Fact from my chat.")).toBeVisible();
  expect(fake.requestsTo(`/v1/agents/${agent.id}/notes`, "GET").at(-1)!.query.get("thread_id")).toBe(mine.id);
  // The lock's status box is there too (a published agent has a draft since #597): find this one.
  expect(screen.getAllByRole("status").some((el) => /Showing only the notes from the conversation started/.test(el.textContent ?? ""))).toBe(true);

  await user.click(screen.getByRole("button", { name: "Show all notes" }));
  await waitFor(() => expect(within(screen.getByRole("list", { name: "Notes" })).getAllByTestId("note")).toHaveLength(2));
});
