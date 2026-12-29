// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The `git` engine setting as the profile actually wires it** (oaf-ui#105).
 *
 * These tests exist because the component's own tests mount it directly: they would keep passing if
 * the control were removed from `ConfigurationTab`, or if `gitSettingValid` were dropped from the
 * profile's save gate. A screen nobody renders, and a validator nothing calls, both pass a unit
 * test. So each test here drives the real profile.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, openSection } from "./agentPageTest";

const FAST = { pollMs: 5, ...AUTOSAVE };

function seed(fake: FakeApi) {
  fake.connections.plant({ name: "Website repo", kind: "github_token" });
  fake.connections.plant({ name: "Mailbox", kind: "imap_smtp" });
}

// A draft opens on Edit at Configuration, which is why the repository's other profile tests reach
// fields by label and never click a tab. Opening it takes no lock (oaf-ui#112): the first change does
// (slice C3b), and autosave writes it.
async function startEditing() {
  await screen.findByRole("heading", { level: 1, name: "Invoice reader" });
  await openSection(userEvent.setup(), "Configuration");
}

/** Autosave holding a change the screen refuses: nothing is written, and the head says so. */
async function notSaved(fake: FakeApi, agentId: string) {
  await waitFor(() => expect(screen.getByTestId("save-state")).toHaveAttribute("data-state", "invalid"));
  expect(fake.requestsTo(`/v1/agents/${agentId}`, "PATCH")).toHaveLength(0);
}

test("the_repository_checkout_is_on_the_profile_itself_not_only_in_its_own_test", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();
  // Fails if the control is ever removed from `ConfigurationTab`.
  expect(await screen.findByLabelText("Connection")).toBeTruthy();
  expect(await screen.findByLabelText("Branch to start from")).toBeTruthy();
});

test("an_invalid_branch_name_is_not_saved_rather_than_only_showing_a_message", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();

  await userEvent.click(await screen.findByLabelText("Connection"));
  await userEvent.click(await screen.findByRole("option", { name: "Website repo" }));
  // Pasted, not typed: typed key by key, the prefix "a" is a valid branch and autosave (15 ms) may write it on a
  // slow runner before the rest arrives.
  await userEvent.click(await screen.findByLabelText("Branch to start from"));
  await userEvent.paste("a..b");

  // **The point of the whole change.** oaf-api refuses `a..b`; this must be unsaveable here rather
  // than saved and refused at publish. Fails if `gitSettingValid` leaves the profile's save gate.
  await notSaved(fake, agent.id);
  expect(await screen.findByText(/plain branch or tag name/i)).toBeTruthy();
});

test("a_half_filled_pair_is_not_saved", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();
  await userEvent.click(await screen.findByLabelText("Connection"));
  await userEvent.click(await screen.findByRole("option", { name: "Website repo" }));
  // A connection with no branch: `GitSetting` requires both, so the save must be refused.
  await notSaved(fake, agent.id);
});

test("a_known_engine_without_git_hides_the_setting_while_the_rest_of_the_profile_renders", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  agent.engine = { engine_id: "plain", version: "1.0.0" };
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  // **What makes this absence meaningful**: the Configuration tab's own fields are on screen, so
  // React has rendered past the engines read. Asserting absence without that could pass during the
  // first empty render even with the `supported_settings` check deleted.
  expect(await screen.findByLabelText("Instructions")).toBeTruthy();
  expect(screen.queryByLabelText("Connection")).toBeNull();
  expect(screen.queryByLabelText("Branch to start from")).toBeNull();
});

for (const [source, toolId, saved] of [
  ["extension", "files.read_text", true],
  ["builtin", "files.read", false],
] as const) {
  test(`a ${source} files tool picked with no repository ${saved ? "saves" : "is not saved"} (oaf-ui#269)`, async () => {
    const fake = new FakeApi();
    fake.tools.push({ tool_id: toolId, name: toolId, description: "", effect: "read", source, schema_version: 1, connection_kind: null, general: false });
    const agent = fake.draftAgent("Invoice reader");
    await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
    await startEditing();
    await openSection(userEvent.setup(), "AI & Tools");
    await userEvent.click(await screen.findByRole("combobox", { name: "Add a tool" }));
    await userEvent.click(await screen.findByRole("option", { name: new RegExp(toolId) }));
    if (!saved) return notSaved(fake, agent.id);
    await waitFor(() => expect(fake.agents.find((a) => a.id === agent.id)?.tools?.map((tool) => tool.tool_id)).toEqual([toolId]));
    expect(screen.getByTestId("save-state")).not.toHaveAttribute("data-state", "invalid");
  });
}
