// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The runs list as a DevOps view: each row's type, its way back to the agent or the workflow, and who
 * started it (one `getRun` per row on the page, a few at a time, cached; a dash until then).
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { errorResponse, FakeApi } from "../../api/fake";
import { plantE1Run } from "../../api/fake.workflowRuns";
import { queryClientOf, renderSignedIn } from "../harness";
import RunsList, { RUNS_PAGE, RunsTable } from "./RunsList";
import { definitionHref, runTypeOf } from "./runsListType";
import { STARTER_PARALLEL } from "./runsListWho";

function rows() {
  return within(screen.getByRole("table", { name: "Runs" })).getAllByRole("row").slice(1);
}
const rowOf = (id: string) => rows().find((r) => r.getAttribute("data-run-id") === id)!;

type Actor = { kind: "user" | "api_key" | "run" | "publisher" | "system" | "assistant" | "job"; id: string };
function startedBy(fake: FakeApi, runId: string, actor: Actor) {
  fake.runs.get(runId)!.run.started_by = actor;
}

test("runTypeOf_reads_agent_workflow_builder_and_system_from_the_definition", () => {
  const of = (kind: string) => runTypeOf({ definition: { kind, id: "x", version: 1 } as never });
  expect(of("agent")).toBe("agent");
  expect(of("quick_agent")).toBe("agent");
  expect(of("workflow")).toBe("workflow");
  expect(of("assistant")).toBe("builder");
  expect(of("diagnostic")).toBe("system");
  expect(of("system")).toBe("system");
  expect(of("something_new")).toBe("system");
  expect(definitionHref({ definition: { kind: "agent", id: "agt 1", version: 1 } })).toBe("/agents/agt%201");
  expect(definitionHref({ definition: { kind: "workflow", id: "wf_1", version: 1 } })).toBe("/workflows/wf_1");
  expect(definitionHref({ definition: { kind: "assistant", id: "assistant", version: 1 } })).toBeNull();
});

test("test_runs_list_shows_each_rows_type_and_links_back_to_its_agent_or_workflow", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  const agentRun = fake.plantRun({ agentId: agent.id });
  const { runId: flowRun, workflowId } = plantE1Run(fake);
  const builderRun = fake.plantRun({ agentId: agent.id });
  fake.runs.get(builderRun)!.run.definition = { kind: "assistant", id: "assistant", version: 1 };
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(3));

  expect(within(rowOf(agentRun)).getByTestId("run-type")).toHaveTextContent("Agent");
  expect(within(rowOf(flowRun)).getByTestId("run-type")).toHaveTextContent("Workflow");
  expect(within(rowOf(builderRun)).getByTestId("run-type")).toHaveTextContent("Assistant");

  // Agent: its page. Workflow: its canvas. Named for assistive tech, the visible words first.
  const toAgent = within(rowOf(agentRun)).getByRole("link", { name: "Open agent Triage bot" });
  expect(toAgent).toHaveAttribute("href", `/agents/${agent.id}`);
  expect(toAgent).toHaveTextContent("Open agent");
  await waitFor(() => expect(within(rowOf(flowRun)).getByRole("link", { name: "Open workflow Support intake" })).toHaveAttribute("href", `/workflows/${workflowId}`));
  // An Assistant run is of neither: no way back.
  expect(within(rowOf(builderRun)).queryByTestId("run-definition-link")).toBeNull();

  // One link into the run, one back to what ran (Another-run links aside): a row is two tab stops.
  expect(within(rowOf(agentRun)).getAllByRole("link")).toHaveLength(2);
  await userEvent.setup().click(toAgent);
  expect(window.location.pathname).toBe(`/agents/${agent.id}`);
});

test("test_runs_list_has_real_column_headers_for_the_new_columns", async () => {
  const fake = new FakeApi();
  fake.plantRun({ agentId: fake.publishAgent({ name: "Triage bot" }).id });
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(1));
  const names = within(screen.getByRole("table", { name: "Runs" })).getAllByRole("columnheader").map((h) => h.textContent);
  expect(names).toEqual(expect.arrayContaining(["Type", "Run", "Started by", "Started", "Status"]));
});

test("test_runs_list_names_who_started_each_run_by_kind", async () => {
  const fake = new FakeApi();
  fake.members.push({ user_id: "usr_7", membership_id: "mbr_7", name: "Nina Ruiz", email: "nina@example.test", role: "operator", language: "en" });
  const agent = fake.publishAgent({ name: "Triage bot" });
  const byUser = fake.plantRun({ agentId: agent.id });
  const byKey = fake.plantRun({ agentId: agent.id });
  const byRun = fake.plantRun({ agentId: agent.id });
  const bySchedule = fake.plantRun({ agentId: agent.id });
  const byAssistant = fake.plantRun({ agentId: agent.id });
  const byPlatform = fake.plantRun({ agentId: agent.id });
  startedBy(fake, byUser, { kind: "user", id: "usr_7" });
  startedBy(fake, byKey, { kind: "api_key", id: "key_1" });
  startedBy(fake, byRun, { kind: "run", id: "run_parent" });
  startedBy(fake, bySchedule, { kind: "job", id: "job_1" });
  startedBy(fake, byAssistant, { kind: "assistant", id: "assistant" });
  startedBy(fake, byPlatform, { kind: "system", id: "system" });
  fake.on("GET", "/v1/api-keys", async () => new Response(JSON.stringify({ items: [{ api_key_id: "key_1", name: "ci-deploy", role: "operator", revoked: false, created_at: "2026-12-01T00:00:00Z", expires_at: "2027-12-01T00:00:00Z", last_used_at: null }] }), { headers: { "content-type": "application/json" } }), 5);
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(6));

  const who = (id: string) => within(rowOf(id)).getByTestId("run-started-by");
  await waitFor(() => expect(who(byUser)).toHaveTextContent("Nina Ruiz"));
  expect(who(byUser)).toHaveTextContent("Member");
  await waitFor(() => expect(who(byKey)).toHaveTextContent("ci-deploy"));
  expect(who(byKey)).toHaveTextContent("API key");
  await waitFor(() => expect(who(byRun)).toHaveTextContent("Another run"));
  // Every row's link reads "Another run"; its name carries the run's id, so a list of links tells them apart.
  expect(within(who(byRun)).getByRole("link", { name: "Another run, run_parent" })).toHaveAttribute("href", "/runs/run_parent");
  await waitFor(() => expect(who(bySchedule)).toHaveTextContent("Schedule"));
  await waitFor(() => expect(who(byAssistant)).toHaveTextContent("Assistant"));
  await waitFor(() => expect(who(byPlatform)).toHaveTextContent("System"));
});

test("test_runs_list_shows_a_dash_while_the_starter_loads_and_when_it_cannot_be_read", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  const slow = fake.plantRun({ agentId: agent.id });
  const refused = fake.plantRun({ agentId: agent.id });
  let release!: () => void;
  const gate = new Promise<void>((go) => (release = go));
  fake.on("GET", `/v1/runs/${slow}`, async (req) => {
    await gate;
    return fake.answerUnheld(req);
  });
  fake.failNext("GET", `/v1/runs/${refused}`, 403, "auth.forbidden");
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(2));

  await waitFor(() => expect(within(rowOf(refused)).getByTestId("run-started-by")).toHaveAttribute("data-state", "unknown"));
  expect(within(rowOf(slow)).getByTestId("run-started-by")).toHaveAttribute("data-state", "loading");
  expect(within(rowOf(slow)).getByTestId("run-started-by")).toHaveTextContent("—");
  release();
  await waitFor(() => expect(within(rowOf(slow)).getByTestId("run-started-by")).toHaveAttribute("data-kind", "user"));
});

test("test_runs_list_reads_each_visible_runs_starter_once_with_a_small_concurrency_cap", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  const ids = Array.from({ length: RUNS_PAGE + 3 }, () => fake.plantRun({ agentId: agent.id }));
  let flying = 0;
  let most = 0;
  const reads = new Map<string, number>();
  for (const id of ids) {
    fake.on("GET", `/v1/runs/${id}`, async (req) => {
      reads.set(id, (reads.get(id) ?? 0) + 1);
      flying += 1;
      most = Math.max(most, flying);
      await new Promise((r) => setTimeout(r, 5));
      flying -= 1;
      return fake.answerUnheld(req);
    }, 10);
  }
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(RUNS_PAGE));
  await waitFor(() => expect(screen.getAllByTestId("run-started-by").every((c) => c.getAttribute("data-kind") === "user")).toBe(true));

  expect(most).toBeLessThanOrEqual(STARTER_PARALLEL);
  expect(most).toBeGreaterThan(1);
  // Only the runs on the page, each once; the three on the next page are not asked.
  const shown = rows().map((r) => r.getAttribute("data-run-id")!);
  for (const id of shown) expect(reads.get(id)).toBe(1);
  const behind = ids.filter((id) => !shown.includes(id));
  expect(behind).toHaveLength(3);
  for (const id of behind) expect(reads.get(id)).toBeUndefined();
});

test("test_runs_list_does_not_read_a_starter_again_when_a_page_is_visited_again", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  const ids = Array.from({ length: RUNS_PAGE + 2 }, () => fake.plantRun({ agentId: agent.id }));
  const reads = new Map<string, number>();
  for (const id of ids) {
    fake.on("GET", `/v1/runs/${id}`, (req) => {
      reads.set(id, (reads.get(id) ?? 0) + 1);
      return fake.answerUnheld(req);
    }, 10);
  }
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  const settled = () => expect(screen.getAllByTestId("run-started-by").every((c) => c.getAttribute("data-kind") === "user")).toBe(true);
  await waitFor(() => expect(rows()).toHaveLength(RUNS_PAGE));
  await waitFor(settled);

  await user.click(screen.getByRole("button", { name: "Older" }));
  await waitFor(() => expect(rows()).toHaveLength(2));
  await waitFor(settled);
  await user.click(screen.getByRole("button", { name: "Newer" }));
  await waitFor(() => expect(rows()).toHaveLength(RUNS_PAGE));
  await waitFor(settled);

  expect(ids.length).toBe(RUNS_PAGE + 2);
  for (const id of ids) expect(reads.get(id)).toBe(1);
});

test("test_runs_list_does_not_ask_again_for_a_run_it_may_not_read_when_the_page_is_visited_again", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  const ids = Array.from({ length: RUNS_PAGE + 1 }, () => fake.plantRun({ agentId: agent.id }));
  // The newest run is on the first page: refused every time it is asked.
  const refused = ids[ids.length - 1];
  let asked = 0;
  fake.on("GET", `/v1/runs/${refused}`, async () => {
    asked += 1;
    return errorResponse(403, "auth.forbidden");
  }, 10);
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(RUNS_PAGE));
  await waitFor(() => expect(within(rowOf(refused)).getByTestId("run-started-by")).toHaveAttribute("data-state", "unknown"));

  await user.click(screen.getByRole("button", { name: "Older" }));
  await waitFor(() => expect(rows()).toHaveLength(1));
  await user.click(screen.getByRole("button", { name: "Newer" }));
  await waitFor(() => expect(rows()).toHaveLength(RUNS_PAGE));
  expect(within(rowOf(refused)).getByTestId("run-started-by")).toHaveAttribute("data-state", "unknown");
  expect(asked).toBe(1);
});

test("test_runs_list_hides_api_key_names_once_a_new_read_of_them_is_refused", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  const byKey = fake.plantRun({ agentId: agent.id });
  startedBy(fake, byKey, { kind: "api_key", id: "key_1" });
  let refuse = false;
  fake.on("GET", "/v1/api-keys", async () =>
    refuse
      ? errorResponse(403, "auth.forbidden")
      : new Response(JSON.stringify({ items: [{ api_key_id: "key_1", name: "ci-deploy", role: "operator", revoked: false, created_at: "2026-12-01T00:00:00Z", expires_at: "2027-12-01T00:00:00Z", last_used_at: null }] }), { headers: { "content-type": "application/json" } }), 5);
  await renderSignedIn(fake, () => <RunsList />);
  const who = () => within(rowOf(byKey)).getByTestId("run-started-by");
  await waitFor(() => expect(who()).toHaveTextContent("ci-deploy"));

  // A role change reads everything again; this time the key names are not the person's to read.
  refuse = true;
  await queryClientOf(fake).invalidateQueries();
  await waitFor(() => expect(who()).not.toHaveTextContent("ci-deploy"));
  expect(who()).toHaveTextContent("API key");
});

test("test_runs_list_hides_member_names_once_a_new_read_of_them_is_refused", async () => {
  const fake = new FakeApi();
  fake.members.push({ user_id: "usr_7", membership_id: "mbr_7", name: "Nina Ruiz", email: "nina@example.test", role: "operator", language: "en" });
  const agent = fake.publishAgent({ name: "Triage bot" });
  const byUser = fake.plantRun({ agentId: agent.id });
  startedBy(fake, byUser, { kind: "user", id: "usr_7" });
  await renderSignedIn(fake, () => <RunsList />);
  const who = () => within(rowOf(byUser)).getByTestId("run-started-by");
  await waitFor(() => expect(who()).toHaveTextContent("Nina Ruiz"));

  // A role change reads everything again; this time the member names are not the person's to read.
  fake.on("GET", "/v1/members", () => errorResponse(403, "auth.forbidden"), Infinity);
  await queryClientOf(fake).invalidateQueries();
  await waitFor(() => expect(who()).not.toHaveTextContent("Nina Ruiz"));
  expect(who()).toHaveTextContent("A member");
});

test("test_runs_list_refreshing_on_its_poll_does_not_read_the_starters_again", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  // Runs still going: the list reads itself again every `refreshMs`.
  const ids = Array.from({ length: 3 }, () => fake.plantRun({ agentId: agent.id }));
  const reads = new Map<string, number>();
  for (const id of ids) {
    fake.on("GET", `/v1/runs/${id}`, (req) => {
      reads.set(id, (reads.get(id) ?? 0) + 1);
      return fake.answerUnheld(req);
    }, 10);
  }
  let listed = 0;
  fake.on("GET", "/v1/runs", (req) => {
    listed += 1;
    return fake.answerUnheld(req);
  }, 10);
  await renderSignedIn(fake, () => <RunsTable refreshMs={20} />);
  await waitFor(() => expect(rows()).toHaveLength(3));
  await waitFor(() => expect(screen.getAllByTestId("run-started-by").every((c) => c.getAttribute("data-kind") === "user")).toBe(true));
  const before = listed;
  // Two more refreshes of the list.
  await waitFor(() => expect(listed).toBeGreaterThanOrEqual(before + 2));

  for (const id of ids) expect(reads.get(id)).toBe(1);
});

test("test_runs_list_never_reads_the_starter_of_a_row_that_left_the_screen_before_its_turn", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  const ids = Array.from({ length: RUNS_PAGE + 2 }, () => fake.plantRun({ agentId: agent.id, ended: true }));
  let release!: () => void;
  const gate = new Promise<void>((go) => (release = go));
  const reads = new Map<string, number>();
  for (const id of ids) {
    fake.on("GET", `/v1/runs/${id}`, async (req) => {
      reads.set(id, (reads.get(id) ?? 0) + 1);
      await gate;
      return fake.answerUnheld(req);
    }, 10);
  }
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(RUNS_PAGE));
  const firstPage = rows().map((r) => r.getAttribute("data-run-id")!);
  // The first few are in flight, held; the rest of the page waits its turn.
  await waitFor(() => expect(reads.size).toBe(STARTER_PARALLEL));

  await user.click(screen.getByRole("button", { name: "Older" }));
  await waitFor(() => expect(rows()).toHaveLength(2));
  const secondPage = rows().map((r) => r.getAttribute("data-run-id")!);
  release();
  await waitFor(() => expect(screen.getAllByTestId("run-started-by").every((c) => c.getAttribute("data-kind") === "user")).toBe(true));

  // Only the reads already in flight and the page now shown were made: the rows that left while waiting were not.
  const made = [...reads.keys()];
  expect(made).toHaveLength(STARTER_PARALLEL + secondPage.length);
  for (const id of secondPage) expect(reads.get(id)).toBe(1);
  expect(firstPage.filter((id) => reads.has(id))).toHaveLength(STARTER_PARALLEL);
});
