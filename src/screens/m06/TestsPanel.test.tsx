// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The profile's Tests tab, testing in the panel's Chat (slice C3c: never a modal) and publish with
 * failing tests (oaf-ui#18), over `FakeApi` at fast intervals.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { assertionProblems, assertionsOf, draftOf } from "./AssertionEditor";
import { failingTestsOf } from "./PublishDialog";
import { TestsPanel } from "./AgentTestsPanel";
import { TESTS_TAB } from "./TestsPanel";
import { AUTOSAVE, openSection, fillIn, publishAndConfirm } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5, ...AUTOSAVE };
/** The Tests tab at test speed: results read every 10 ms (a run in Chat is polled at the profile's `pollMs`). */
const FAST_TESTS = { ...TESTS_TAB, render: (p: Parameters<typeof TESTS_TAB.render>[0]) => <TestsPanel {...p} pollMs={10} /> };

async function openTests(fake: FakeApi, agentId: string) {
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agentId} {...FAST} extraTabs={[FAST_TESTS]} />);
  await openSection(user, "Tests");
  return user;
}

/**
 * Opening a draft takes no lock (oaf-ui#112), and there is no Edit button any more (slice C3b): the
 * first change takes it. A free draft offers its writing actions straight away; the action itself
 * takes the lock (`ensureLock`).
 */
const editing = async () => {
  await screen.findByRole("group", { name: "Test actions" });
};

/** The draft's composer in the panel's Chat. */
const draftComposer = () => within(screen.getByTestId("chat-draft")).getByLabelText("Your message");

test("test_lands_in_chat_on_draft_with_the_composer_focused_and_no_dialog", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Triage bot");
  const user = await openTests(fake, agent.id);
  await editing();

  await user.click(within(screen.getAllByRole("region", { name: "Tests" })[0]).getByRole("button", { name: "Test" }));
  // Decision 20: testing is the panel's Chat on Draft, never a modal.
  await waitFor(() => expect(screen.getByRole("tab", { name: /^Chat/ })).toHaveAttribute("aria-selected", "true"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByTestId("chat-draft")).toBeVisible();
  expect(within(screen.getByTestId("chat-draft")).getByTestId("composer-target")).toHaveTextContent("To: Draft");
  await waitFor(() => expect(draftComposer()).toHaveFocus());
  // Nothing is sent by itself.
  expect(fake.requestsTo(`/v1/agents/${agent.id}/test-runs`, "POST")).toHaveLength(0);
});

test("a_draft_run_streams_its_steps_in_the_chat_turn_and_is_saved_as_a_test", async () => {
  const fake = new FakeApi();
  fake.runOutcome = "tools";
  const agent = fake.draftAgent("Triage bot");
  const user = await openTests(fake, agent.id);
  await editing();
  await user.click(within(screen.getAllByRole("region", { name: "Tests" })[0]).getByRole("button", { name: "Test" }));
  await waitFor(() => expect(draftComposer()).toHaveFocus());
  await user.paste("Where is my order?");
  await user.click(within(screen.getByTestId("chat-draft")).getByRole("button", { name: "Send" }));

  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/test-runs`, "POST")).toHaveLength(1));
  expect(fake.requestsTo(`/v1/agents/${agent.id}/test-runs`, "POST")[0].body).toEqual({ input: { message: "Where is my order?" } });
  const runId = [...fake.runs.keys()].at(-1)!;
  const turn = await screen.findByTestId("draft-turn");
  // Steps are read as they happen, from the run's own cursor, and drawn compact in the turn.
  await waitFor(() => expect(within(turn).getByTestId("run-answer")).toHaveTextContent("Re: Where is my order?"));
  expect(fake.requestsTo(`/v1/runs/${runId}/events`, "GET").length).toBeGreaterThan(1);
  const steps = within(turn).getByTestId("draft-steps");
  // Compact: the latest five steps, the rest one click away.
  expect(within(steps).getAllByTestId("draft-step")).toHaveLength(5);
  expect(within(steps).queryByText("files.list")).toBeNull();
  await user.click(within(steps).getByRole("button", { name: /^Show all \d+ steps$/ }));
  expect(within(steps).getAllByTestId("trace-tool")[0]).toHaveTextContent("files.list");
  // The way to the whole trace.
  expect(within(turn).getByRole("link", { name: "Open the run" })).toHaveAttribute("href", `/runs/${runId}`);
  // The diagram keeps the path the run took: in by the conversation, out to the answer.
  // (after its moment live on the diagram, MIN_LIVE_MS).
  await waitFor(() => expect(document.querySelector('[data-run="run"]')).not.toBeNull(), { timeout: 5000 });

  await user.click(within(turn).getByRole("button", { name: "Save as test" }));
  expect(await within(turn).findByText(/Saved as Test 1\./)).toBeVisible();
  expect(fake.requestsTo(`/v1/agents/${agent.id}/tests/from-run`, "POST")[0].body).toEqual({ run_id: runId });
  await openSection(user, "Tests");
  const saved = await screen.findAllByTestId("saved-test");
  expect(saved).toHaveLength(1);
  expect(saved[0]).toHaveTextContent(/Test 1.*Not run.*Where is my order\?.*Exact fields/);
}, 20_000);

test("run_in_chat_sends_a_saved_tests_message_to_the_draft", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Triage bot");
  fake.plantAgentTest(agent.id, { name: "Refund", input: { message: "I want a refund" }, assertions: [{ type: "contains", path: "answer", text: "refund", case_sensitive: false }] });
  const user = await openTests(fake, agent.id);
  await editing();
  await user.click(await screen.findByRole("button", { name: "Run in Chat: Refund" }));

  // The person chose to run this test: its message is sent, once.
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/test-runs`, "POST")).toHaveLength(1));
  expect(fake.requestsTo(`/v1/agents/${agent.id}/test-runs`, "POST")[0].body).toEqual({ input: { message: "I want a refund" } });
  expect(screen.getByRole("tab", { name: /^Chat/ })).toHaveAttribute("aria-selected", "true");
  const turn = await screen.findByTestId("draft-turn");
  expect(turn).toHaveTextContent("I want a refund");
  await waitFor(() => expect(within(turn).getByTestId("run-answer")).toHaveTextContent("Re: I want a refund"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("save_as_test_is_not_offered_without_the_lock", async () => {
  const fake = new FakeApi();
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  const agent = fake.draftAgent("Triage bot");
  fake.plantLock(agent.id, "usr_2");
  const user = await openTests(fake, agent.id);
  await screen.findByText(/Bruno Díaz is editing/);
  expect(screen.queryByRole("button", { name: "New test" })).toBeNull();
  await user.click(within(screen.getAllByRole("region", { name: "Tests" })[0]).getByRole("button", { name: "Test" }));
  await waitFor(() => expect(draftComposer()).toHaveFocus());
  await user.paste("Hi");
  await user.keyboard("{Control>}{Enter}{/Control}");
  const turn = await screen.findByTestId("draft-turn");
  await waitFor(() => expect(within(turn).getByTestId("run-answer")).toBeVisible());
  expect(within(turn).queryByRole("button", { name: "Save as test" })).toBeNull();
});

test("publish_blocked_then_override_with_reason", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Triage bot");
  const testId = fake.plantAgentTest(agent.id, { name: "Greets politely", input: { message: "Hi" }, assertions: [{ type: "contains", path: "answer", text: "Hello", case_sensitive: false }] });
  const user = await openTests(fake, agent.id);
  await editing();

  // Confirmed once; failing tests turn the same step into the reason it needs, never a second dialog.
  const step = await publishAndConfirm(user);
  const dialog = await screen.findByRole("dialog", { name: "Publish with failing tests?" });
  expect(dialog).toBe(step);
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  expect(within(dialog).getByText("The agent's tests did not pass, so it was not published.")).toBeVisible();
  expect(within(dialog).getByRole("list", { name: "Failing tests" })).toHaveTextContent("Greets politely");
  expect(agent.state).toBe("draft");

  // The reason is required.
  await user.click(within(dialog).getByRole("button", { name: "Publish anyway" }));
  expect(within(dialog).getByText("Give a reason to publish anyway.")).toBeVisible();
  expect(fake.requestsTo(`/v1/agents/${agent.id}/publish`, "POST")).toHaveLength(1);

  await fillIn(user, within(dialog).getByLabelText("Why publish with failing tests?"), "Greeting copy is changing next week.");
  await user.click(within(dialog).getByRole("button", { name: "Publish anyway" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const publishes = fake.requestsTo(`/v1/agents/${agent.id}/publish`, "POST");
  expect(publishes).toHaveLength(2);
  expect(publishes[1].body).toEqual({ override_failing_tests: { reason: "Greeting copy is changing next week." } });
  expect(fake.lastPublishOverride).toEqual({ reason: "Greeting copy is changing next week.", failing: [testId] });
  expect(agent.state).toBe("published");
  // Published, the lock given back: Edit is still writable, as the next version, not a read-only dead
  // end (#597); with autosave there is no "Edit next version" step, the field is simply open.
  await user.click(await screen.findByRole("tab", { name: "Edit" }));
  expect(await screen.findByTestId("autosave-hint")).toHaveTextContent("as the next version");
  await openSection(user, "Configuration");
  expect(screen.getByLabelText("Instructions")).not.toHaveAttribute("readonly");
}, 20_000);

test("publish_with_passing_tests_asks_no_reason_and_other_refusals_stay_in_the_step", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Triage bot");
  const testId = fake.plantAgentTest(agent.id, { name: "Greets", input: { message: "Hi" }, assertions: [{ type: "contains", path: "answer", text: "Hi", case_sensitive: false }] });
  fake.plantAgentTestResult(agent.id, testId, true);
  fake.publishRefusal = { status: 409, code: "agent.model_lacks_capability" };
  const user = await openTests(fake, agent.id);
  await editing();
  const step = await publishAndConfirm(user);
  expect(await within(step).findByText("The chosen model cannot do what this agent asks of it.")).toBeVisible();
  expect(within(step).queryByRole("button", { name: "Publish anyway" })).toBeNull();
  fake.publishRefusal = null;
  await user.click(within(step).getByRole("button", { name: "Publish" }));
  await waitFor(() => expect(agent.state).toBe("published"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("run_tests_shows_pending_then_each_outcome_with_its_reason", async () => {
  const fake = new FakeApi();
  fake.testResultReads = 3;
  const agent = fake.draftAgent("Triage bot");
  const echoes = fake.plantAgentTest(agent.id, { name: "Echoes", input: { message: "ping" }, assertions: [{ type: "contains", path: "answer", text: "ping", case_sensitive: false }] });
  // An older outcome: the newest one is what the row shows.
  fake.plantAgentTestResult(agent.id, echoes, false);
  fake.plantAgentTest(agent.id, { name: "Says pong", input: { message: "ping" }, assertions: [{ type: "contains", path: "answer", text: "pong", case_sensitive: false }] });
  const user = await openTests(fake, agent.id);
  await editing();
  expect(await screen.findAllByText("Not run")).toHaveLength(1);
  expect(screen.getAllByTestId("saved-test")[0]).toHaveTextContent("Failed");

  await user.click(screen.getByRole("button", { name: "Run tests" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/tests/run`, "POST")).toHaveLength(1));
  await waitFor(() => {
    const rows = screen.getAllByTestId("saved-test");
    expect(rows[0]).toHaveTextContent("Passed");
    expect(rows[1]).toHaveTextContent("Failed");
  });
  expect(screen.getByRole("list", { name: "Why Says pong failed" })).toHaveTextContent("Assertion 1: The output does not contain the expected text.");
  // Pending outcomes were read again until they settled.
  expect(fake.requestsTo(`/v1/agents/${agent.id}/tests/results`, "GET").length).toBeGreaterThanOrEqual(3);
});

test("every_page_of_outcomes_is_read_so_a_test_run_long_ago_still_shows", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Triage bot");
  const old = fake.plantAgentTest(agent.id, { name: "Run long ago", input: { message: "a" }, assertions: [{ type: "contains", path: "answer", text: "a", case_sensitive: false }] });
  const busy = fake.plantAgentTest(agent.id, { name: "Run often", input: { message: "b" }, assertions: [{ type: "contains", path: "answer", text: "b", case_sensitive: false }] });
  fake.plantAgentTestResult(agent.id, old, true);
  // 205 newer outcomes of the other test push the first one onto the second page of 200.
  for (let i = 0; i < 205; i++) fake.plantAgentTestResult(agent.id, busy, false);
  await openTests(fake, agent.id);
  await waitFor(() => expect(screen.getAllByTestId("saved-test")[0]).toHaveTextContent(/Run long ago.*Passed/));
  expect(fake.requestsTo(`/v1/agents/${agent.id}/tests/results`, "GET").some((r) => r.query.get("cursor") !== null)).toBe(true);
});

test("an_outcome_of_an_earlier_revision_is_not_shown_as_current", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Triage bot");
  const testId = fake.plantAgentTest(agent.id, { name: "Greets", input: { message: "Hi" }, assertions: [{ type: "contains", path: "answer", text: "Hi", case_sensitive: false }] });
  fake.plantAgentTestResult(agent.id, testId, true);
  // The draft moved on after that run.
  fake.saveAsHolder(agent.id, { prompt: "Be brief." });
  const user = await openTests(fake, agent.id);
  await editing();
  const row = (await screen.findAllByTestId("saved-test"))[0];
  await waitFor(() => expect(within(row).getByTestId("test-result")).toHaveTextContent("Not run at this revision"));
  expect(row).not.toHaveTextContent("Passed");

  await user.click(screen.getByRole("button", { name: "Run tests" }));
  await waitFor(() => expect(within(screen.getAllByTestId("saved-test")[0]).getByTestId("test-result")).toHaveTextContent("Passed"));
});

test("editing_the_message_keeps_every_other_key_of_the_input", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Triage bot");
  const testId = fake.plantAgentTest(agent.id, { name: "Greets", input: { message: "Hi", locale: "es", channel: "web" }, assertions: [{ type: "contains", path: "answer", text: "Hi", case_sensitive: false }] });
  const user = await openTests(fake, agent.id);
  await editing();
  await user.click(await screen.findByRole("button", { name: "Edit Greets" }));
  const form = await screen.findByRole("region", { name: "Edit test" });
  await user.clear(within(form).getByLabelText("Message"));
  await fillIn(user, within(form).getByLabelText("Message"), "Hola");
  await user.click(within(form).getByRole("button", { name: "Save test" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/tests/${testId}`, "PATCH")).toHaveLength(1));
  expect((fake.requestsTo(`/v1/agents/${agent.id}/tests/${testId}`, "PATCH")[0].body as { input: unknown }).input).toEqual({ message: "Hola", locale: "es", channel: "web" });
}, 20_000);

test("reviewer_assertions_show_as_unavailable_and_cannot_be_added", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Triage bot");
  fake.plantAgentTest(agent.id, {
    name: "Tone",
    input: { message: "Hi" },
    assertions: [{ type: "reviewer_judges", reviewer: { kind: "agent", id: "agt_rev", version: 2 }, criteria: "Friendly" }],
  });
  const user = await openTests(fake, agent.id);
  await editing();
  const row = (await screen.findAllByTestId("saved-test"))[0];
  expect(within(row).getByText("A reviewer agent judges (unavailable for now)")).toBeVisible();

  await user.click(within(row).getByRole("button", { name: "Edit Tone" }));
  const form = await screen.findByRole("region", { name: "Edit test" });
  expect(within(form).getByText("Unavailable for now")).toBeVisible();
  expect(within(form).getByText(/Criteria: Friendly/)).toBeVisible();
  await user.click(within(form).getByRole("button", { name: "Add an assertion" }));
  await user.click(within(form).getByRole("combobox", { name: "Assertion 2" }));
  expect(await screen.findByRole("option", { name: "A reviewer agent judges (not available yet)" })).toHaveAttribute("aria-disabled", "true");
});

test("a_test_is_written_with_each_assertion_kind_and_the_draft_is_reread", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Triage bot");
  const user = await openTests(fake, agent.id);
  await editing();
  const reads = () => fake.requestsTo(`/v1/agents/${agent.id}`, "GET").length;
  const before = reads();

  await user.click(screen.getByRole("button", { name: "New test" }));
  const form = await screen.findByRole("region", { name: "New test" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await fillIn(user, within(form).getByLabelText(/^Name/), "Order status");
  await fillIn(user, within(form).getByLabelText("Message"), "Where is order 42?");
  await fillIn(user, within(form).getByLabelText("Text it must contain"), "42");
  await user.click(within(form).getByRole("button", { name: "Add an assertion" }));
  await user.click(within(form).getByRole("combobox", { name: "Assertion 2" }));
  await user.click(await screen.findByRole("option", { name: "Exact fields" }));
  const fields = within(form).getByLabelText("Expected fields");
  await user.click(within(form).getByRole("button", { name: "Save test" }));
  // `{ }` has no field: refused here, nothing sent.
  expect(within(form).getByText("Enter a JSON object with at least one field.")).toBeVisible();
  expect(fake.requestsTo(`/v1/agents/${agent.id}/tests`, "POST")).toHaveLength(0);
  await user.clear(fields);
  await user.click(fields);
  await user.paste('{"status": "shipped"}');
  await user.click(within(form).getByRole("button", { name: "Save test" }));

  await waitFor(() => expect(screen.queryByRole("region", { name: "New test" })).toBeNull());
  // Back to the list, focus on the button that opened the form.
  await waitFor(() => expect(screen.getByRole("button", { name: "New test" })).toHaveFocus());
  expect(fake.requestsTo(`/v1/agents/${agent.id}/tests`, "POST")[0].body).toEqual({
    name: "Order status",
    input: { message: "Where is order 42?" },
    assertions: [
      { type: "contains", path: "answer", text: "42", case_sensitive: false },
      { type: "exact_fields", fields: { status: "shipped" } },
    ],
  });
  await waitFor(() => expect(reads()).toBeGreaterThan(before));
  expect(await screen.findByText("Order status")).toBeVisible();
}, 20_000);

test("tests_are_run_only_with_agent_test", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.plantAgentTest(agent.id, { name: "Echoes", input: { message: "ping" }, assertions: [{ type: "contains", path: "answer", text: "ping", case_sensitive: false }] });
  // A viewer has no Edit tab, and so no Tests section, Test or Run tests (decision 15).
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} extraTabs={[FAST_TESTS]} />);
  await screen.findByRole("tab", { name: "Chat" });
  expect(screen.queryByRole("tab", { name: "Edit" })).toBeNull();
  expect(screen.queryByText("Echoes")).toBeNull();
  expect(screen.queryByRole("button", { name: "Test" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Run tests" })).toBeNull();
});

test("assertion_drafts_round_trip_and_bad_json_is_a_problem", () => {
  const assertions = [
    { type: "exact_fields" as const, fields: { a: 1 } },
    { type: "contains" as const, path: "answer", text: "x", case_sensitive: true },
    { type: "matches_schema" as const, schema: { type: "object" } },
    { type: "reviewer_judges" as const, reviewer: { kind: "agent" as const, id: "agt_r", version: 1 }, criteria: "c" },
  ];
  expect(assertionsOf(assertions.map(draftOf))).toEqual(assertions);
  expect(assertionProblems([{ type: "exact_fields", fieldsText: "[1]" }, { type: "matches_schema", schemaText: "{" }, { type: "contains", path: " ", text: "x", caseSensitive: false }])).toEqual([
    "agents.tests.problem_fields",
    "agents.tests.problem_schema",
    "agents.tests.problem_path",
  ]);
  expect(failingTestsOf({ error: { code: "agent.tests_failed", message: "", message_key: "", details: { failing_tests: ["atst_1"] }, request_id: "" } })).toEqual(["atst_1"]);
  expect(failingTestsOf({ error: { code: "agent.locked", message: "", message_key: "", details: {}, request_id: "" } })).toBeNull();
});
