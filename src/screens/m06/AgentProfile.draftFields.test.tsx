// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The draft fields oaf-ui#58 added**, over `FakeApi`: the configuration a person writes, the
 * picture, the two other limits, the fallback models, the child agents and the run settings.
 *
 * Each test asserts on the **body `updateAgentDraft` was sent**, not merely that a control moved: a
 * field the screen edits and the save leaves out is exactly the defect this ticket was filed about.
 * Since slice C3b the draft saves itself (autosave, the first change taking the lock), so a test
 * waits for "All changes saved" and reads every write merged (`savedChange`).
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { createQueryClient } from "../../api/react";
import { AGENT_DIRECTORY_KEY } from "../../ds/avatar";
import { provideQueryClient, renderSignedIn } from "../harness";
import { READABLE_KEY } from "../m09/readable";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, allSaved, fillIn, openSection, savedChange } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

// The lock keeps its own timers: none of this file is about the lock, and one renewed every 40 ms adds
// a request and a render of the whole profile each time, which a full suite's load turns into timeouts.
const FAST = { pollMs: 5, ...AUTOSAVE };

/** Opens a draft on its Edit tab; the first change takes the lock and autosave writes it. */
async function openDraft(fake: FakeApi, name = "Open draft") {
  return open(fake, fake.draftAgent(name));
}

async function open(fake: FakeApi, agent: ReturnType<FakeApi["draftAgent"]>) {
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByRole("heading", { level: 1, name: agent.name });
  return agent;
}

const saves = (fake: FakeApi, agentId: string) => fake.requestsTo(`/v1/agents/${agentId}`, "PATCH");

/** What autosave wrote once everything is saved, every write merged. */
async function saved(fake: FakeApi, agentId: string) {
  await allSaved();
  return savedChange(fake, agentId);
}

/**
 * A limit the screen refuses is left out of the change (`draftChange` keeps only valid limits), so
 * nothing is written and the head never says "All changes saved": waits past autosave's pause to show it.
 */
async function neverWritten() {
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(screen.getByTestId("save-state")).not.toHaveAttribute("data-state", "saved");
}

/** Autosave holding a change the screen refuses: nothing is written, and the head says so. */
async function notSaved() {
  await waitFor(() => expect(screen.getByTestId("save-state")).toHaveAttribute("data-state", "invalid"));
}

async function openAiTab(user: ReturnType<typeof userEvent.setup>) {
  await openSection(user, "AI & Tools");
  await screen.findByRole("heading", { name: "Limits" });
}

// --- configuration ------------------------------------------------------------------------------

test("purpose_role_and_background_knowledge_are_written_and_cleared_from_the_profile", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);

  await fillIn(user, screen.getByLabelText("Purpose"), "Triage incoming invoices.");
  await fillIn(user, screen.getByLabelText("Role"), "A billing assistant.");
  await fillIn(user, screen.getByLabelText("Background knowledge"), "We invoice monthly.");
  expect(await saved(fake, agent.id)).toEqual({
    purpose: "Triage incoming invoices.",
    role: "A billing assistant.",
    background_knowledge: "We invoice monthly.",
  });

  // And emptying a written field clears it with null rather than saving an empty string.
  const before = saves(fake, agent.id).length;
  await user.clear(screen.getByLabelText("Purpose"));
  await waitFor(() => expect(saves(fake, agent.id).length).toBeGreaterThan(before));
  await allSaved();
  expect(saves(fake, agent.id).slice(before).map((r) => r.body)).toEqual([{ purpose: null }]);
});

test("specialisation_stays_read_only_because_the_draft_change_does_not_take_it", async () => {
  const fake = new FakeApi();
  const published = fake.publishAgent({ name: "Triage bot" });
  const version = fake.agentVersions.get(published.id)![0];
  version.definition.configuration.specialisation = "Billing";
  version.definition.configuration.purpose = "Frozen purpose";
  // The frozen version is what shows while the draft cannot be typed in: here, while someone else holds it.
  fake.plantLock(published.id, "usr_2");
  await renderSignedIn(fake, () => <AgentProfile agentId={published.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await openSection(userEvent.setup(), "Configuration");

  expect(await screen.findByText("Billing")).toBeVisible();
  // The purpose is a field now, so the version's copy of it is not shown a second time beside it.
  expect(screen.queryByText("Frozen purpose")).toBeNull();
  expect(screen.getByLabelText("Purpose")).toHaveAttribute("readonly");
});

test("a_picture_is_uploaded_under_the_agent_and_named_by_the_id_the_upload_answered", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);

  const png = new File(["\x89PNG face"], "face.png", { type: "image/png" });
  await user.upload(screen.getByTestId("agent-picture-input"), png);
  await screen.findByText(/face\.png is ready/);

  const created = fake.requestsTo("/v1/files", "POST");
  expect(created).toHaveLength(1);
  expect(created[0].body).toEqual({ owner: { kind: "agent", id: agent.id }, name: "face.png", content_type: "image/png", size: png.size });
  const fileId = [...fake.files.values()].find((f) => f.name === "face.png")!.id;
  // The bytes went through the signed link before the id was used.
  expect(fake.requests.some((r) => r.method === "PUT" && r.path === `/v1/files/${fileId}/content`)).toBe(true);
  expect(await saved(fake, agent.id)).toEqual({ avatar_file_id: fileId });
});

test("a_picture_change_marks_the_names_and_pictures_read_elsewhere_stale", async () => {
  // The runs list, the run page and a workflow's step read the agent's name and picture from their own
  // reads (`READABLE_KEY`, `AGENT_DIRECTORY_KEY`), each kept a minute: a saved change makes both stale.
  const fake = new FakeApi();
  const client = createQueryClient();
  provideQueryClient(fake, client);
  client.setQueryData(READABLE_KEY, []);
  client.setQueryData(AGENT_DIRECTORY_KEY, new Map());
  const user = userEvent.setup();
  const agent = fake.draftAgent("Open draft");
  agent.avatar_file_id = "fil_7";
  await open(fake, agent);
  expect(client.getQueryState(READABLE_KEY)?.isInvalidated).toBe(false);
  expect(client.getQueryState(AGENT_DIRECTORY_KEY)?.isInvalidated).toBe(false);
  const directoryReadAt = client.getQueryState(AGENT_DIRECTORY_KEY)!.dataUpdatedAt;

  await user.click(screen.getByRole("button", { name: "Remove the picture" }));
  expect(await saved(fake, agent.id)).toEqual({ avatar_file_id: null });
  await waitFor(() => expect(client.getQueryState(READABLE_KEY)?.isInvalidated).toBe(true));
  // The page's own diagram watches the directory, so it may already have been read again.
  await waitFor(() => {
    const directory = client.getQueryState(AGENT_DIRECTORY_KEY)!;
    expect(directory.isInvalidated || directory.dataUpdatedAt > directoryReadAt).toBe(true);
  });
});

test("a_saved_change_that_keeps_the_name_and_picture_leaves_the_reads_elsewhere_alone", async () => {
  // Those reads page through every agent and the page saves as the person types: only a new name or
  // picture is a reason to read them again.
  const fake = new FakeApi();
  const client = createQueryClient();
  provideQueryClient(fake, client);
  client.setQueryData(READABLE_KEY, []);
  client.setQueryData(AGENT_DIRECTORY_KEY, new Map());
  const user = userEvent.setup();
  const agent = await openDraft(fake);

  await fillIn(user, screen.getByLabelText("Purpose"), "Triage incoming invoices.");
  expect(await saved(fake, agent.id)).toMatchObject({ purpose: "Triage incoming invoices." });
  expect(client.getQueryState(READABLE_KEY)?.isInvalidated).toBe(false);
  expect(client.getQueryState(AGENT_DIRECTORY_KEY)?.isInvalidated).toBe(false);
});

test("a_picture_is_removed_by_clearing_the_field", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.draftAgent("Open draft");
  agent.avatar_file_id = "fil_7";
  await open(fake, agent);

  expect(screen.getByText("A picture is set.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Remove the picture" }));
  expect(screen.getByText("Picture removed. Its robot is back.")).toBeVisible();
  expect(await saved(fake, agent.id)).toEqual({ avatar_file_id: null });
});

test("another_robot_is_saved_with_the_draft_and_marks_the_reads_elsewhere_stale", async () => {
  const fake = new FakeApi();
  const client = createQueryClient();
  provideQueryClient(fake, client);
  client.setQueryData(READABLE_KEY, []);
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  const another = screen.getByRole("button", { name: "Another robot" });
  await waitFor(() => expect(another).not.toHaveAttribute("aria-busy"));
  await user.click(another);
  const picked = screen.getByTestId("robot-row-robot").getAttribute("data-seed")!;
  expect(picked).not.toBe(agent.id);
  // Not draft content, but saved with it: the body names only the seed.
  expect(await saved(fake, agent.id)).toEqual({ avatar_seed: picked });
  expect(fake.agents.find((a) => a.id === agent.id)!.avatar_seed).toBe(picked);
  await waitFor(() => expect(client.getQueryState(READABLE_KEY)?.isInvalidated).toBe(true));
  // The history survives the save.
  await user.click(screen.getByRole("button", { name: "Back to the previous one" }));
  expect(await saved(fake, agent.id)).toEqual({ avatar_seed: agent.id });
});

test("a_robot_another_agent_took_just_before_is_replaced_by_a_free_one_and_the_field_says_so", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  const another = screen.getByRole("button", { name: "Another robot" });
  await waitFor(() => expect(another).not.toHaveAttribute("aria-busy"));
  fake.robotTakenNext = true;
  await user.click(another);
  const sent = screen.getByTestId("robot-row-robot").getAttribute("data-seed")!;
  await allSaved();
  const stored = fake.agents.find((a) => a.id === agent.id)!.avatar_seed;
  expect(stored).not.toBe(sent);
  expect(stored).not.toBe(agent.id);
  // The stored robot shows, with the note; the way back is to the robot before the one sent.
  await waitFor(() => expect(screen.getByTestId("robot-row-robot")).toHaveAttribute("data-seed", stored));
  expect(screen.getByTestId("robot-taken")).toHaveTextContent("Another agent took that robot just before. This free one was saved instead.");
  await user.click(screen.getByRole("button", { name: "Back to the previous one" }));
  expect(screen.queryByTestId("robot-taken")).toBeNull();
  await waitFor(() => expect(screen.getByTestId("robot-row-robot")).toHaveAttribute("data-seed", agent.id));
});

test("a_file_that_is_not_an_image_is_never_uploaded", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup({ applyAccept: false });
  await openDraft(fake);
  await user.upload(screen.getByTestId("agent-picture-input"), new File(["%PDF"], "handbook.pdf", { type: "application/pdf" }));
  expect(screen.getByText("Choose a PNG, JPEG, WebP or GIF image.")).toBeVisible();
  expect(fake.requestsTo("/v1/files", "POST")).toHaveLength(0);
});

// --- limits -------------------------------------------------------------------------------------

test("max_steps_and_max_spend_are_set_on_a_draft_and_saved", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  await openAiTab(user);

  await fillIn(user, screen.getByLabelText("Most steps per run"), "40");
  await fillIn(user, screen.getByLabelText("Most spend per run"), "2.50");
  expect(await saved(fake, agent.id)).toEqual({ max_steps: 40, max_spend: "2.5" });
});

test("a_zero_spend_is_refused_here_rather_than_at_the_api", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  await openAiTab(user);

  // `max_spend` is `exclusiveMinimum: 0`, so zero is a limit the API refuses, not an empty field.
  await fillIn(user, screen.getByLabelText("Most spend per run"), "0");
  expect(await screen.findByText("Enter an amount above zero, such as 2.50.")).toBeVisible();
  await neverWritten();
  await user.clear(screen.getByLabelText("Most spend per run"));
  await fillIn(user, screen.getByLabelText("Most steps per run"), "0");
  expect(await screen.findByText("Enter a whole number, 1 or more.")).toBeVisible();
  await neverWritten();
  expect(saves(fake, agent.id)).toHaveLength(0);
});

// --- fallback models ----------------------------------------------------------------------------

function onModel(fake: FakeApi) {
  const provider = fake.addProvider({ kind: "anthropic", name: "Anthropic", status: "ok" });
  fake.modelDefaults.new_agent_model = { provider_id: provider.id, model_name: "model-1" };
  return provider;
}

test("fallback_models_are_chosen_for_the_agent_and_saved_in_order", async () => {
  const fake = new FakeApi();
  const provider = onModel(fake);
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  await openAiTab(user);

  // The default is the workspace's own list; choosing this agent's own starts from empty.
  await user.click(screen.getByRole("radio", { name: "Choose models for this agent" }));
  expect(screen.getByText("No fallback model: a run fails when the model does.")).toBeVisible();
  // An empty list is already a change: it says "no fallback", which "use_tenant" does not.
  expect(await saved(fake, agent.id)).toEqual({ fallback: [] });

  const written = saves(fake, agent.id).length;
  await user.click(screen.getByRole("button", { name: "Add a fallback model" }));
  // A row with no model yet holds the save, and says why.
  expect(await screen.findByText("Choose a model for every fallback row, or remove the row.")).toBeVisible();
  await notSaved();
  expect(saves(fake, agent.id)).toHaveLength(written);

  // The row's own labels, not a second control called "Model" beside the agent's model.
  expect(screen.getByRole("combobox", { name: "Provider for fallback 1" })).toBeVisible();
  await user.click(screen.getByRole("combobox", { name: "Model for fallback 1" }));
  await user.click(await screen.findByRole("option", { name: "model-2" }));
  expect(await saved(fake, agent.id)).toEqual({ fallback: [{ provider_id: provider.id, model_name: "model-2" }] });
});

test("an_agent_with_its_own_fallback_can_go_back_to_the_workspace_list", async () => {
  const fake = new FakeApi();
  const provider = onModel(fake);
  const user = userEvent.setup();
  const agent = fake.draftAgent("Open draft");
  agent.fallback = [{ provider_id: provider.id, model_name: "model-2" }];
  await open(fake, agent);
  await openAiTab(user);

  await user.click(screen.getByRole("radio", { name: "Use the workspace's fallback models" }));
  expect(await saved(fake, agent.id)).toEqual({ fallback: "use_tenant" });
});

// --- child agents -------------------------------------------------------------------------------

test("a_published_agent_is_added_as_a_tool_and_saved_by_id", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const helper = fake.publishAgent({ name: "Invoice reader" });
  const unpublished = fake.draftAgent("Still a draft");
  const agent = await openDraft(fake);
  await openAiTab(user);

  await user.click(screen.getByRole("combobox", { name: "Add an agent" }));
  const offered = (await screen.findAllByRole("option")).map((o) => o.textContent);
  // Published only, and never this agent itself: publish pins a child at its live version.
  expect(offered).toContain("Invoice reader");
  expect(offered).not.toContain("Still a draft");
  expect(offered).not.toContain("Open draft");
  expect(fake.agents.map((a) => a.id)).toContain(unpublished.id);

  await user.click(screen.getByRole("option", { name: "Invoice reader" }));
  expect(await saved(fake, agent.id)).toEqual({ child_agents: [helper.id] });
});

test("a_child_agent_is_removed_and_the_whole_list_is_sent", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const first = fake.publishAgent({ name: "Invoice reader" });
  const second = fake.publishAgent({ name: "Filer" });
  const agent = fake.draftAgent("Open draft");
  agent.child_agents = [first.id, second.id];
  await open(fake, agent);
  await openAiTab(user);

  await user.click(await screen.findByRole("button", { name: "Remove Invoice reader" }));
  expect(await saved(fake, agent.id)).toEqual({ child_agents: [second.id] });
});

// --- run settings -------------------------------------------------------------------------------

test("long_lived_its_idle_pause_and_summary_only_are_set_on_a_draft_and_saved", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  await openAiTab(user);

  await user.click(screen.getByLabelText("Keep it running between messages"));
  await fillIn(user, screen.getByLabelText("Pause it after idle, in seconds"), "900");
  await user.click(screen.getByLabelText("Keep only a summary of each run"));
  // "All changes saved" may still show the earlier write when the last click lands: wait for the write that carries it.
  await waitFor(async () => expect(await saved(fake, agent.id)).toEqual({ long_lived: true, idle_pause: 900, summary_only: true }));
});

test("every_new_field_is_read_only_while_somebody_else_holds_the_draft", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.draftAgent("Invoice reader");
  fake.plantLock(agent.id, "usr_2");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByText(/is editing/);
  // Read-only, so typing could not even begin to take the lock.
  for (const label of ["Purpose", "Role", "Background knowledge"]) expect(screen.getByLabelText(label)).toHaveAttribute("readonly");
  // The picture's picker and its Remove are not offered at all: there is nothing to press.
  expect(screen.queryByLabelText("Picture")).toBeNull();
  await openAiTab(user);
  for (const label of ["Most steps per run", "Most spend per run"]) expect(screen.getByLabelText(label)).toHaveAttribute("readonly");
  expect(screen.getByLabelText("Keep only a summary of each run")).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Add a fallback model" })).toBeNull();
  expect(screen.queryByRole("combobox", { name: "Add an agent" })).toBeNull();
});
