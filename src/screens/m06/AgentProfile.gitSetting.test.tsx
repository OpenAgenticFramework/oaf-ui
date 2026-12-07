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

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };

function seed(fake: FakeApi) {
  fake.connections.plant({ name: "Website repo", kind: "github_token" });
  fake.connections.plant({ name: "Mailbox", kind: "imap_smtp" });
}

// Configuration is the default tab for a **draft** (`defaultValue={published ? "chat" :
// "configuration"}`), which is why the repository's other profile tests reach fields by label and
/** Opening a draft takes no lock (oaf-ui#112): the person chooses Edit, and then it is theirs. */
async function startEditing() {
  await userEvent.setup().click(await screen.findByRole("button", { name: "Edit" }));
  await screen.findByText(/You're editing this draft/);
}

// never click a tab. Clicking one here failed before the tabs existed.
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

test("an_invalid_branch_name_disables_saving_rather_than_only_showing_a_message", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();

  await userEvent.click(await screen.findByLabelText("Connection"));
  await userEvent.click(await screen.findByRole("option", { name: "Website repo" }));
  await userEvent.type(await screen.findByLabelText("Branch to start from"), "a..b");

  // **The point of the whole change.** oaf-api refuses `a..b`; this must be unsaveable here rather
  // than saved and refused at publish. Fails if `gitSettingValid` leaves the profile's save gate.
  await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled());
  expect(await screen.findByText(/plain branch or tag name/i)).toBeTruthy();
});

test("a_half_filled_pair_disables_saving", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await startEditing();
  await userEvent.click(await screen.findByLabelText("Connection"));
  await userEvent.click(await screen.findByRole("option", { name: "Website repo" }));
  // A connection with no branch: `GitSetting` requires both, so the save must be refused.
  await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled());
});

test("a_known_engine_without_git_hides_the_setting_while_the_rest_of_the_profile_renders", async () => {
  const fake = new FakeApi();
  seed(fake);
  const agent = fake.draftAgent("Invoice reader");
  agent.engine = { engine_id: "plain", version: "1.0.0" };
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  // **What makes this absence meaningful**: the Configuration tab's own fields are on screen, so
  // React has rendered past the engines read. Asserting absence without that could pass during the
  // first empty render even with the `supported_settings` check deleted.
  expect(await screen.findByLabelText("Instructions")).toBeTruthy();
  expect(screen.queryByLabelText("Connection")).toBeNull();
  expect(screen.queryByLabelText("Branch to start from")).toBeNull();
});
