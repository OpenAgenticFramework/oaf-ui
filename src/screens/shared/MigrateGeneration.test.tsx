// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Moving a published version to the current release (OpenAgenticFramework#35) from the agent's and
 * the workflow's Versions, over `FakeApi`. The dialog only asks (oaf-ui#126, decision 20): what moves
 * and which tests will check it. Everything after the confirmation is followed in Versions, never in a
 * dialog: the tests' progress, one line per test with its state and run, the missing pieces, and the
 * reason to go ahead over failing tests. Hidden from a role without the publish action.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FAKE_CURRENT_GENERATION, FakeApi } from "../../api/fake";
import { migrationTestsRefusal, type MigrationTests } from "../../api/fake.workflows";
import { renderSignedIn } from "../harness";
import VersionsPanel from "../m06/VersionsPanel";
import { WorkflowVersions } from "../m08/WorkflowVersions";
import { alreadyCurrentOf, failingOf, missingOf, testsStartedOf } from "./MigrateGeneration";
import { migrationTiming, resetMigrations } from "./migrationStore";

vi.setConfig({ testTimeout: 20_000 });

const POLL = migrationTiming.pollMs;
beforeEach(() => {
  migrationTiming.pollMs = 60;
});
afterEach(() => {
  resetMigrations();
  migrationTiming.pollMs = POLL;
});

const MOVE = "Move to the current release";

const row = async (n: number) => {
  const table = await screen.findByRole("table", { name: "Versions" });
  return within(table).getByRole("row", { name: new RegExp(`^Version ${n}(?!\\d)`) });
};

const progress = () => screen.findByTestId("migration-progress");

function publishedAgent(fake: FakeApi) {
  const agent = fake.publishAgent({ name: "Triage bot" });
  return { agent, panel: () => <VersionsPanel agent={fake.agents.find((a) => a.id === agent.id)!} /> };
}

const assertion = [{ type: "contains" as const, path: "answer", text: "Re:", case_sensitive: false }];

/** Opens the dialog of version `n`, confirms it, and waits for the dialog to be gone. */
async function confirmMove(user: ReturnType<typeof userEvent.setup>, n = 1) {
  await user.click(within(await row(n)).getByRole("button", { name: MOVE }));
  const dialog = await screen.findByRole("dialog", { name: `Move version ${n} to the current release?` });
  await user.click(within(dialog).getByRole("button", { name: MOVE }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

test("the_dialog_only_asks_and_a_move_without_tests_is_made_and_said_in_versions", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { agent, panel } = publishedAgent(fake);
  await renderSignedIn(fake, panel);

  await user.click(within(await row(1)).getByRole("button", { name: MOVE }));
  const dialog = await screen.findByRole("dialog", { name: "Move version 1 to the current release?" });
  expect(within(dialog).getByText(/Version 1 is not changed and keeps running/)).toBeVisible();
  expect(await within(dialog).findByText("It has no tests, so it is made as soon as you confirm.")).toBeVisible();
  // Nothing is sent until the person confirms.
  expect(fake.requestsTo(`/v1/agents/${agent.id}/versions/1/migrate`, "POST")).toHaveLength(0);
  const tagBefore = fake.agentRevisions.get(agent.id);

  await user.click(within(dialog).getByRole("button", { name: MOVE }));
  // The dialog closes at once: the outcome is said in Versions.
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const section = await progress();
  const made = await within(section).findByText("Version 2 was made from version 1 on the current release. It is live now.");
  expect(made).toBeVisible();
  // Done in the success look: the check is drawn in beside it.
  expect(made.querySelector("[data-draw-icon].text-success")).not.toBeNull();
  expect(screen.getByTestId("migration-announce")).toHaveTextContent("Version 2 was made from version 1");
  const sent = fake.requestsTo(`/v1/agents/${agent.id}/versions/1/migrate`, "POST");
  expect(sent).toHaveLength(1);
  // The current release is the default target: no generation is named.
  expect(sent[0].body).toEqual({});
  // The agent's ETag as it stood when the person confirmed, as publish sends it.
  expect(sent[0].headers.get("if-match")).toBe(tagBefore);
  expect(fake.lastAgentMigration).toEqual({ agentId: agent.id, version: 1, made: 2, reason: null });

  await user.click(within(section).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByTestId("migration-progress")).toBeNull());
  // The new version is listed, and opened it shows the generation it was frozen against.
  await user.click(within(await screen.findByRole("row", { name: /^Version 2(?!\d)/ })).getByRole("button", { name: "View version 2" }));
  const short = FAKE_CURRENT_GENERATION.replace("sha256:", "").slice(0, 12);
  expect(await screen.findByText(short)).toHaveAttribute("title", FAKE_CURRENT_GENERATION);
});

test("a_refused_migration_names_every_missing_piece_in_versions_and_makes_nothing", async () => {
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
  await confirmMove(user);

  const gaps = await within(await progress()).findByRole("list", { name: "Nothing was made. These are missing in the current release:" });
  // Blocked, not failed: this release lacks parts.
  expect(gaps.closest("[data-tone]")).toHaveAttribute("data-tone", "blocked");
  const items = within(gaps).getAllByRole("listitem");
  expect(items).toHaveLength(2);
  expect(items[0]).toHaveTextContent("The engine in this release does not support the setting engine_settings.conversation.");
  expect(items[0]).toHaveTextContent("minimal 0.4.0");
  expect(items[1]).toHaveTextContent("The tool web.fetch is not in this release.");
  expect(fake.agentVersions.get(agent.id)).toHaveLength(1);
  expect(fake.lastAgentMigration).toBeNull();
});

test("the_tests_progress_in_versions_line_by_line_and_failing_tests_are_overridden_there_with_a_reason", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { agent, panel } = publishedAgent(fake);
  const greets = fake.plantAgentTest(agent.id, { name: "Greets the customer", input: { message: "hi" }, assertions: assertion });
  const routes = fake.plantAgentTest(agent.id, { name: "Routes billing questions", input: { message: "bill" }, assertions: assertion });
  const tests: MigrationTests = { tests: [greets, routes], failing: [greets], state: "not_run" };
  fake.agentMigrationTests = tests;
  await renderSignedIn(fake, panel);
  const calls = () => fake.requestsTo(`/v1/agents/${agent.id}/versions/1/migrate`, "POST");

  // The dialog says what the tests will check, by name.
  await user.click(within(await row(1)).getByRole("button", { name: MOVE }));
  const dialog = await screen.findByRole("dialog");
  const toCheck = await within(dialog).findByRole("list", { name: "Tests on the current release" });
  expect(within(toCheck).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Greets the customer", "Routes billing questions"]);
  await user.click(within(dialog).getByRole("button", { name: MOVE }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  // Started: one line per test, each Working, in Versions.
  const section = await progress();
  const lines = await within(section).findByRole("list", { name: "Tests on the current release" });
  await waitFor(() => expect(within(lines).getAllByTestId("migration-test")).toHaveLength(2));
  for (const line of within(lines).getAllByTestId("migration-test")) {
    expect(line).toHaveTextContent("Working");
    // Working in the activity tone, not a grey chip.
    expect(line.querySelector('[data-tone="activity"]')).not.toBeNull();
  }
  // "x of y" as a progress bar: none of the two has an outcome yet.
  expect(within(section).getByRole("progressbar", { name: "Tests on the current release" })).toHaveAttribute("aria-valuenow", "0");
  expect(screen.getByTestId("migration-announce")).toHaveTextContent("Version 1: the tests are running on the current release.");
  // While a move is under way, no other move of this agent is started.
  const button = within(await row(1)).getByRole("button", { name: MOVE });
  expect(button).toHaveAttribute("aria-disabled", "true");
  expect(button).toHaveAccessibleDescription("Version 1 is moving to the current release; see above.");
  await user.click(button);
  expect(screen.queryByRole("dialog")).toBeNull();

  // Followed by itself while they run, on the candidate's read-only status (oaf-ui#138): the versions
  // are read again, the move is not asked again, and nothing is made.
  const versionReads = () => fake.requestsTo(`/v1/agents/${agent.id}/versions`, "GET").length;
  const before = versionReads();
  await waitFor(() => expect(versionReads()).toBeGreaterThanOrEqual(before + 2));
  expect(calls()).toHaveLength(1);
  expect(fake.agentVersions.get(agent.id)).toHaveLength(1);
  const pending = within(await row(1)).getByTestId("migration-candidate");
  expect(pending).toHaveTextContent("Tests on the current release: 0 of 2 done");
  expect(pending.querySelector('[data-tone="activity"]')).not.toBeNull();

  // They finish and one fails: Failed and Passed, and the reason is asked in line.
  tests.state = "done";
  expect(await within(section).findByRole("heading", { name: "The tests did not pass on the current release" })).toBeVisible();
  const [first, second] = within(section).getAllByTestId("migration-test");
  expect(first).toHaveTextContent("Greets the customer");
  expect(first).toHaveTextContent("Failed");
  expect(second).toHaveTextContent("Routes billing questions");
  expect(second).toHaveTextContent("Passed");
  expect(screen.queryByRole("dialog")).toBeNull();
  const settled = calls().length;

  await user.click(within(section).getByRole("button", { name: "Move anyway" }));
  expect(await within(section).findByText("Give a reason to move anyway.")).toBeVisible();
  expect(calls()).toHaveLength(settled);

  await user.type(within(section).getByLabelText(/Why move anyway\?/), "Known flaky check");
  await user.click(within(section).getByRole("button", { name: "Move anyway" }));
  expect(await within(section).findByText(/Version 2 was made from version 1/)).toBeVisible();
  expect(calls().at(-1)!.body).toEqual({ override_failing_tests: { reason: "Known flaky check" } });
  expect(fake.lastAgentMigration?.reason).toBe("Known flaky check");
  expect(within(await row(1)).getByRole("button", { name: MOVE })).not.toHaveAttribute("aria-disabled");
});

test("an_agent_tests_line_links_to_its_run_once_the_run_on_the_candidate_is_known", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { agent, panel } = publishedAgent(fake);
  const greets = fake.plantAgentTest(agent.id, { name: "Greets the customer", input: { message: "hi" }, assertions: assertion });
  fake.agentMigrationTests = { tests: [greets], failing: [greets], state: "not_run" };
  // A result of a draft run of the same test, newer, must not be read as the candidate's: each result
  // names the snapshot it ran on (oaf-ui#138).
  const candidateRun = fake.plantRun({ agentId: agent.id });
  const draftRun = fake.plantRun({ agentId: agent.id });
  const result = (id: string, runId: string, snapshot: string, status: "pending" | "passed" | "failed") => ({
    id, agent_id: agent.id, test_id: greets, run_id: runId, draft_revision: 1, version: null, status, details: [], created_at: new Date().toISOString(), completed_at: null, snapshot_id: snapshot,
  });
  fake.agentTestResults.push(result("atr_c", candidateRun, "tsnap_migration", "pending"), result("atr_d", draftRun, "tsnap_draft", "passed"));
  await renderSignedIn(fake, panel);
  await confirmMove(user);

  const line = await within(await progress()).findByTestId("migration-test");
  const link = await within(line).findByRole("link", { name: "View the run: Greets the customer" });
  expect(link).toHaveAttribute("href", `/runs/${candidateRun}`);
  // The fake settles the candidate's outcome on its first read: the line says it, not the draft's.
  expect(line).toHaveTextContent("Passed");
  // The results are asked for the candidate's snapshot alone, and no run is read to guess it.
  const reads = fake.requestsTo(`/v1/agents/${agent.id}/tests/results`, "GET");
  expect(reads.length).toBeGreaterThan(0);
  expect(reads.every((r) => r.query.get("snapshot_id") === "tsnap_migration")).toBe(true);
  expect(fake.requests.filter((r) => r.method === "GET" && r.path.startsWith("/v1/runs/"))).toEqual([]);
});

test("a_version_says_where_its_candidates_tests_stand_as_the_service_reads_them_even_with_no_move_followed", async () => {
  const fake = new FakeApi();
  const { agent, panel } = publishedAgent(fake);
  const greets = fake.plantAgentTest(agent.id, { name: "Greets the customer", input: { message: "hi" }, assertions: assertion });
  const routes = fake.plantAgentTest(agent.id, { name: "Routes billing questions", input: { message: "bill" }, assertions: assertion });
  // A move confirmed before a reload: its candidate is frozen and its tests are done, one failed.
  fake.agentMigrationCandidates.set(agent.id, new Map([[1, { snapshot_id: "tsnap_migration", tests: [greets, routes], created_at: new Date().toISOString() }]]));
  fake.agentMigrationTests = { tests: [greets, routes], failing: [greets], state: "done" };
  await renderSignedIn(fake, panel);
  const candidate = await within(await row(1)).findByTestId("migration-candidate");
  expect(candidate).toHaveAttribute("data-status", "failed");
  expect(candidate).toHaveTextContent("1 test failed on the current release");
  expect(candidate).toHaveAttribute("title", `Release ${FAKE_CURRENT_GENERATION.replace(/^sha256:/, "").slice(0, 12)}`);
  // Read only: nothing was asked to move.
  expect(fake.requestsTo(`/v1/agents/${agent.id}/versions/1/migrate`, "POST")).toEqual([]);
  expect(screen.queryByTestId("migration-progress")).toBeNull();

  // A test written since makes it out of date.
  fake.plantAgentTest(agent.id, { name: "New one", input: { message: "x" }, assertions: assertion });
  cleanup();
  await renderSignedIn(fake, panel);
  expect(await within(await row(1)).findByTestId("migration-candidate")).toHaveAttribute("data-status", "outdated");
});

test("stop_waiting_ends_the_follow_and_no_more_calls_are_made", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { agent, panel } = publishedAgent(fake);
  const greets = fake.plantAgentTest(agent.id, { name: "Greets the customer", input: { message: "hi" }, assertions: assertion });
  fake.agentMigrationTests = { tests: [greets], failing: [], state: "not_run" };
  await renderSignedIn(fake, panel);
  await confirmMove(user);
  const section = await progress();
  await user.click(await within(section).findByRole("button", { name: "Stop waiting" }));
  await waitFor(() => expect(screen.queryByTestId("migration-progress")).toBeNull());
  const made = fake.requestsTo(`/v1/agents/${agent.id}/versions/1/migrate`, "POST").length;
  await new Promise((r) => setTimeout(r, 250));
  expect(fake.requestsTo(`/v1/agents/${agent.id}/versions/1/migrate`, "POST")).toHaveLength(made);
  expect(fake.agentVersions.get(agent.id)).toHaveLength(1);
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
  await confirmMove(user);
  const section = await progress();
  const alert = await within(section).findByRole("alert");
  // Not read as missing pieces: the app's own text for a code it has no words for.
  expect(within(section).queryByRole("list", { name: /These are missing/ })).toBeNull();
  expect(alert).not.toHaveTextContent("web.fetch");
  expect(alert).toHaveTextContent("This could not be completed.");
  expect(alert).not.toHaveTextContent(/Something went wrong/i);
});

const ALREADY_CURRENT = { status: 422, code: "request.validation", details: { field: "target_generation" } };

test("a_version_already_on_the_current_release_says_so_instead_of_the_generic_refusal", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { panel } = publishedAgent(fake);
  fake.agentMigrationRefusal = ALREADY_CURRENT;
  await renderSignedIn(fake, panel);
  await confirmMove(user);
  const section = await progress();
  expect(await within(section).findByText("This version is already on the current release.")).toBeVisible();
  expect(within(section).getByRole("heading", { name: "Nothing to move for version 1" })).toBeVisible();
  expect(screen.getByTestId("migration-announce")).toHaveTextContent("Version 1 is already on the current release; nothing was made.");
  // Not an error: no alert, no generic words, nothing to try again.
  expect(within(section).queryByRole("alert")).toBeNull();
  expect(section).not.toHaveTextContent(/The request is not valid|could not be completed/);
  expect(within(section).queryByRole("button", { name: "Try again" })).toBeNull();
  expect(section).toHaveAttribute("data-phase", "current");

  // Closing it frees the button again: it is not a move under way.
  await user.click(within(section).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByTestId("migration-progress")).toBeNull());
  expect(within(await row(1)).getByRole("button", { name: MOVE })).not.toHaveAttribute("aria-disabled");
});

test("a_workflow_version_already_on_the_current_release_says_so_too", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  fake.workflows.migrationRefusal = ALREADY_CURRENT;
  await renderSignedIn(fake, () => <WorkflowVersions workflow={fake.workflows.row(wf.id)!} />);
  await confirmMove(user);
  const section = await progress();
  expect(await within(section).findByText("This version is already on the current release.")).toBeVisible();
  expect(within(section).queryByRole("alert")).toBeNull();
  expect(fake.workflows.versions.get(wf.id)).toHaveLength(1);
});

test("another_validation_refusal_keeps_the_generic_message", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { panel } = publishedAgent(fake);
  fake.agentMigrationRefusal = { status: 422, code: "request.validation", details: { field: "override_failing_tests" } };
  await renderSignedIn(fake, panel);
  await confirmMove(user);
  const section = await progress();
  expect(await within(section).findByRole("alert")).toBeVisible();
  expect(within(section).queryByText("This version is already on the current release.")).toBeNull();
});

test("another_persons_edit_lock_is_shown_by_its_key", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { panel } = publishedAgent(fake);
  fake.agentMigrationRefusal = { status: 409, code: "agent.locked", details: { holder: "usr_other" } };
  await renderSignedIn(fake, panel);
  await confirmMove(user);
  const section = await progress();
  expect(await within(section).findByRole("alert")).toHaveTextContent("Somebody else is editing this agent.");
  // Asked again once the lock is gone, from Versions.
  fake.agentMigrationRefusal = null;
  await user.click(within(section).getByRole("button", { name: "Try again" }));
  expect(await within(section).findByText(/Version 2 was made from version 1/)).toBeVisible();
});

test("move_to_the_current_release_says_what_it_does_before_it_is_pressed_once_per_list", async () => {
  const fake = new FakeApi();
  const { agent, panel } = publishedAgent(fake);
  await renderSignedIn(fake, panel);
  const hint = await screen.findByText(/^Move to the current release makes a new version from the one you choose/);
  expect(hint).toBeVisible();
  // What is true of the move: platform tools only, and live once the tests pass (not unconditionally).
  expect(hint).toHaveTextContent("with the engine and platform tools this server runs now, and makes it live once its tests pass.");
  expect(hint).toHaveTextContent("Use it after the server is updated; the version you choose is not changed.");
  expect(within(await row(1)).getByRole("button", { name: MOVE })).toHaveAccessibleDescription(hint.textContent ?? "");
  // Nothing was sent to say it.
  expect(fake.requestsTo(`/v1/agents/${agent.id}/versions/1/migrate`, "POST")).toHaveLength(0);
});

test("a_workflows_move_to_the_current_release_says_what_it_does_too", async () => {
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  await renderSignedIn(fake, () => <WorkflowVersions workflow={fake.workflows.row(wf.id)!} />);
  const hint = await screen.findByText(/^Move to the current release makes a new version/);
  expect(within(await row(1)).getByRole("button", { name: MOVE })).toHaveAccessibleDescription(hint.textContent ?? "");
});

test("move_to_the_current_release_is_hidden_from_a_viewer", async () => {
  const fake = new FakeApi();
  const { panel } = publishedAgent(fake);
  fake.me.role = "viewer";
  await renderSignedIn(fake, panel);
  await row(1);
  expect(screen.queryByRole("button", { name: "Move to the current release" })).toBeNull();
  // Nor is a line about a button the person does not have.
  expect(screen.queryByText(/^Move to the current release makes/)).toBeNull();
});

const assertions = [{ type: "contains" as const, path: "summary", text: "story", case_sensitive: false }];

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
  await confirmMove(user);
  const gaps = await within(await progress()).findByRole("list", { name: /These are missing/ });
  expect(within(gaps).getByText("The quick agent in step classify uses a setting the engine in this release does not support.")).toBeVisible();
  expect(within(gaps).getByText("The tool package oaf/builtin is not in this release.")).toBeVisible();
  expect(fake.workflows.versions.get(wf.id)).toHaveLength(1);
  await user.click(within(await progress()).getByRole("button", { name: "Close" }));
  page.unmount();

  fake.workflows.migrationRefusal = null;
  await renderSignedIn(fake, view);
  await confirmMove(user);
  expect(await within(await progress()).findByText(/Version 2 was made from version 1/)).toBeVisible();
  expect(fake.workflows.lastMigration).toEqual({ workflowId: wf.id, version: 1, made: 2, reason: null });
  expect(fake.workflows.row(wf.id)!.published_version).toBe(2);
});

test("a_workflows_tests_are_followed_in_its_versions_with_a_link_to_each_finished_run", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  const quiet = fake.workflowSamples.plantTest(wf.id, { name: "Quiet week", input: {}, node_id: null, assertions });
  const busy = fake.workflowSamples.plantTest(wf.id, { name: "Busy week", input: {}, node_id: null, assertions });
  const tests: MigrationTests = { tests: [quiet.id, busy.id], failing: [quiet.id], state: "not_run" };
  fake.workflows.migrationTests = tests;
  await renderSignedIn(fake, () => <WorkflowVersions workflow={fake.workflows.row(wf.id)!} />);
  await confirmMove(user);
  const section = await progress();
  await waitFor(() => expect(within(section).getAllByTestId("migration-test")).toHaveLength(2));

  // Busy week has finished on the candidate; Quiet week is still going. An outcome of another
  // snapshot (a draft run) is not the candidate's.
  fake.workflowSamples.results.push(
    { id: "wtr_c", test_id: busy.id, run_id: "run_busy", test_snapshot_id: "tsnap_migration", passed: true, failures: [], created_at: new Date().toISOString() },
    { id: "wtr_d", test_id: quiet.id, run_id: "run_draft", test_snapshot_id: "snap_draft", passed: true, failures: [], created_at: new Date().toISOString() },
  );
  const link = await within(section).findByRole("link", { name: "View the run: Busy week" });
  expect(link).toHaveAttribute("href", "/runs/run_busy");
  const [first, second] = within(section).getAllByTestId("migration-test");
  expect(first).toHaveTextContent("Quiet week");
  expect(first).toHaveTextContent("Working");
  expect(within(first).queryByRole("link")).toBeNull();
  expect(second).toHaveTextContent("Passed");

  tests.state = "done";
  expect(await within(section).findByRole("heading", { name: "The tests did not pass on the current release" })).toBeVisible();
  expect(within(section).getAllByTestId("migration-test")[0]).toHaveTextContent("Failed");
  // Cancel leaves it as it was: nothing made.
  await user.click(within(section).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByTestId("migration-progress")).toBeNull());
  expect(fake.workflows.versions.get(wf.id)).toHaveLength(1);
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

test("only_a_validation_refusal_about_the_target_generation_reads_as_already_current", () => {
  const body = (code: string, details: Record<string, unknown>) => ({ error: { code, message: code, message_key: `errors.${code}`, details, request_id: "r" } });
  expect(alreadyCurrentOf(body("request.validation", { field: "target_generation" }))).toBe(true);
  expect(alreadyCurrentOf(body("request.validation", { field: "override_failing_tests" }))).toBe(false);
  expect(alreadyCurrentOf(body("request.validation", {}))).toBe(false);
  expect(alreadyCurrentOf(body("agent.stale_draft", { field: "target_generation" }))).toBe(false);
  expect(alreadyCurrentOf(null)).toBe(false);
});
