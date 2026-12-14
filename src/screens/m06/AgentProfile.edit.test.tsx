// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The profile's edit lock, draft saves and lifecycle actions (oaf-ui#14) over `FakeApi`, at fast
 * lock and poll intervals: the same code the screen runs at 30 s and 2.5 s.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { createQueryClient } from "../../api/react";
import { provideQueryClient, renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { chooseAction, menuActions, openSection, fillIn } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

/** For a test about the lock itself: it is renewed and polled at the pace of a test, not of a minute. */
const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };
/**
 * For every other test: the lock keeps its own timers. A lock renewed every 40 ms adds a request and a
 * render of the whole profile each time, which under a full suite's load took these tests past 5 s.
 */
const CALM = { pollMs: 5 };

function seed(fake: FakeApi) {
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  fake.tools.push(
    { tool_id: "web.fetch", name: "Fetch a web page", description: "", effect: "read", source: "builtin", schema_version: 1, connection_kind: null, general: false },
    { tool_id: "email.send", name: "Send an email", description: "", effect: "write_act", source: "builtin", schema_version: 2, connection_kind: null, general: false },
  );
}

const instructions = () => screen.getByLabelText("Instructions") as HTMLTextAreaElement;

/** Opening a draft takes no lock (oaf-ui#112): the person chooses Edit, and then it is theirs. */
async function startEditing() {
  await userEvent.setup().click(await screen.findByRole("button", { name: "Edit" }));
  await screen.findByText(/You're editing this draft/);
}

test("second_editor_sees_ana_is_editing_and_live_updates", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  fake.plantLock(agent.id, "usr_2");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);

  // The holder is named, by name and not by id, and the view is read-only.
  expect(await screen.findByText("Bruno Díaz is editing. You're seeing a read-only copy that updates as they work.")).toBeVisible();
  expect(instructions()).toHaveAttribute("readonly");
  expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();

  // Their save appears without a reload.
  fake.saveAsHolder(agent.id, { prompt: "Read each invoice and list its totals." });
  await waitFor(() => expect(instructions()).toHaveValue("Read each invoice and list its totals."));
});

test("test_edit_lock_viewer_polls_with_if_none_match_and_updates", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  fake.plantLock(agent.id, "usr_2");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByText(/Bruno Díaz is editing/);

  const first = fake.agentRevisions.get(agent.id)!;
  const polls = () => fake.requestsTo(`/v1/agents/${agent.id}`, "GET").slice(1);
  // Quiet polls name the revision on screen and are answered 304: nothing on screen changes.
  await waitFor(() => expect(polls().length).toBeGreaterThanOrEqual(3));
  expect(polls().every((r) => r.headers.get("if-none-match") === first)).toBe(true);

  fake.saveAsHolder(agent.id, { prompt: "v2" });
  const second = fake.agentRevisions.get(agent.id)!;
  await waitFor(() => expect(instructions()).toHaveValue("v2"));
  // And the poll moves on to the revision it was just given.
  await waitFor(() => expect(polls().at(-1)!.headers.get("if-none-match")).toBe(second));
});

test("opening_a_draft_takes_no_lock_and_edit_takes_renews_and_done_releases_it", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  const { unmount } = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  // Viewing: read-only, current, and nothing taken, however long it stays open (oaf-ui#112: the
  // assistant's own lock call failed while the person only watched the builder).
  expect(await screen.findByText("You're viewing this draft, so it updates as others and the assistant change it. Choose Edit to make changes.")).toBeVisible();
  expect(instructions()).toHaveAttribute("readonly");
  await new Promise((r) => setTimeout(r, 150));
  expect(fake.requestsTo(`/v1/agents/${agent.id}/lock`, "POST")).toHaveLength(0);
  expect(fake.agentLocks.has(agent.id)).toBe(false);
  // Somebody else (the assistant) writes it while it is viewed: it shows without a reload.
  fake.saveAsHolder(agent.id, { prompt: "Written while viewed." });
  await waitFor(() => expect(instructions()).toHaveValue("Written while viewed."));

  // Edit takes it; it is renewed while held.
  await startEditing();
  expect(fake.agentLocks.get(agent.id)?.holder).toBe(fake.me.user_id);
  expect(instructions()).not.toHaveAttribute("readonly");
  await waitFor(() => expect(fake.lockCalls.renew).toBeGreaterThanOrEqual(2));

  // Done gives it back, and only with nothing unsaved.
  const user = userEvent.setup();
  await fillIn(user, instructions(), " More.");
  expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
  await user.clear(instructions());
  await fillIn(user, instructions(), "Written while viewed.");
  await user.click(screen.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(fake.agentLocks.has(agent.id)).toBe(false));
  expect(fake.lockCalls.release).toBe(1);
  expect(instructions()).toHaveAttribute("readonly");
  expect(screen.getByRole("button", { name: "Edit" })).toBeVisible();

  // Edit again, then leave: closing releases it too.
  await startEditing();
  unmount();
  await waitFor(() => expect(fake.lockCalls.release).toBe(2));
  expect(fake.agentLocks.has(agent.id)).toBe(false);
}, 15_000);
test("a_lock_lost_on_renewal_turns_the_profile_read_only", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();
  // An admin takes it over behind the screen.
  fake.plantLock(agent.id, "usr_2");
  expect(await screen.findByText(/Bruno Díaz is editing/)).toBeVisible();
  expect(instructions()).toHaveAttribute("readonly");
});

test("an_admin_takes_over_and_a_builder_is_not_offered_it", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  fake.plantLock(agent.id, "usr_2");
  fake.me.role = "builder";
  const first = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByText(/Bruno Díaz is editing/);
  expect(screen.queryByRole("button", { name: "Take over editing" })).toBeNull();
  first.unmount();

  fake.me.role = "admin";
  // A fresh cache: the first render's holds the builder's `listRoles` answer.
  provideQueryClient(fake, createQueryClient());
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Take over editing" }));
  expect(await screen.findByText(/You're editing this draft/)).toBeVisible();
  expect(fake.agentLocks.get(agent.id)?.holder).toBe(fake.me.user_id);
  expect(fake.requestsTo(`/v1/agents/${agent.id}/lock/takeover`, "POST")).toHaveLength(1);
});

test("a_save_sends_only_what_changed_with_the_revision_it_was_read_at", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await startEditing();
  const user = userEvent.setup();
  const save = screen.getByRole("button", { name: "Save changes" });
  expect(save).toBeDisabled();
  const before = fake.agentRevisions.get(agent.id);
  await fillIn(user, instructions(), "Answer briefly.");
  // Publishing waits for the save.
  expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
  await user.click(save);
  await waitFor(() => expect(fake.agents[0].prompt).toBe("Answer briefly."));
  const patch = fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")[0];
  expect(patch.body).toEqual({ prompt: "Answer briefly." });
  expect(patch.headers.get("if-match")).toBe(before);

  // Publish names the revision the save answered with.
  await user.click(screen.getByRole("button", { name: "Publish" }));
  await waitFor(() => expect(fake.agents[0].state).toBe("published"));
  expect(fake.requestsTo(`/v1/agents/${agent.id}/publish`, "POST")[0].headers.get("if-match")).toBe(fake.revisionTag(fake.agents[0].revision - 1));
  await waitFor(async () => expect(await menuActions(user)).toContain("Unpublish"));
});

test("publish_errors_are_shown_by_their_message_key", async () => {
  const fake = new FakeApi();
  seed(fake);
  fake.publishRefusal = { status: 409, code: "agent.model_lacks_capability" };
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await startEditing();
  await userEvent.setup().click(screen.getByRole("button", { name: "Publish" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("The chosen model cannot do what this agent asks of it.");
  expect(fake.agents[0].state).toBe("draft");
});

test("published_agent_shows_stop_and_copy_not_edit", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  expect(await menuActions(user)).toEqual(expect.arrayContaining(["Unpublish", "Copy"]));
  expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
  await openSection(user, "Configuration");
  expect(instructions()).toHaveAttribute("readonly");
  // No lock is asked for: a published agent has no draft to lock.
  expect(fake.requestsTo(`/v1/agents/${agent.id}/lock`)).toHaveLength(0);

  // Stop, cancelling running runs: a draft again, and editable once its lock is taken.
  await chooseAction(user, "Unpublish");
  const dialog = await screen.findByRole("dialog", { name: "Unpublish Triage bot?" });
  await user.click(within(dialog).getByLabelText("Also cancel runs in progress"));
  await user.click(within(dialog).getByRole("button", { name: "Unpublish" }));
  await waitFor(() => expect(fake.lastStop).toEqual({ agentId: agent.id, cancelRunning: true }));
  await startEditing();
  expect(screen.getByRole("button", { name: "Save changes" })).toBeVisible();
});

test("copy_opens_the_new_draft", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  const user = userEvent.setup();
  await chooseAction(user, "Copy");
  const dialog = await screen.findByRole("dialog", { name: "Copy this agent" });
  expect(within(dialog).getByLabelText("Name of the copy")).toHaveValue("Triage bot (copy)");
  await user.click(within(dialog).getByRole("button", { name: "Copy" }));
  await waitFor(() => expect(fake.agents).toHaveLength(2));
  expect(fake.agents[1]).toMatchObject({ name: "Triage bot (copy)", state: "draft" });
  expect(fake.agents[0].state).toBe("published");
  expect(window.location.pathname).toBe(`/agents/${fake.agents[1].id}`);
});

test("delete_refused_while_referenced_lists_the_referrers", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.agentReferrers.set(agent.id, [{ kind: "workflow", id: "wf_7", version: 3 }]);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  const user = userEvent.setup();
  await chooseAction(user, "Delete");
  const dialog = await screen.findByRole("dialog", { name: "Delete Triage bot?" });
  await user.click(within(dialog).getByRole("button", { name: "Delete" }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Something still uses this agent, so it can't be deleted.");
  expect(within(dialog).getByRole("list", { name: "Used by" })).toHaveTextContent("workflow wf_7, version 3");
  expect(fake.agents).toHaveLength(1);
});

test("approval_off_and_safe_after_untrusted_shown_on_profile", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Triage bot");
  agent.tools = [
    { tool_id: "email.send", schema_version: 2, approval_off: true, safe_after_untrusted: true },
    { tool_id: "web.fetch", schema_version: 1, approval_off: false, safe_after_untrusted: false },
  ];
  fake.publishDraft(agent.id);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  const rows = await screen.findAllByTestId("agent-tool");
  // Read-only, and still plain to see: this tool acts without asking, even after untrusted input.
  expect(rows[0]).toHaveTextContent("Send an email");
  expect(within(rows[0]).getByText("Runs without asking")).toBeVisible();
  // The badge, and the switch's own label beside it.
  expect(within(rows[0]).getAllByText("Safe after untrusted input")).toHaveLength(2);
  expect(within(rows[0]).getByLabelText("Safe after untrusted input")).toBeChecked();
  expect(within(rows[0]).getByLabelText("Ask before running")).not.toBeChecked();
  expect(within(rows[0]).getByLabelText("Ask before running")).toBeDisabled();
  // A read tool is never asked about, so it has no approval switch and no warning.
  expect(within(rows[1]).queryByLabelText("Ask before running")).toBeNull();
  expect(within(rows[1]).queryByText("Runs without asking")).toBeNull();
});

test("tools_are_added_and_their_switches_saved", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await startEditing();
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  await user.click(await screen.findByRole("combobox", { name: "Add a tool" }));
  await user.click(await screen.findByRole("option", { name: "Send an email" }));
  const row = await screen.findByTestId("agent-tool");
  // On by default for a tool that acts.
  expect(within(row).getByLabelText("Ask before running")).toBeChecked();
  await user.click(within(row).getByLabelText("Ask before running"));
  expect(within(row).getByText("Runs without asking")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(fake.agents[0].tools).toHaveLength(1));
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")[0].body).toEqual({
    tools: [{ tool_id: "email.send", schema_version: 2, approval_off: true, safe_after_untrusted: false }],
  });
});

test("versions_tab_lists_versions_and_opens_one", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("tab", { name: "Versions" }));
  const table = await screen.findByRole("table", { name: "Versions" });
  expect(within(table).getByText("Version 1")).toBeVisible();
  // Published by the signed-in person, named.
  expect(within(table).getByText("Ana Pérez")).toBeVisible();
  await user.click(within(table).getByRole("button", { name: "View version 1" }));
  expect(await screen.findByRole("region", { name: "Version 1" })).toHaveTextContent("model-1");
});

test("newer_child_versions_are_reported_not_applied", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Parent");
  fake.newerChildAgents.set(agent.id, [{ agent_id: "agt_child", pinned: 1, newer: 3 }]);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  const notice = await screen.findByRole("status", { name: "Newer versions are available" });
  expect(notice).toHaveTextContent("uses version 1; version 3 is published");
  expect(notice).toHaveTextContent("Nothing changes until you publish this agent again.");
});

// The lease ends two real seconds after the test starts, so this test cannot be faster than that: it is
// given room for a loaded run to add its own time on top, rather than the 5 s default.
test("a_free_draft_is_offered_with_edit_and_never_taken_unasked", { timeout: 15_000 }, async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  // Renewed 118 s ago: its 120 s lease ends in two seconds, and nobody renews it (a closed tab).
  fake.plantLock(agent.id, "usr_2", 118_000);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByText(/Bruno Díaz is editing/);
  // No save happened, so every conditional poll answers 304: the lease's end is what frees it.
  expect(await screen.findByText("Nobody is editing this draft now. Choose Edit to make changes.", {}, { timeout: 12_000 })).toBeVisible();
  const acquiresBefore = fake.lockCalls.acquire;
  await new Promise((r) => setTimeout(r, 200));
  // Several polls later it is still not taken: only the person's choice takes it.
  expect(fake.lockCalls.acquire).toBe(acquiresBefore);
  expect(fake.agentLocks.get(agent.id)?.holder).toBe("usr_2");
  expect(instructions()).toHaveAttribute("readonly");
  await userEvent.setup().click(screen.getByRole("button", { name: "Edit" }));
  expect(await screen.findByText(/You're editing this draft/)).toBeVisible();
  expect(fake.agentLocks.get(agent.id)?.holder).toBe(fake.me.user_id);
});

test("a_lock_granted_after_the_profile_closed_is_released", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  let grant: (r: Response) => void = () => undefined;
  fake.on("POST", `/v1/agents/${agent.id}/lock`, () => new Promise<Response>((resolve) => (grant = resolve)));
  const { unmount } = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await userEvent.setup().click(await screen.findByRole("button", { name: "Edit" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/lock`, "POST")).toHaveLength(1));
  unmount();
  // The service grants it after the profile has gone.
  const lock = fake.plantLock(agent.id, fake.me.user_id);
  grant(new Response(JSON.stringify(lock), { status: 200, headers: { "content-type": "application/json" } }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/lock`, "DELETE")).toHaveLength(1));
  expect(fake.agentLocks.has(agent.id)).toBe(false);
});

test("a_profile_closed_while_edit_reads_the_draft_gives_the_lock_back", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  // No viewer polls in the way: the only read after Edit is its own fresh read.
  const { unmount } = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} lockPollMs={60_000} />);
  await screen.findByRole("button", { name: "Edit" });
  // The lock is granted; the fresh read after it hangs until the profile has gone.
  let answer: () => void = () => undefined;
  fake.on("GET", `/v1/agents/${agent.id}`, (req) => new Promise<Response>((resolve) => (answer = () => resolve(fake.answerUnheld(req)))));
  await userEvent.setup().click(screen.getByRole("button", { name: "Edit" }));
  await waitFor(() => expect(fake.agentLocks.get(agent.id)?.holder).toBe(fake.me.user_id));
  unmount();
  answer();
  await waitFor(() => expect(fake.agentLocks.has(agent.id)).toBe(false));
});

test("unsaved_changes_are_discarded_and_said_so_when_the_lock_is_lost", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();
  await userEvent.setup().type(instructions(), "Half typed");
  // An admin takes it over behind the screen.
  fake.plantLock(agent.id, "usr_2");
  expect(await screen.findByText("Someone else took over editing, so your unsaved changes were discarded.")).toBeVisible();
  expect(instructions()).toHaveValue("");
  expect(fake.agents[0].prompt).toBe("");
  // Taking it back starts from the draft as it stands, not from what was typed before the loss.
  await userEvent.setup().click(screen.getByRole("button", { name: "Take over editing" }));
  await screen.findByText(/You're editing this draft/);
  expect(instructions()).toHaveValue("");
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
});

test("actions_follow_the_role_and_delete_is_hidden_while_someone_else_edits", async () => {
  const fake = new FakeApi();
  seed(fake);
  const published = fake.publishAgent({ name: "Triage bot" });
  fake.me.role = "viewer";
  const first = await renderSignedIn(fake, () => <AgentProfile agentId={published.id} {...FAST} />);
  await screen.findByRole("heading", { name: "Triage bot" });
  // A viewer's role allows none of them: there is no ⋯ menu at all.
  expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
  first.unmount();

  fake.me.role = "builder";
  provideQueryClient(fake, createQueryClient());
  const second = await renderSignedIn(fake, () => <AgentProfile agentId={published.id} {...FAST} />);
  await screen.findByRole("heading", { name: "Triage bot" });
  expect(await menuActions(userEvent.setup())).toEqual(expect.arrayContaining(["Unpublish", "Copy", "Delete"]));
  second.unmount();

  // A draft somebody else holds: no Delete.
  const locked = fake.draftAgent("Invoice reader");
  fake.plantLock(locked.id, "usr_2");
  provideQueryClient(fake, createQueryClient());
  await renderSignedIn(fake, () => <AgentProfile agentId={locked.id} {...FAST} />);
  await screen.findByText(/Bruno Díaz is editing/);
  expect(await menuActions(userEvent.setup())).not.toContain("Delete");
});

test("conversation_memory_is_offered_and_saved_on_an_engine_that_declares_it", async () => {
  const fake = new FakeApi();
  seed(fake);
  // The draft's engine is minimal 0.4.0, whose descriptor lists `memory.conversation` as the real
  // one does. `listEngines` is served now, so the setting it vouches for is offered (oaf-ui#58).
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await startEditing();
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  await user.click(await screen.findByLabelText("Remember earlier turns of a conversation"));
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")).toHaveLength(1));
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")[0].body).toEqual({
    memory: { conversation: true, notes: false, notes_scope: "agent" },
  });
});

test("a_memory_setting_the_engine_does_not_declare_is_not_offered", async () => {
  const fake = new FakeApi();
  seed(fake);
  // An engine declaring neither: publish would refuse both with `agent.setting_unsupported`, so
  // neither is a disabled control — it is not there.
  fake.engines[1].supported_settings = [];
  const agent = fake.draftAgent("Open draft");
  agent.engine = { engine_id: "plain", version: "1.0.0" };
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await startEditing();
  await openSection(userEvent.setup(), "AI & Tools");
  await screen.findByRole("heading", { name: "Engine" });
  // The absence means something only once the descriptor has actually been read: a read in flight
  // looks exactly like an engine that excludes the setting.
  await waitFor(() => expect(fake.requests.some((r) => r.path === "/v1/engines")).toBe(true));
  expect(screen.queryByLabelText("Remember earlier turns of a conversation")).toBeNull();
  expect(screen.queryByLabelText("Let it keep notes for later runs")).toBeNull();
});

test("notes_memory_needs_memory_notes_on_the_descriptor_and_carries_its_scope", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await startEditing();
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  // minimal 0.4.0 lists `memory.conversation` and NOT `memory.notes`, which is exactly the real
  // engine's own declaration — so notes is absent while conversation memory is offered.
  expect(await screen.findByLabelText("Remember earlier turns of a conversation")).toBeVisible();
  expect(screen.queryByLabelText("Let it keep notes for later runs")).toBeNull();
});

test("notes_memory_is_set_with_its_scope_once_the_engine_declares_it", async () => {
  const fake = new FakeApi();
  seed(fake);
  fake.engines[0].supported_settings = [...fake.engines[0].supported_settings, "memory.notes"];
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await startEditing();
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  await user.click(await screen.findByLabelText("Let it keep notes for later runs"));
  // The scope appears with the switch and goes with the save.
  await user.click(await screen.findByLabelText("Who the notes belong to"));
  await user.click(await screen.findByRole("option", { name: "One conversation: notes stay in the thread that saved them" }));
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")).toHaveLength(1));
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")[0].body).toEqual({
    memory: { conversation: false, notes: true, notes_scope: "thread" },
  });
});

test("a_summary_only_agent_cannot_also_remember_a_conversation_and_the_save_says_so", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await startEditing();
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  await user.click(await screen.findByLabelText("Remember earlier turns of a conversation"));
  await user.click(screen.getByLabelText("Keep only a summary of each run"));
  // `publishAgent` refuses the pair (S30-1), so the save is held and not merely warned about.
  expect(await screen.findByText(/can't remember a conversation/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  // Dropping either one releases it.
  await user.click(screen.getByLabelText("Keep only a summary of each run"));
  await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());
});

// --- model settings on a draft (oaf-ui#52) -----------------------------------------------------

function onModel(fake: FakeApi) {
  const provider = fake.addProvider({ kind: "anthropic", name: "Anthropic", status: "ok" });
  fake.modelDefaults.new_agent_model = { provider_id: provider.id, model_name: "model-1" };
}

test("creativity_and_max_tokens_are_set_on_a_draft_and_saved", async () => {
  const fake = new FakeApi();
  seed(fake);
  onModel(fake);
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await startEditing();
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  const creativity = await screen.findByLabelText("Creativity");
  const save = screen.getByRole("button", { name: "Save changes" });

  // Out of range: said so, and not saved.
  await fillIn(user, creativity, "2");
  expect(await screen.findByText("Enter a number from 0 to 1.")).toBeVisible();
  expect(save).toBeDisabled();

  await user.clear(creativity);
  await fillIn(user, creativity, "0.3");
  await fillIn(user, screen.getByLabelText("Longest answer (tokens)"), "2000");
  await user.click(save);
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")).toHaveLength(1));
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")[0].body).toEqual({ creativity: 0.3, max_tokens: 2000 });
});

/**
 * Opens AI & Tools once both reads the reasoning rule depends on have answered, so a test that the
 * field is absent cannot pass merely because a read was still in flight: the engine (the
 * Configuration tab's repository checkout appears only once `listEngines` has answered with an
 * engine declaring `git`, and the AI tab reads the same cached answer) and the model (Creativity
 * appears only once its catalogue entry is known).
 */
async function openAiTab(fake: FakeApi, agentId: string) {
  await renderSignedIn(fake, () => <AgentProfile agentId={agentId} {...CALM} />);
  await startEditing();
  await screen.findByRole("heading", { name: "Repository checkout" });
  await openSection(userEvent.setup(), "AI & Tools");
  await screen.findByLabelText("Creativity");
}

test("reasoning_strategy_is_not_offered_when_the_engine_does_not_declare_it", async () => {
  const fake = new FakeApi();
  seed(fake);
  onModel(fake);
  fake.reasoningModes.set("model-1", ["low", "high"]);
  const agent = fake.draftAgent("Open draft");
  // The draft's engine (minimal 0.4.0) declares no `reasoning_strategy`, as the real one does not,
  // so publish would refuse it: the model's modes alone do not make it offered.
  await openAiTab(fake, agent.id);
  expect(screen.queryByLabelText("Reasoning strategy")).toBeNull();
});

test("reasoning_strategy_is_not_offered_when_the_model_has_no_modes", async () => {
  const fake = new FakeApi();
  seed(fake);
  onModel(fake);
  fake.engines[0].supported_settings = [...fake.engines[0].supported_settings, "reasoning_strategy"];
  const agent = fake.draftAgent("Open draft");
  await openAiTab(fake, agent.id);
  expect(screen.queryByLabelText("Reasoning strategy")).toBeNull();
});

test("reasoning_strategy_is_offered_and_saved_when_the_engine_and_the_model_support_it", async () => {
  const fake = new FakeApi();
  seed(fake);
  onModel(fake);
  fake.reasoningModes.set("model-1", ["low", "high"]);
  fake.engines[0].supported_settings = [...fake.engines[0].supported_settings, "reasoning_strategy"];
  const agent = fake.draftAgent("Open draft");
  await openAiTab(fake, agent.id);
  const user = userEvent.setup();
  await user.click(screen.getByLabelText("Reasoning strategy"));
  await user.click(await screen.findByRole("option", { name: "high" }));
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")).toHaveLength(1));
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")[0].body).toEqual({ reasoning_strategy: "high" });
});

test("a_held_reasoning_strategy_the_engine_does_not_declare_can_be_cleared_but_not_changed", async () => {
  const fake = new FakeApi();
  seed(fake);
  onModel(fake);
  fake.reasoningModes.set("model-1", ["low", "high"]);
  const agent = fake.draftAgent("Open draft");
  agent.reasoning_strategy = "low";
  await openAiTab(fake, agent.id);
  const user = userEvent.setup();
  await user.click(screen.getByLabelText("Reasoning strategy"));
  // Only the held value and "none": not the model's other mode, which publish would refuse here.
  expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["Model default", "low"]);
  await user.click(screen.getByRole("option", { name: "Model default" }));
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")).toHaveLength(1));
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")[0].body).toEqual({ reasoning_strategy: null });
});

test("switching_to_a_model_without_the_mode_and_back_keeps_the_stored_reasoning_strategy", async () => {
  const fake = new FakeApi();
  seed(fake);
  onModel(fake);
  fake.reasoningModes.set("model-1", ["low", "high"]);
  fake.engines[0].supported_settings = [...fake.engines[0].supported_settings, "reasoning_strategy"];
  const agent = fake.draftAgent("Open draft");
  agent.reasoning_strategy = "low";
  await openAiTab(fake, agent.id);
  const user = userEvent.setup();
  const pick = async (name: string) => {
    await user.click(screen.getByRole("combobox", { name: "Model" }));
    await user.click(await screen.findByRole("option", { name }));
  };
  // model-2 has no reasoning modes: the strategy goes with the switch.
  await pick("model-2");
  await waitFor(() => expect(screen.queryByLabelText("Reasoning strategy")).toBeNull());
  // Back to model-1: the stored "low" returns, so nothing about reasoning is sent.
  await pick("model-1");
  expect(await screen.findByLabelText("Reasoning strategy")).toHaveTextContent("low");
  // Another edit is saved, and reasoning is not part of it.
  await fillIn(user, screen.getByLabelText("Creativity"), "0.3");
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")).toHaveLength(1));
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")[0].body).toEqual({ creativity: 0.3 });
});
