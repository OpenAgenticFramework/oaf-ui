// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The sites an agent may reach** (`allowed_hosts`, oaf-ui#11), over `FakeApi`: a draft's own list,
 * a published version's frozen one, and both of them empty and not.
 *
 * Each editing test asserts on the **body `updateAgentDraft` was sent**: the field was shown
 * read-only off a published version and sent by nothing, which is the defect this ticket is about.
 * Since slice C3b the draft saves itself (autosave): a test waits for "All changes saved" and reads
 * what was written.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, allSaved, fillIn, openSection, savedChange } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

// The lock keeps its own timers: none of this file is about the lock, and one renewed every 40 ms adds
// a request and a render of the whole profile each time, which a full suite's load turns into timeouts.
const FAST = { pollMs: 5, ...AUTOSAVE };

const saves = (fake: FakeApi, agentId: string) => fake.requestsTo(`/v1/agents/${agentId}`, "PATCH");

/** Opens a draft on its Edit tab; the first change takes the lock and autosave writes it. */
async function openDraft(fake: FakeApi, hosts: string[] = []) {
  const agent = fake.draftAgent("Page reader");
  agent.allowed_hosts = hosts;
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Page reader" });
  return agent;
}

async function openAiTab(user: ReturnType<typeof userEvent.setup>) {
  await openSection(user, "AI & Tools");
  await screen.findByRole("heading", { name: "Where and how it runs" });
}

/** What autosave wrote since the `from`th write, merged, once everything is saved. */
async function saved(fake: FakeApi, agentId: string, from = 0) {
  await waitFor(() => expect(saves(fake, agentId).length).toBeGreaterThan(from));
  await allSaved();
  return Object.assign({}, ...saves(fake, agentId).slice(from).map((r) => r.body as Record<string, unknown>));
}

/** Autosave holding a change the screen refuses: nothing is written, and the head says so. */
async function notSaved() {
  await waitFor(() => expect(screen.getByTestId("save-state")).toHaveAttribute("data-state", "invalid"));
}

const shownHosts = () => screen.queryAllByTestId("allowed-host").map((row) => row.textContent?.replace(/Remove.*/, "").trim());

async function add(user: ReturnType<typeof userEvent.setup>, host: string) {
  await fillIn(user, screen.getByLabelText("Add a site it may reach"), host);
  await user.click(screen.getByRole("button", { name: "Add" }));
}

test("a_draft_with_no_hosts_says_it_reaches_nothing_and_takes_the_hosts_it_is_given", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  await openAiTab(user);

  // The state the ticket was filed about: an agent built to fetch a page, with nowhere to fetch from.
  expect(screen.getByText("No sites: its tools cannot fetch anything.")).toBeVisible();

  await add(user, "api.example.com");
  await add(user, "files.example.com");
  expect(shownHosts()).toEqual(["api.example.com", "files.example.com"]);
  expect(screen.queryByText("No sites: its tools cannot fetch anything.")).toBeNull();
  await allSaved();
  expect(savedChange(fake, agent.id)).toEqual({ allowed_hosts: ["api.example.com", "files.example.com"] });
});

test("a_draft_shows_the_hosts_it_holds_and_an_emptied_list_is_sent_as_reaching_nothing", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake, ["api.example.com", "files.example.net"]);
  await openAiTab(user);

  expect(shownHosts()).toEqual(["api.example.com", "files.example.net"]);
  await user.click(screen.getByRole("button", { name: "Remove api.example.com" }));
  expect(await saved(fake, agent.id)).toEqual({ allowed_hosts: ["files.example.net"] });

  // Taking the last one away is a change of its own: `[]` is "it reaches nothing", not "leave it".
  const written = saves(fake, agent.id).length;
  await user.click(screen.getByRole("button", { name: "Remove files.example.net" }));
  expect(await saved(fake, agent.id, written)).toEqual({ allowed_hosts: [] });
  expect(screen.getByText("No sites: its tools cannot fetch anything.")).toBeVisible();
});

test("a_web_address_or_a_host_already_on_the_list_is_refused_as_it_is_typed", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake, ["api.example.com"]);
  await openAiTab(user);

  const field = screen.getByLabelText("Add a site it may reach");
  await fillIn(user, field, "https://api.example.net/v1");
  expect(screen.getByText("Enter a full host name such as api.example.com, with no https://, path, port or *.")).toBeVisible();
  // Add is never greyed out (feedback states, 7a): pressed, it adds nothing, and the message says why.
  await user.click(screen.getByRole("button", { name: "Add" }));
  // Nothing was added, so nothing is saved either.
  expect(shownHosts()).toEqual(["api.example.com"]);
  expect(saves(fake, agent.id)).toHaveLength(0);

  // The service takes no wildcard, so one is not offered to it.
  await user.clear(field);
  await fillIn(user, field, "*.example.net");
  await user.click(screen.getByRole("button", { name: "Add" }));
  expect(shownHosts()).toEqual(["api.example.com"]);

  await user.clear(field);
  // Host names are case-insensitive, so this is the host the list already holds.
  await fillIn(user, field, "API.example.com");
  expect(screen.getByText("api.example.com is already on the list.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Add" }));
  expect(shownHosts()).toEqual(["api.example.com"]);
  expect(saves(fake, agent.id)).toHaveLength(0);
});

test("a_published_agent_shows_the_hosts_its_version_froze_read_only", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.publishAgent({ name: "Page reader" });
  fake.agentVersions.get(agent.id)![0].definition.allowed_hosts = ["api.example.com", "files.example.org"];
  // The frozen version is what shows while the draft cannot be typed in: here, while someone else holds it.
  fake.plantLock(agent.id, "usr_2");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openAiTab(user);

  expect(await screen.findByText("api.example.com, files.example.org")).toBeVisible();
  // Frozen, so there is nothing to press: the editor belongs to the draft of its next version.
  expect(screen.queryByLabelText("Add a site it may reach")).toBeNull();
  expect(screen.queryByRole("button", { name: "Remove api.example.com" })).toBeNull();
});

test("a_published_version_that_froze_no_hosts_says_none", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.publishAgent({ name: "Page reader" });
  // The frozen version is what shows while the draft cannot be typed in: here, while someone else holds it.
  fake.plantLock(agent.id, "usr_2");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openAiTab(user);

  const row = (await screen.findByText("Sites it may reach")).closest("div")!;
  expect(within(row).getByText("None")).toBeVisible();
});

test("a_published_agents_next_version_shows_the_drafts_hosts_and_edits_them", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.publishAgent({ name: "Page reader" });
  // The live version froze none; the draft of its next version has one.
  agent.allowed_hosts = ["api.example.com"];
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByTestId("unpublished-changes");
  await openAiTab(user);

  // The draft's list, not the live version's: a published agent's hosts are read from its draft
  // exactly when that draft is what Publish would make live.
  expect(shownHosts()).toEqual(["api.example.com"]);

  // Editable in place, with no Edit to press first (slice C3b): the change goes to the next version's draft.
  await add(user, "files.example.net");
  expect(await saved(fake, agent.id)).toEqual({ allowed_hosts: ["api.example.com", "files.example.net"] });
});

test("the_hosts_are_read_only_while_somebody_else_holds_the_draft", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.draftAgent("Page reader");
  agent.allowed_hosts = ["api.example.com"];
  fake.plantLock(agent.id, "usr_2");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByText(/is editing/);
  await openAiTab(user);

  expect(shownHosts()).toEqual(["api.example.com"]);
  expect(screen.queryByLabelText("Add a site it may reach")).toBeNull();
  expect(screen.queryByRole("button", { name: "Remove api.example.com" })).toBeNull();
});

test("a_stored_host_this_screen_would_not_save_is_named_and_holds_only_a_changed_list", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  // Written by something other than this screen: the API takes any string of 1 to 253 characters.
  const agent = await openDraft(fake, ["https://old.example.com"]);
  await openAiTab(user);

  expect(screen.getByText("https://old.example.com is not a host name this screen can save. Remove it to save your changes.")).toBeVisible();

  // An untouched list is not sent at all, so one odd entry cannot hold every other save.
  await openSection(user, "Configuration");
  await fillIn(user, screen.getByLabelText("Purpose"), "Read a page.");
  expect(await saved(fake, agent.id)).toEqual({ purpose: "Read a page." });

  // Changing the list while it still holds that entry does hold the save, and says why.
  const written = saves(fake, agent.id).length;
  await openAiTab(user);
  await add(user, "api.example.com");
  await notSaved();
  expect(saves(fake, agent.id)).toHaveLength(written);
  await user.click(screen.getByRole("button", { name: "Remove https://old.example.com" }));
  expect(await saved(fake, agent.id, written)).toEqual({ allowed_hosts: ["api.example.com"] });
});

test("a_host_the_stored_list_holds_twice_is_named_too_so_the_gate_is_never_silent", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  // `allowedHostsValid` refuses a repeated host, so the control has to say which one it is.
  const agent = await openDraft(fake, ["api.example.com", "api.example.com"]);
  await openAiTab(user);

  expect(screen.getByText("api.example.com is on the list twice. Remove one of them to save your changes.")).toBeVisible();
  // Removing one leaves the other, so the agent still reaches the host.
  await user.click(screen.getAllByRole("button", { name: "Remove api.example.com" })[0]);
  expect(await saved(fake, agent.id)).toEqual({ allowed_hosts: ["api.example.com"] });
});

test("the_refusal_of_a_host_says_where_the_operator_sets_the_list", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  await openAiTab(user);
  // What the service answers when a host is not one it will take -- including the assistant's own
  // write, which may not widen a published agent's hosts. The message names the screen a person
  // sets them on, as `agent.memory_off` names Configuration.
  fake.failNext("PATCH", `/v1/agents/${agent.id}`, 422, "agent.allowed_host_invalid");

  await add(user, "api.example.com");
  await waitFor(() => expect(screen.getByTestId("save-state")).toHaveAttribute("data-state", "error"));
  expect(screen.getByTestId("save-error")).toHaveTextContent(
    'One of the sites it may reach is not allowed. Set the list yourself on the agent\'s draft, under AI & Tools in "Where and how it runs", then publish a new version.',
  );
});
