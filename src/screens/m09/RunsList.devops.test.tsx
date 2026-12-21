// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The runs list as a DevOps view: each row's type, its way back to the agent or the workflow, and who
 * started it (on each `listRuns` row: no read per run; a dash when the row does not say).
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { errorResponse, FakeApi } from "../../api/fake";
import { plantE1Run } from "../../api/fake.workflowRuns";
import { queryClientOf, renderSignedIn } from "../harness";
import RunsList, { RUNS_PAGE, RunsTable } from "./RunsList";
import { definitionHref, runTypeOf } from "./runsListType";
// The rows are a lazy chunk in the app; loaded here up front so a first render under load is not a race.
import "./RunsListRows";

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

test("test_runs_list_shows_a_dash_when_a_row_does_not_say_who_started_it", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  const said = fake.plantRun({ agentId: agent.id });
  const unsaid = fake.plantRun({ agentId: agent.id });
  // An oaf-api older than the change that put started_by on listRuns' rows: the row has none.
  fake.on("GET", "/v1/runs", async (req) => {
    const page = (await (await fake.answerUnheld(req)).json()) as { items: { id: string; started_by?: unknown }[]; next_cursor: string | null };
    for (const item of page.items) if (item.id === unsaid) delete item.started_by;
    return new Response(JSON.stringify(page), { headers: { "content-type": "application/json" } });
  }, 5);
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(2));

  expect(within(rowOf(said)).getByTestId("run-started-by")).toHaveAttribute("data-kind", "user");
  const dash = within(rowOf(unsaid)).getByTestId("run-started-by");
  expect(dash).toHaveAttribute("data-state", "unknown");
  expect(dash).toHaveTextContent("—");
  expect(dash).toHaveTextContent("Not known");
});

test("test_runs_list_never_reads_a_run_to_learn_who_started_it_across_pages_and_refreshes", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  // Runs still going: the list reads itself again every `refreshMs`.
  const ids = Array.from({ length: RUNS_PAGE + 2 }, () => fake.plantRun({ agentId: agent.id }));
  let reads = 0;
  for (const id of ids) {
    fake.on("GET", `/v1/runs/${id}`, (req) => {
      reads += 1;
      return fake.answerUnheld(req);
    }, 10);
  }
  let listed = 0;
  fake.on("GET", "/v1/runs", (req) => {
    listed += 1;
    return fake.answerUnheld(req);
  }, 100);
  await renderSignedIn(fake, () => <RunsTable refreshMs={20} />);
  const user = userEvent.setup();
  const named = () => expect(screen.getAllByTestId("run-started-by").every((c) => c.getAttribute("data-kind") === "user")).toBe(true);
  await waitFor(() => expect(rows()).toHaveLength(RUNS_PAGE));
  named();
  const before = listed;
  await waitFor(() => expect(listed).toBeGreaterThanOrEqual(before + 2));

  await user.click(screen.getByRole("button", { name: "Older" }));
  await waitFor(() => expect(rows()).toHaveLength(2));
  named();
  expect(reads).toBe(0);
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
