// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The profile's edit lock, draft saves and lifecycle actions (oaf-ui#14) over `FakeApi`, at fast
 * lock and poll intervals: the same code the screen runs at 30 s and 2.5 s. Since slice C3b the page
 * autosaves: there is no Edit, Save or Done; the first change takes the lock, a pause writes it, and a
 * quiet while gives the lock back.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { createQueryClient } from "../../api/react";
import { provideQueryClient, renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, allSaved, chooseAction, menuActions, publishAndConfirm, openSection, fillIn, savedChange } from "./agentPageTest";
import { controlledLockIdle, NEVER_IDLE_MS } from "./lockIdleTest";

afterEach(() => window.history.pushState(null, "", "/"));

/** For a test about the lock itself: it is renewed and polled at the pace of a test, not of a minute. */
const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5, ...AUTOSAVE };
/**
 * For every other test: the lock keeps its own timers. A lock renewed every 40 ms adds a request and a
 * render of the whole profile each time, which under a full suite's load took these tests past 5 s.
 */
const CALM = { pollMs: 5, ...AUTOSAVE };

function seed(fake: FakeApi) {
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  fake.tools.push(
    { tool_id: "web.fetch", name: "Fetch a web page", description: "", effect: "read", source: "builtin", schema_version: 1, connection_kind: null, general: false },
    { tool_id: "email.send", name: "Send an email", description: "", effect: "write_act", source: "builtin", schema_version: 2, connection_kind: null, general: false },
  );
}

const instructions = () => screen.getByLabelText("Instructions") as HTMLTextAreaElement;

/** The PATCH bodies sent for the agent, in order. */
const patches = (fake: FakeApi, agentId: string) => fake.requestsTo(`/v1/agents/${agentId}`, "PATCH").map((r) => r.body);

/** Opening a draft takes no lock (oaf-ui#112): the person's first change does, and then it is theirs. */
async function takeTheLock(fake: FakeApi, agentId: string) {
  await openSection(userEvent.setup(), "Configuration");
  await fillIn(userEvent.setup(), await screen.findByLabelText("Instructions"), "Mine now.");
  await waitFor(() => expect(fake.agentLocks.get(agentId)?.holder).toBe(fake.me.user_id));
  await allSaved();
}

test("second_editor_sees_ana_is_editing_and_live_updates", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  fake.plantLock(agent.id, "usr_2");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");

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
  await openSection(userEvent.setup(), "Configuration");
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

test("opening_a_draft_takes_no_lock_the_first_change_takes_it_and_a_quiet_while_gives_it_back", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  const idle = controlledLockIdle((lockIdleMs) => <AgentProfile agentId={agent.id} {...FAST} lockIdleMs={lockIdleMs} />);
  const { unmount } = await renderSignedIn(fake, idle.ui);
  await openSection(userEvent.setup(), "Configuration");
  // Viewing: current, and nothing taken, however long it stays open (oaf-ui#112: the assistant's own
  // lock call failed while the person only watched the builder). No Edit, Save or Done to choose.
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  for (const gone of [/^Edit$/, /^Save changes$/, /^Done$/]) expect(screen.queryByRole("button", { name: gone })).toBeNull();
  await new Promise((r) => setTimeout(r, 150));
  expect(fake.requestsTo(`/v1/agents/${agent.id}/lock`, "POST")).toHaveLength(0);
  expect(fake.agentLocks.has(agent.id)).toBe(false);
  // Somebody else (the assistant) writes it while it is viewed: it shows without a reload.
  fake.saveAsHolder(agent.id, { prompt: "Written while viewed." });
  await waitFor(() => expect(instructions()).toHaveValue("Written while viewed."));

  // The first change takes it, the pause writes it, and it is renewed while held.
  const user = userEvent.setup();
  await fillIn(user, instructions(), "Written by me.");
  await waitFor(() => expect(fake.lockCalls.acquire).toBe(1));
  await allSaved();
  expect(fake.agents[0].prompt).toBe("Written by me.");
  expect(fake.lockCalls.acquire).toBe(1);

  // Nothing left to save: a quiet while gives it back, and the field stays open for the next change.
  idle.setIdle(80);
  await waitFor(() => expect(fake.agentLocks.has(agent.id)).toBe(false));
  expect(fake.lockCalls.release).toBe(1);
  expect(instructions()).not.toHaveAttribute("readonly");

  // The next change takes it again; leaving gives it back too.
  idle.setIdle(NEVER_IDLE_MS);
  await fillIn(user, instructions(), "Written again.");
  await waitFor(() => expect(fake.lockCalls.acquire).toBe(2));
  await allSaved();
  unmount();
  await waitFor(() => expect(fake.agentLocks.has(agent.id)).toBe(false));
  expect(fake.agents[0].prompt).toBe("Written again.");
}, 15_000);
test("a_lock_lost_on_renewal_turns_the_profile_read_only", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await takeTheLock(fake, agent.id);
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
  await openSection(userEvent.setup(), "Configuration");
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Take over editing" }));
  await waitFor(() => expect(fake.agentLocks.get(agent.id)?.holder).toBe(fake.me.user_id));
  await waitFor(() => expect(instructions()).not.toHaveAttribute("readonly"));
  expect(fake.requestsTo(`/v1/agents/${agent.id}/lock/takeover`, "POST")).toHaveLength(1);
});

test("a_save_sends_only_what_changed_with_the_revision_it_was_read_at", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  // A pause long enough that only leaving the field writes it.
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} autosaveMs={60_000} />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  const user = userEvent.setup();
  const before = fake.agentRevisions.get(agent.id);
  await fillIn(user, instructions(), "Answer briefly.");
  await waitFor(() => expect(fake.agentLocks.get(agent.id)?.holder).toBe(fake.me.user_id));
  // Publishing waits for the save, and says so (aria-disabled with its reason, feedback states 7a).
  expect(screen.getByRole("button", { name: "Publish" })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText("Wait until your changes are saved.")).toBeVisible();
  await user.click(screen.getByLabelText("Guidelines"));
  await allSaved();
  expect(fake.agents[0].prompt).toBe("Answer briefly.");
  const sent = fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH");
  expect(sent).toHaveLength(1);
  expect(sent[0].body).toEqual({ prompt: "Answer briefly." });
  expect(sent[0].headers.get("if-match")).toBe(before);

  // Publish names the revision the save answered with.
  await publishAndConfirm(user);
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
  await screen.findByRole("button", { name: "Publish" });
  const step = await publishAndConfirm(userEvent.setup());
  // The refusal is said in the step, which stays open.
  expect(await within(step).findByRole("alert")).toHaveTextContent("The chosen model cannot do what this agent asks of it.");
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
  // Open for the next version, and no lock is asked for until a change is made.
  expect(instructions()).not.toHaveAttribute("readonly");
  expect(screen.getByTestId("autosave-hint")).toHaveTextContent("Changes save on their own as the next version");
  expect(fake.requestsTo(`/v1/agents/${agent.id}/lock`)).toHaveLength(0);

  // Stop, cancelling running runs: a draft again, and editable once its lock is taken.
  await chooseAction(user, "Unpublish");
  const dialog = await screen.findByRole("dialog", { name: "Unpublish Triage bot?" });
  await user.click(within(dialog).getByLabelText("Also cancel runs in progress"));
  await user.click(within(dialog).getByRole("button", { name: "Unpublish" }));
  await waitFor(() => expect(fake.lastStop).toEqual({ agentId: agent.id, cancelRunning: true }));
  await takeTheLock(fake, agent.id);
  expect(savedChange(fake, agent.id)).toEqual({ prompt: "Mine now." });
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

test("a draft never published is discarded, its dialog naming what is lost, and goes Home", async () => {
  const fake = new FakeApi();
  seed(fake);
  const draft = fake.draftAgent("Email replies");
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...CALM} />);
  const user = userEvent.setup();
  await waitFor(async () => expect(await menuActions(user)).toContain("Discard draft"));
  expect(await menuActions(user)).not.toContain("Delete");
  await chooseAction(user, "Discard draft");
  const dialog = await screen.findByRole("dialog", { name: "Discard Email replies?" });
  expect(within(dialog).getByText("You lose the agent Email replies and everything set in it so far. This can't be undone.")).toBeVisible();
  await user.click(within(dialog).getByRole("button", { name: "Discard" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${draft.id}`, "DELETE")).toHaveLength(1));
  // Home, as from the builder: where the draft was listed, read again so it is gone from there too.
  await waitFor(() => expect(window.location.pathname).toBe("/"));
});

test("a stopped agent, which was published, is deleted with its versions, never discarded as a draft", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.publishAgent({ name: "Triage bot" });
  Object.assign(agent, { state: "draft", current_version: null, first_published_at: "2026-12-01T00:00:00Z", last_live_version: 1 });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  const user = userEvent.setup();
  await waitFor(async () => expect(await menuActions(user)).toContain("Delete"));
  expect(await menuActions(user)).not.toContain("Discard draft");
  await chooseAction(user, "Delete");
  const dialog = await screen.findByRole("dialog", { name: "Delete Triage bot?" });
  expect(dialog).not.toHaveTextContent("everything set in it so far");
  await user.click(within(dialog).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(window.location.pathname).toBe("/agents"));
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
  // Plain to see: this tool acts without asking, even after untrusted input.
  expect(rows[0]).toHaveTextContent("Send an email");
  expect(within(rows[0]).getByText("Runs without asking")).toBeVisible();
  // The badge, and the switch's own label beside it.
  expect(within(rows[0]).getAllByText("Safe after untrusted input")).toHaveLength(2);
  expect(within(rows[0]).getByLabelText("Safe after untrusted input")).toBeChecked();
  expect(within(rows[0]).getByLabelText("Ask before running")).not.toBeChecked();
  // Nothing was taken or written by looking.
  expect(fake.requestsTo(`/v1/agents/${agent.id}/lock`, "POST")).toHaveLength(0);
  // A read tool is never asked about, so it has no approval switch and no warning.
  expect(within(rows[1]).queryByLabelText("Ask before running")).toBeNull();
  expect(within(rows[1]).queryByText("Runs without asking")).toBeNull();
});

test("the_assistants_own_tools_are_not_offered", async () => {
  const fake = new FakeApi();
  seed(fake);
  fake.tools.push({ ...fake.tools[0], tool_id: "agents.list", name: "List agents", assistant_only: true });
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  await user.click(await screen.findByRole("combobox", { name: "Add a tool" }));
  expect(await screen.findByRole("option", { name: "Send an email" })).toBeVisible();
  expect(screen.queryByRole("option", { name: "List agents" })).toBeNull();
});

test("tools_are_added_and_their_switches_saved", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  await user.click(await screen.findByRole("combobox", { name: "Add a tool" }));
  await user.click(await screen.findByRole("option", { name: "Send an email" }));
  const row = await screen.findByTestId("agent-tool");
  // On by default for a tool that acts.
  expect(within(row).getByLabelText("Ask before running")).toBeChecked();
  await user.click(within(row).getByLabelText("Ask before running"));
  expect(within(row).getByText("Runs without asking")).toBeVisible();
  // The add may still be in flight when the switch changes: the switch is written after it.
  await waitFor(() =>
    expect(savedChange(fake, agent.id)).toEqual({
      tools: [{ tool_id: "email.send", schema_version: 2, approval_off: true, safe_after_untrusted: false }],
    }),
  );
  await allSaved();
  expect(fake.agents[0].tools).toHaveLength(1);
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
test("a_free_draft_opens_for_typing_and_is_never_taken_unasked", { timeout: 15_000 }, async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  // Renewed 118 s ago: its 120 s lease ends in two seconds, and nobody renews it (a closed tab).
  fake.plantLock(agent.id, "usr_2", 118_000);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByText(/Bruno Díaz is editing/);
  expect(instructions()).toHaveAttribute("readonly");
  // No save happened, so every conditional poll answers 304: the lease's end is what frees it.
  await waitFor(() => expect(instructions()).not.toHaveAttribute("readonly"), { timeout: 12_000 });
  expect(screen.queryByText(/Bruno Díaz is editing/)).toBeNull();
  // No Edit to choose: the field is open, and the lock waits for the first change.
  expect(screen.queryByRole("button", { name: /^Edit$/ })).toBeNull();
  const acquiresBefore = fake.lockCalls.acquire;
  await new Promise((r) => setTimeout(r, 200));
  // Several polls later it is still not taken: only the person's change takes it.
  expect(fake.lockCalls.acquire).toBe(acquiresBefore);
  expect(fake.agentLocks.get(agent.id)?.holder).toBe("usr_2");
  await takeTheLock(fake, agent.id);
});

test("a_lock_granted_after_the_profile_closed_is_released", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  let grant: (r: Response) => void = () => undefined;
  fake.on("POST", `/v1/agents/${agent.id}/lock`, () => new Promise<Response>((resolve) => (grant = resolve)));
  const { unmount } = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await userEvent.setup().type(await screen.findByLabelText("Instructions"), "x");
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/lock`, "POST")).toHaveLength(1));
  unmount();
  // The service grants it after the profile has gone.
  const lock = fake.plantLock(agent.id, fake.me.user_id);
  grant(new Response(JSON.stringify(lock), { status: 200, headers: { "content-type": "application/json" } }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/lock`, "DELETE")).toHaveLength(1));
  expect(fake.agentLocks.has(agent.id)).toBe(false);
});

test("a_profile_closed_while_the_first_change_reads_the_draft_gives_the_lock_back", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  // No viewer polls in the way: the only read after taking the lock is its own fresh read.
  const { unmount } = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} lockPollMs={60_000} autosaveMs={60_000} />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByLabelText("Instructions");
  // The lock is granted; the fresh read after it hangs until the profile has gone.
  let answer: () => void = () => undefined;
  fake.on("GET", `/v1/agents/${agent.id}`, (req) => new Promise<Response>((resolve) => (answer = () => resolve(fake.answerUnheld(req)))));
  await userEvent.setup().type(instructions(), "x");
  await waitFor(() => expect(fake.agentLocks.get(agent.id)?.holder).toBe(fake.me.user_id));
  unmount();
  answer();
  await waitFor(() => expect(fake.agentLocks.has(agent.id)).toBe(false));
});

test("unsaved_changes_are_kept_and_said_so_when_the_lock_is_lost", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  // A pause long enough that the change is still unsaved when the lock goes.
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} autosaveMs={60_000} />);
  await openSection(userEvent.setup(), "Configuration");
  await userEvent.setup().type(await screen.findByLabelText("Instructions"), "Half typed");
  await waitFor(() => expect(fake.agentLocks.get(agent.id)?.holder).toBe(fake.me.user_id));
  // An admin takes it over behind the screen.
  fake.plantLock(agent.id, "usr_2");
  const kept = await screen.findByTestId("kept-edits");
  expect(kept).toHaveTextContent("Your latest changes were not saved");
  // Named once the holder is read.
  await waitFor(() => expect(screen.getByTestId("save-state")).toHaveTextContent("Not saved: Bruno Díaz is editing"));
  // Nothing was written over their work, and the field is read-only while they hold it.
  // (A write that raced the takeover is refused by the service, so nothing lands.)
  expect(fake.agents[0].prompt).toBe("");
  expect(instructions()).toHaveAttribute("readonly");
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
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  await user.click(await screen.findByLabelText("Remember earlier turns of a conversation"));
  await allSaved();
  expect(patches(fake, agent.id)).toEqual([{ memory: { conversation: true, notes: false, notes_scope: "agent" } }]);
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
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  await user.click(await screen.findByLabelText("Let it keep notes for later runs"));
  // The scope appears with the switch and goes with the save.
  await user.click(await screen.findByLabelText("Who the notes belong to"));
  await user.click(await screen.findByRole("option", { name: "One conversation: notes stay in the thread that saved them" }));
  await allSaved();
  expect(savedChange(fake, agent.id)).toEqual({ memory: { conversation: false, notes: true, notes_scope: "thread" } });
});

test("a_summary_only_agent_cannot_also_remember_a_conversation_and_the_save_says_so", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  await user.click(await screen.findByLabelText("Remember earlier turns of a conversation"));
  await user.click(screen.getByLabelText("Keep only a summary of each run"));
  // `publishAgent` refuses the pair (S30-1), so the save is held and not merely warned about.
  expect(await screen.findByText(/can't remember a conversation/)).toBeVisible();
  await waitFor(() => expect(screen.getByTestId("save-state")).toHaveTextContent("Not saved: fix the marked field"));
  const held = patches(fake, agent.id) as { summary_only?: boolean; memory?: { conversation: boolean } }[];
  expect(held.some((b) => b.summary_only === true)).toBe(false);
  // Dropping either one releases it.
  await user.click(screen.getByLabelText("Keep only a summary of each run"));
  await allSaved();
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
  const user = userEvent.setup();
  await openSection(user, "AI & Tools");
  const creativity = await screen.findByLabelText("Creativity");

  // Out of range: said so, and not saved.
  await fillIn(user, creativity, "2");
  expect(await screen.findByText("Enter a number from 0 to 1.")).toBeVisible();
  await waitFor(() => expect(screen.getByTestId("save-state")).toHaveTextContent("Not saved: fix the marked field"));
  expect((patches(fake, agent.id) as { creativity?: unknown }[]).some((b) => b.creativity === 2)).toBe(false);

  await fillIn(user, creativity, "0.3");
  await fillIn(user, screen.getByLabelText("Longest answer (tokens)"), "2000");
  await allSaved();
  expect(savedChange(fake, agent.id)).toEqual({ creativity: 0.3, max_tokens: 2000 });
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
  await openSection(userEvent.setup(), "Configuration");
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
  await allSaved();
  expect(patches(fake, agent.id)).toEqual([{ reasoning_strategy: "high" }]);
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
  await allSaved();
  expect(patches(fake, agent.id)).toEqual([{ reasoning_strategy: null }]);
});

test("switching_to_a_model_without_the_mode_writes_the_switch_and_clears_the_reasoning_strategy", async () => {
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
  // model-2 has no reasoning modes: the strategy goes with the switch, and autosave writes both
  // (before C3b an unsaved switch back to model-1 brought "low" back; now each choice is saved).
  await pick("model-2");
  await waitFor(() => expect(screen.queryByLabelText("Reasoning strategy")).toBeNull());
  await allSaved();
  expect(patches(fake, agent.id)).toEqual([{ model: { provider_id: "prv_1", model_name: "model-2" }, reasoning_strategy: null }]);
  // Back to model-1: the model is written, and the strategy stays cleared until chosen again.
  await pick("model-1");
  expect(await screen.findByLabelText("Reasoning strategy")).toHaveTextContent("Model default");
  await allSaved();
  expect(patches(fake, agent.id).at(-1)).toEqual({ model: { provider_id: "prv_1", model_name: "model-1" } });
  expect(fake.agents[0].reasoning_strategy).toBeNull();
});
