// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A version that is already on the release the server runs now is not offered "Move to the current
 * release" (oaf-ui#358, point 2). The versions lists answer `current_release_generation` (oaf-api#210)
 * and each row its `release_generation`; a row is current only when both are known and equal. With
 * either unknown the button is there as it was, so a server from before the field is unchanged.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FAKE_CURRENT_GENERATION, FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import VersionsPanel from "../m06/VersionsPanel";
import { WorkflowVersions } from "../m08/WorkflowVersions";
import { isOnCurrentRelease } from "./MigrateVersionAction";
import { resetMigrations } from "./migrationStore";

vi.setConfig({ testTimeout: 20_000 });
afterEach(() => {
  cleanup();
  resetMigrations();
});

const MOVE = "Move to the current release";
const OLD = `sha256:${"c".repeat(64)}`;
const sample = {
  nodes: [
    { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" as const },
    { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Order synced" }, position: { x: 280, y: 0 }, mode: "per_item" as const },
  ],
  edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }],
};

const row = async (n: number) => {
  const table = await screen.findByRole("table", { name: "Versions" });
  return within(table).getByRole("row", { name: new RegExp(`^Version ${n}(?!\\d)`) });
};

function agentOnRelease(fake: FakeApi, generation: string | null) {
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.agentVersions.get(agent.id)![0].definition.release_generation = generation;
  return () => <VersionsPanel agent={fake.agents.find((a) => a.id === agent.id)!} />;
}

function workflowOnRelease(fake: FakeApi, generation: string | null) {
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  fake.workflows.versions.get(wf.id)![0].frozen.release_generation = generation;
  return () => <WorkflowVersions workflow={fake.workflows.row(wf.id)!} />;
}

test("only_a_known_and_equal_pair_of_generations_is_current", () => {
  expect(isOnCurrentRelease(FAKE_CURRENT_GENERATION, FAKE_CURRENT_GENERATION)).toBe(true);
  expect(isOnCurrentRelease(OLD, FAKE_CURRENT_GENERATION)).toBe(false);
  // Either side unknown: today's behaviour, the button is offered.
  expect(isOnCurrentRelease(null, FAKE_CURRENT_GENERATION)).toBe(false);
  expect(isOnCurrentRelease(FAKE_CURRENT_GENERATION, null)).toBe(false);
  expect(isOnCurrentRelease(FAKE_CURRENT_GENERATION, undefined)).toBe(false);
  expect(isOnCurrentRelease(undefined, undefined)).toBe(false);
  expect(isOnCurrentRelease(null, null)).toBe(false);
  expect(isOnCurrentRelease("", "")).toBe(false);
});

test("an_agent_version_on_the_current_release_has_no_move_button_and_says_so", async () => {
  const fake = new FakeApi();
  fake.currentReleaseGeneration = FAKE_CURRENT_GENERATION;
  await renderSignedIn(fake, agentOnRelease(fake, FAKE_CURRENT_GENERATION));
  const version = await row(1);
  expect(within(version).getByText("On the current release")).toBeVisible();
  expect(within(version).queryByRole("button", { name: MOVE })).toBeNull();
  // Every version of the list is current: no line about a button nobody sees.
  expect(screen.queryByText(/^Move to the current release makes/)).toBeNull();
});

test("an_agent_version_on_an_older_release_keeps_its_button_and_the_list_its_hint", async () => {
  const fake = new FakeApi();
  fake.currentReleaseGeneration = FAKE_CURRENT_GENERATION;
  await renderSignedIn(fake, agentOnRelease(fake, OLD));
  const version = await row(1);
  expect(within(version).getByRole("button", { name: MOVE })).toBeVisible();
  expect(within(version).queryByText("On the current release")).toBeNull();
  expect(screen.getByText(/^Move to the current release makes/)).toBeVisible();
});

test("moving_a_version_leaves_the_new_one_without_a_button_and_the_old_one_with_it", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.currentReleaseGeneration = FAKE_CURRENT_GENERATION;
  await renderSignedIn(fake, agentOnRelease(fake, OLD));
  await user.click(within(await row(1)).getByRole("button", { name: MOVE }));
  const dialog = await screen.findByRole("dialog", { name: "Move version 1 to the current release?" });
  await user.click(within(dialog).getByRole("button", { name: MOVE }));
  await waitFor(() => expect(within(screen.getByRole("table", { name: "Versions" })).getAllByRole("row", { name: /^Version \d/ })).toHaveLength(2));
  // Version 2 is the move's result, already on the current release: nothing to move.
  const made = await screen.findByRole("row", { name: /^Version 2(?!\d)/ });
  await waitFor(() => expect(within(made).getByText("On the current release")).toBeVisible());
  expect(within(made).queryByRole("button", { name: MOVE })).toBeNull();
  expect(within(await row(1)).getByRole("button", { name: MOVE })).toBeVisible();
});

test("an_agent_list_from_a_server_without_the_field_keeps_every_button", async () => {
  const fake = new FakeApi();
  // `currentReleaseGeneration` stays unset: the list carries no `current_release_generation`.
  await renderSignedIn(fake, agentOnRelease(fake, FAKE_CURRENT_GENERATION));
  const version = await row(1);
  expect(within(version).getByRole("button", { name: MOVE })).toBeVisible();
  expect(screen.getByText(/^Move to the current release makes/)).toBeVisible();
});

test("a_server_with_no_release_recorded_yet_keeps_every_button", async () => {
  const fake = new FakeApi();
  fake.currentReleaseGeneration = null;
  await renderSignedIn(fake, agentOnRelease(fake, FAKE_CURRENT_GENERATION));
  expect(within(await row(1)).getByRole("button", { name: MOVE })).toBeVisible();
});

test("a_version_with_no_generation_recorded_keeps_its_button", async () => {
  const fake = new FakeApi();
  fake.currentReleaseGeneration = FAKE_CURRENT_GENERATION;
  await renderSignedIn(fake, agentOnRelease(fake, null));
  expect(within(await row(1)).getByRole("button", { name: MOVE })).toBeVisible();
});

test("a_workflow_version_on_the_current_release_has_no_move_button_and_says_so", async () => {
  const fake = new FakeApi();
  fake.currentReleaseGeneration = FAKE_CURRENT_GENERATION;
  await renderSignedIn(fake, workflowOnRelease(fake, FAKE_CURRENT_GENERATION));
  const version = await row(1);
  expect(within(version).getByText("On the current release")).toBeVisible();
  expect(within(version).queryByRole("button", { name: MOVE })).toBeNull();
  expect(screen.queryByText(/^Move to the current release makes/)).toBeNull();
});

test("a_workflow_version_on_an_older_release_keeps_its_button", async () => {
  const fake = new FakeApi();
  fake.currentReleaseGeneration = FAKE_CURRENT_GENERATION;
  await renderSignedIn(fake, workflowOnRelease(fake, OLD));
  expect(within(await row(1)).getByRole("button", { name: MOVE })).toBeVisible();
  expect(screen.getByText(/^Move to the current release makes/)).toBeVisible();
});

test("a_workflow_list_from_a_server_without_the_field_keeps_every_button", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, workflowOnRelease(fake, FAKE_CURRENT_GENERATION));
  expect(within(await row(1)).getByRole("button", { name: MOVE })).toBeVisible();
});
