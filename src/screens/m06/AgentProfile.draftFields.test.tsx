// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The draft fields oaf-ui#58 added**, over `FakeApi`: the configuration a person writes, the
 * picture, the two other limits, the fallback models, the child agents and the run settings.
 *
 * Each test asserts on the **body `updateAgentDraft` was sent**, not merely that a control moved: a
 * field the screen edits and the save leaves out is exactly the defect this ticket was filed about.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { openSection, fillIn } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

// The lock keeps its own timers: none of this file is about the lock, and one renewed every 40 ms adds
// a request and a render of the whole profile each time, which a full suite's load turns into timeouts.
const FAST = { pollMs: 5 };

/** Opens a draft and takes its edit lock, as a person choosing Edit does. */
async function openDraft(fake: FakeApi, name = "Open draft") {
  const agent = fake.draftAgent(name);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await userEvent.setup().click(await screen.findByRole("button", { name: "Edit" }));
  await screen.findByText(/You're editing this draft/);
  return agent;
}

const saves = (fake: FakeApi, agentId: string) => fake.requestsTo(`/v1/agents/${agentId}`, "PATCH");

async function save(user: ReturnType<typeof userEvent.setup>, fake: FakeApi, agentId: string) {
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(saves(fake, agentId)).toHaveLength(1));
  return saves(fake, agentId)[0].body as Record<string, unknown>;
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
  expect(await save(user, fake, agent.id)).toEqual({
    purpose: "Triage incoming invoices.",
    role: "A billing assistant.",
    background_knowledge: "We invoice monthly.",
  });

  // And emptying a written field clears it with null rather than saving an empty string.
  await user.clear(screen.getByLabelText("Purpose"));
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(saves(fake, agent.id)).toHaveLength(2));
  expect(saves(fake, agent.id)[1].body).toEqual({ purpose: null });
});

test("specialisation_stays_read_only_because_the_draft_change_does_not_take_it", async () => {
  const fake = new FakeApi();
  const published = fake.publishAgent({ name: "Triage bot" });
  const version = fake.agentVersions.get(published.id)![0];
  version.definition.configuration.specialisation = "Billing";
  version.definition.configuration.purpose = "Frozen purpose";
  await renderSignedIn(fake, () => <AgentProfile agentId={published.id} {...FAST} />);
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
  await user.upload(screen.getByLabelText("Picture"), png);
  await screen.findByText(/face\.png is ready/);

  const created = fake.requestsTo("/v1/files", "POST");
  expect(created).toHaveLength(1);
  expect(created[0].body).toEqual({ owner: { kind: "agent", id: agent.id }, name: "face.png", content_type: "image/png", size: png.size });
  const fileId = [...fake.files.values()].find((f) => f.name === "face.png")!.id;
  // The bytes went through the signed link before the id was used.
  expect(fake.requests.some((r) => r.method === "PUT" && r.path === `/v1/files/${fileId}/content`)).toBe(true);
  expect(await save(user, fake, agent.id)).toEqual({ avatar_file_id: fileId });
});

test("a_picture_that_finishes_uploading_after_the_edit_ended_is_not_brought_back", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  await openDraft(fake);
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  fake.on("POST", "/v1/files", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await user.upload(screen.getByLabelText("Picture"), new File(["x"], "face.png", { type: "image/png" }));
  await screen.findByText("Uploading the picture…");

  await user.click(screen.getByRole("button", { name: "Done" }));
  await user.click(await screen.findByRole("button", { name: "Edit" }));
  await screen.findByText(/You're editing this draft/);
  answer();
  await waitFor(() => expect([...fake.files.values()].some((f) => f.name === "face.png" && f.state === "stored")).toBe(true));
  await waitFor(() => expect(screen.queryByText("Uploading the picture…")).toBeNull());
  expect(screen.getByText("No picture.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
});

test("a_picture_is_removed_by_clearing_the_field", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.draftAgent("Open draft");
  agent.avatar_file_id = "fil_7";
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await user.click(await screen.findByRole("button", { name: "Edit" }));
  await screen.findByText(/You're editing this draft/);

  expect(screen.getByText("A picture is set.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Remove the picture" }));
  expect(screen.getByText("No picture.")).toBeVisible();
  expect(await save(user, fake, agent.id)).toEqual({ avatar_file_id: null });
});

test("a_file_that_is_not_an_image_is_never_uploaded", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup({ applyAccept: false });
  await openDraft(fake);
  await user.upload(screen.getByLabelText("Picture"), new File(["%PDF"], "handbook.pdf", { type: "application/pdf" }));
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
  expect(await save(user, fake, agent.id)).toEqual({ max_steps: 40, max_spend: "2.5" });
});

test("a_zero_spend_is_refused_here_rather_than_at_the_api", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = await openDraft(fake);
  await openAiTab(user);

  // `max_spend` is `exclusiveMinimum: 0`, so zero is a limit the API refuses, not an empty field.
  await fillIn(user, screen.getByLabelText("Most spend per run"), "0");
  expect(await screen.findByText("Enter an amount above zero, such as 2.50.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await user.clear(screen.getByLabelText("Most spend per run"));
  await fillIn(user, screen.getByLabelText("Most steps per run"), "0");
  expect(await screen.findByText("Enter a whole number, 1 or more.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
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
  expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();

  await user.click(screen.getByRole("button", { name: "Add a fallback model" }));
  // A row with no model yet holds the save, and says why.
  expect(await screen.findByText("Choose a model for every fallback row, or remove the row.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();

  // The row's own labels, not a second control called "Model" beside the agent's model.
  expect(screen.getByRole("combobox", { name: "Provider for fallback 1" })).toBeVisible();
  await user.click(screen.getByRole("combobox", { name: "Model for fallback 1" }));
  await user.click(await screen.findByRole("option", { name: "model-2" }));
  expect(await save(user, fake, agent.id)).toEqual({ fallback: [{ provider_id: provider.id, model_name: "model-2" }] });
});

test("an_agent_with_its_own_fallback_can_go_back_to_the_workspace_list", async () => {
  const fake = new FakeApi();
  const provider = onModel(fake);
  const user = userEvent.setup();
  const agent = fake.draftAgent("Open draft");
  agent.fallback = [{ provider_id: provider.id, model_name: "model-2" }];
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await user.click(await screen.findByRole("button", { name: "Edit" }));
  await screen.findByText(/You're editing this draft/);
  await openAiTab(user);

  await user.click(screen.getByRole("radio", { name: "Use the workspace's fallback models" }));
  expect(await save(user, fake, agent.id)).toEqual({ fallback: "use_tenant" });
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
  expect(await save(user, fake, agent.id)).toEqual({ child_agents: [helper.id] });
});

test("a_child_agent_is_removed_and_the_whole_list_is_sent", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const first = fake.publishAgent({ name: "Invoice reader" });
  const second = fake.publishAgent({ name: "Filer" });
  const agent = fake.draftAgent("Open draft");
  agent.child_agents = [first.id, second.id];
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await user.click(await screen.findByRole("button", { name: "Edit" }));
  await screen.findByText(/You're editing this draft/);
  await openAiTab(user);

  await user.click(await screen.findByRole("button", { name: "Remove Invoice reader" }));
  expect(await save(user, fake, agent.id)).toEqual({ child_agents: [second.id] });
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
  expect(await save(user, fake, agent.id)).toEqual({ long_lived: true, idle_pause: 900, summary_only: true });
});

test("every_new_field_is_read_only_while_somebody_else_holds_the_draft", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.draftAgent("Invoice reader");
  fake.plantLock(agent.id, "usr_2");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByText(/is editing/);

  for (const label of ["Purpose", "Role", "Background knowledge"]) expect(screen.getByLabelText(label)).toHaveAttribute("readonly");
  // The picture's picker and its Remove are not offered at all: there is nothing to press.
  expect(screen.queryByLabelText("Picture")).toBeNull();
  await openAiTab(user);
  for (const label of ["Most steps per run", "Most spend per run"]) expect(screen.getByLabelText(label)).toHaveAttribute("readonly");
  expect(screen.getByLabelText("Keep only a summary of each run")).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Add a fallback model" })).toBeNull();
  expect(screen.queryByRole("combobox", { name: "Add an agent" })).toBeNull();
});
