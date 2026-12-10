// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Moving a published version to the current release (OpenAgenticFramework#35) from the agent's and
 * the workflow's Versions, over `FakeApi`: asked first, sent with the target's ETag and no target
 * generation, every missing piece said in words with nothing made, the failing-tests override, and
 * hidden from a role without the publish action.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { FAKE_CURRENT_GENERATION, FakeApi } from "../../api/fake";
import { migrationTestsRefusal, type MigrationTests } from "../../api/fake.workflows";
import { renderSignedIn } from "../harness";
import VersionsPanel from "../m06/VersionsPanel";
import { WorkflowVersions } from "../m08/WorkflowVersions";
import { failingOf, missingOf, testsStartedOf } from "./MigrateGeneration";

vi.setConfig({ testTimeout: 20_000 });

const row = async (n: number) => {
  const table = await screen.findByRole("table", { name: "Versions" });
  return within(table).getByRole("row", { name: new RegExp(`^Version ${n}(?!\\d)`) });
};

function publishedAgent(fake: FakeApi) {
  const agent = fake.publishAgent({ name: "Triage bot" });
  return { agent, panel: () => <VersionsPanel agent={fake.agents.find((a) => a.id === agent.id)!} /> };
}

test("an_agent_version_moves_to_the_current_release_after_asking_and_the_new_version_is_live", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { agent, panel } = publishedAgent(fake);
  await renderSignedIn(fake, panel);

  await user.click(within(await row(1)).getByRole("button", { name: "Move to the current release" }));
  const dialog = await screen.findByRole("dialog", { name: "Move version 1 to the current release?" });
  expect(within(dialog).getByText(/Version 1 is not changed and keeps running/)).toBeVisible();
  // Nothing is sent until the person confirms.
  expect(fake.requestsTo(`/v1/agents/${agent.id}/versions/1/migrate`, "POST")).toHaveLength(0);
  const tagBefore = fake.agentRevisions.get(agent.id);

  await user.click(within(dialog).getByRole("button", { name: "Move to the current release" }));
  expect(await within(dialog).findByText("Version 2 was made from version 1 on the current release. It is live now.")).toBeVisible();
  const sent = fake.requestsTo(`/v1/agents/${agent.id}/versions/1/migrate`, "POST");
  expect(sent).toHaveLength(1);
  // The current release is the default target: no generation is named.
  expect(sent[0].body).toEqual({});
  // The agent's ETag as it stood when the person confirmed, as publish sends it.
  expect(sent[0].headers.get("if-match")).toBe(tagBefore);
  expect(fake.agentRevisions.get(agent.id)).not.toBe(tagBefore);
  expect(fake.lastAgentMigration).toEqual({ agentId: agent.id, version: 1, made: 2, reason: null });
  expect(fake.agentVersions.get(agent.id)).toHaveLength(2);

  await user.click(within(dialog).getAllByRole("button", { name: "Close" })[0]);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  // The new version is listed, and opened it shows the generation it was frozen against.
  await user.click(within(await screen.findByRole("row", { name: /^Version 2(?!\d)/ })).getByRole("button", { name: "View version 2" }));
  const short = FAKE_CURRENT_GENERATION.replace("sha256:", "").slice(0, 12);
  expect(await screen.findByText(short)).toHaveAttribute("title", FAKE_CURRENT_GENERATION);
});

test("a_refused_migration_names_every_missing_piece_in_words_and_makes_nothing", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { agent, panel } = publishedAgent(fake);
  fake.agentMigrationRefusal = {
    status: 409,
    code: "agent.migration_refused",
    details: {
      missing: [
        { kind: "setting", name: "engine_settings.conversation", detail: "minimal 0.4.0" },
        { kind: "tool", name: "web.fetch", detail: "schema version 2" },
      ],
    },
  };
  await renderSignedIn(fake, panel);

  await user.click(within(await row(1)).getByRole("button", { name: "Move to the current release" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Move to the current release" }));
  const gaps = await within(dialog).findByRole("list", { name: "Nothing was made. These are missing in the current release:" });
  const items = within(gaps).getAllByRole("listitem");
  expect(items).toHaveLength(2);
  expect(items[0]).toHaveTextContent("The engine in this release does not support the setting engine_settings.conversation.");
  expect(items[0]).toHaveTextContent("minimal 0.4.0");
  expect(items[1]).toHaveTextContent("The tool web.fetch is not in this release.");
  // Nothing made, and no second try offered from the same refusal.
  expect(fake.agentVersions.get(agent.id)).toHaveLength(1);
  expect(fake.lastAgentMigration).toBeNull();
  expect(within(dialog).queryByRole("button", { name: "Move to the current release" })).toBeNull();
});

test("tests_started_reads_as_running_and_failing_tests_can_then_be_overridden_with_a_reason", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { agent, panel } = publishedAgent(fake);
  fake.agentMigrationTests = { tests: ["tst_1", "tst_2"], failing: ["tst_1"], state: "not_run" };
  await renderSignedIn(fake, panel);
  const calls = () => fake.requestsTo(`/v1/agents/${agent.id}/versions/1/migrate`, "POST");
  const running = "The tests are running on the current release. Try again in a minute to see if they passed.";

  // The first call starts the tests on a candidate: said as running, not as a failure.
  await user.click(within(await row(1)).getByRole("button", { name: "Move to the current release" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Move to the current release" }));
  expect(await screen.findByText(running)).toBeVisible();
  expect(screen.queryByRole("list", { name: "Failing tests" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Move anyway" })).toBeNull();

  // Still running: tried again, the answer is tests_pending, read the same way, nothing made.
  await user.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(calls()).toHaveLength(2));
  expect(await screen.findByText(running)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Move anyway" })).toBeNull();
  expect(screen.queryByRole("list", { name: "Failing tests" })).toBeNull();
  expect(fake.agentVersions.get(agent.id)).toHaveLength(1);

  // They finished and one failed: now the override is offered.
  fake.agentMigrationTests.state = "done";
  await user.click(screen.getByRole("button", { name: "Try again" }));
  const dialog = await screen.findByRole("dialog", { name: "The tests did not pass on the current release" });
  expect(within(within(dialog).getByRole("list", { name: "Failing tests" })).getByText("tst_1")).toBeVisible();

  // A reason is required before it goes ahead.
  await user.click(within(dialog).getByRole("button", { name: "Move anyway" }));
  expect(await within(dialog).findByText("Give a reason to move anyway.")).toBeVisible();
  expect(calls()).toHaveLength(3);

  await user.type(within(dialog).getByLabelText("Why move anyway?"), "Known flaky check");
  await user.click(within(dialog).getByRole("button", { name: "Move anyway" }));
  expect(await within(dialog).findByText(/Version 2 was made from version 1/)).toBeVisible();
  expect(calls().at(-1)!.body).toEqual({ override_failing_tests: { reason: "Known flaky check" } });
  expect(fake.lastAgentMigration?.reason).toBe("Known flaky check");
});

test("the_fake_honours_an_override_only_once_the_tests_have_outcomes_and_some_failed", () => {
  const tests: MigrationTests = { tests: ["tst_1"], failing: ["tst_1"], state: "not_run" };
  // Never run: started. Still running: pending. Either way refused, whatever the reason.
  expect(migrationTestsRefusal(tests, "a reason")).toMatchObject({ tests_started: true });
  expect(tests.state).toBe("running");
  const pending = migrationTestsRefusal(tests, "a reason");
  expect(pending).toMatchObject({ tests_pending: true });
  expect(pending).not.toHaveProperty("tests_started");
  // Done with a failure: refused without a reason, through with one.
  tests.state = "done";
  expect(migrationTestsRefusal(tests, null)).toEqual({ failing_tests: ["tst_1"], snapshot_id: "tsnap_migration" });
  expect(migrationTestsRefusal(tests, "a reason")).toBeNull();
  // Done and all passed: through. No tests at all: through.
  expect(migrationTestsRefusal({ tests: ["tst_1"], failing: [], state: "done" }, null)).toBeNull();
  expect(migrationTestsRefusal({ tests: [], failing: [], state: "not_run" }, null)).toBeNull();
});

test("an_unrelated_refusal_whose_code_merely_ends_alike_is_shown_as_itself", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { panel } = publishedAgent(fake);
  fake.agentMigrationRefusal = { status: 409, code: "knowledge.migration_refused", details: { missing: [{ kind: "tool", name: "web.fetch" }] } };
  await renderSignedIn(fake, panel);
  await user.click(within(await row(1)).getByRole("button", { name: "Move to the current release" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Move to the current release" }));
  const alert = await within(dialog).findByRole("alert");
  // Not read as missing pieces: the app's own text for a code it has no words for.
  expect(within(dialog).queryByRole("list", { name: /These are missing/ })).toBeNull();
  expect(alert).not.toHaveTextContent("web.fetch");
  expect(alert).toHaveTextContent(/Something went wrong|reference/i);
});

test("another_persons_edit_lock_is_shown_by_its_key", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { panel } = publishedAgent(fake);
  fake.agentMigrationRefusal = { status: 409, code: "agent.locked", details: { holder: "usr_other" } };
  await renderSignedIn(fake, panel);
  await user.click(within(await row(1)).getByRole("button", { name: "Move to the current release" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Move to the current release" }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Somebody else is editing this agent.");
});

test("move_to_the_current_release_is_hidden_from_a_viewer", async () => {
  const fake = new FakeApi();
  const { panel } = publishedAgent(fake);
  fake.me.role = "viewer";
  await renderSignedIn(fake, panel);
  await row(1);
  expect(screen.queryByRole("button", { name: "Move to the current release" })).toBeNull();
});

const sample = {
  nodes: [
    { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" as const },
    { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Order synced" }, position: { x: 280, y: 0 }, mode: "per_item" as const },
  ],
  edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }],
};

test("a_workflow_version_moves_and_a_refusal_names_the_quick_agent_step", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  const view = () => <WorkflowVersions workflow={fake.workflows.row(wf.id)!} />;
  const page = await renderSignedIn(fake, view);

  fake.workflows.migrationRefusal = {
    status: 409,
    code: "workflow.migration_refused",
    details: { missing: [{ kind: "quick_agent", name: "classify" }, { kind: "package", name: "oaf/builtin" }] },
  };
  await user.click(within(await row(1)).getByRole("button", { name: "Move to the current release" }));
  let dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Move to the current release" }));
  const gaps = await within(dialog).findByRole("list", { name: /These are missing/ });
  expect(within(gaps).getByText("The quick agent in step classify uses a setting the engine in this release does not support.")).toBeVisible();
  expect(within(gaps).getByText("The tool package oaf/builtin is not in this release.")).toBeVisible();
  expect(fake.workflows.versions.get(wf.id)).toHaveLength(1);
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  page.unmount();

  fake.workflows.migrationRefusal = null;
  await renderSignedIn(fake, view);
  await user.click(within(await row(1)).getByRole("button", { name: "Move to the current release" }));
  dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Move to the current release" }));
  expect(await within(dialog).findByText(/Version 2 was made from version 1/)).toBeVisible();
  expect(fake.workflows.lastMigration).toEqual({ workflowId: wf.id, version: 1, made: 2, reason: null });
  expect(fake.workflows.row(wf.id)!.published_version).toBe(2);
});

test("only_the_two_refusals_it_understands_are_read_as_gaps_or_failing_tests", () => {
  const body = (code: string, details: Record<string, unknown>) => ({ error: { code, message: code, message_key: `errors.${code}`, details, request_id: "r" } });
  expect(missingOf(body("agent.stale_draft", {}))).toBeNull();
  expect(missingOf(body("agent.migration_refused", { missing: [{ kind: "engine", name: "minimal" }, { kind: 3 }] }))).toEqual([{ kind: "engine", name: "minimal" }]);
  expect(missingOf(body("workflow.migration_refused", {}))).toEqual([]);
  expect(failingOf(body("agent.migration_refused", {}))).toBeNull();
  expect(failingOf(body("workflow.tests_failed", { failing_tests: ["a", 1] }))).toEqual(["a"]);
  expect(testsStartedOf(body("agent.tests_failed", { failing_tests: [], tests_started: true }))).toBe(true);
  expect(testsStartedOf(body("agent.tests_failed", { failing_tests: ["a"] }))).toBe(false);
  expect(testsStartedOf(body("workflow.tests_failed", { failing_tests: ["a"], tests_pending: true }))).toBe(true);
  expect(testsStartedOf(body("agent.migration_refused", { tests_started: true }))).toBe(false);
  // Exact codes only: one that merely ends alike is some other refusal.
  expect(missingOf(body("knowledge.migration_refused", { missing: [{ kind: "tool", name: "x" }] }))).toBeNull();
  expect(failingOf(body("agent_test.tests_failed", { failing_tests: ["a"] }))).toBeNull();
  expect(testsStartedOf(body("run.tests_failed", { tests_started: true }))).toBe(false);
});
