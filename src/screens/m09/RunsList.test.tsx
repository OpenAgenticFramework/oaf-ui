// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { plantE1Run } from "../../api/fake.workflowRuns";
import RunsList, { RUNS_PAGE, RunsTable } from "./RunsList";

/** A runs row's way in, by the run it opens: its words are the run's title, not its id. */
function runLinkIn(container: HTMLElement, runId: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`a[href="/runs/${encodeURIComponent(runId)}"]`);
}

function rows() {
  return within(screen.getByRole("table", { name: "Runs" })).getAllByRole("row").slice(1);
}

/** Picks `option` from a Radix select, which is a listbox of options rather than a `<select>`. */
async function choose(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await user.click(screen.getByRole("combobox", { name }));
  await user.click(await screen.findByRole("option", { name: option }));
}

test("test_runs_list_shows_status_agent_and_start_resolving_each_agent_once", async () => {
  const fake = new FakeApi();
  const support = fake.publishAgent({ name: "Support bot" });
  const billing = fake.publishAgent({ name: "Billing helper" });
  const first = fake.plantRun({ agentId: support.id });
  fake.plantRun({ agentId: billing.id, outcome: "failed" });
  fake.plantRun({ agentId: support.id });
  fake.plantRun({ agentId: support.id });
  await renderSignedIn(fake, () => <RunsList />);

  await waitFor(() => expect(rows()).toHaveLength(4));
  // Newest first, and each agent by its name once `getAgent` has answered.
  await waitFor(() => expect(screen.getAllByTestId("run-agent").map((c) => c.textContent)).toEqual(["Support bot", "Support bot", "Billing helper", "Support bot"]));
  // One read per distinct agent, however many runs name it (StrictMode mounts twice; the cache holds).
  expect(fake.requestsTo(`/v1/agents/${support.id}`, "GET")).toHaveLength(1);
  expect(fake.requestsTo(`/v1/agents/${billing.id}`, "GET")).toHaveLength(1);

  const last = rows()[3];
  expect(runLinkIn(last, first)).toBeVisible();
  expect(last.querySelector("[data-run-status]")?.getAttribute("data-run-status")).toBe("queued");
  expect(within(last).getByText("Queued")).toBeVisible();
  expect(last.querySelector("time")?.getAttribute("dateTime")).toBe(fake.runs.get(first)!.run.started_at);

  // The row leads to the run.
  await userEvent.setup().click(runLinkIn(last, first)!);
  expect(window.location.pathname).toBe(`/runs/${first}`);
});

test("test_runs_list_filters_by_status_through_the_service", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  const failed = fake.plantRun({ agentId: agent.id, outcome: "failed" });
  // Play the failing run to its end, so its status is `failed` in the list.
  fake.runs.get(failed)!.position = fake.runs.get(failed)!.script.length;
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(2));

  await choose(user, "Status", "Failed");
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(runLinkIn(rows()[0], failed)).toBeVisible();
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("status")).toBe("failed");

  // A filter that matches nothing says so, rather than showing the empty workspace's teaching.
  await choose(user, "Status", "Cancelled");
  expect(await screen.findByRole("heading", { name: "No runs match" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "No runs yet" })).toBeNull();
});

test("test_runs_list_pages_with_the_service_cursor", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const ids = Array.from({ length: RUNS_PAGE + 3 }, () => fake.plantRun({ agentId: agent.id }));
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(RUNS_PAGE));

  await user.click(screen.getByRole("button", { name: "Next page" }));
  await waitFor(() => expect(rows()).toHaveLength(3));
  // The oldest three, newest first.
  expect(rows().map((r) => r.getAttribute("data-run-id"))).toEqual([ids[2], ids[1], ids[0]]);
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("cursor")).toBe(`rcur_${RUNS_PAGE}`);
  await user.click(screen.getByRole("button", { name: "Previous page" }));
  await waitFor(() => expect(rows()).toHaveLength(RUNS_PAGE));
});

test("test_runs_list_empty_state_teaches", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <RunsList />);
  expect(await screen.findByRole("heading", { name: "No runs yet" })).toBeVisible();
  // The page keeps its own title above the empty state.
  expect(screen.getByRole("heading", { level: 1, name: "Runs" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Read more" })).toHaveAttribute("href", expect.stringMatching(/\/help\/runs\.md$/));
});

test("filter_runs_by_time_through_the_service", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  // The fake's clock starts days back; one run started a minute ago is the only recent one.
  fake.plantRun({ agentId: agent.id });
  const recent = fake.plantRun({ agentId: agent.id, startedAt: new Date(Date.now() - 60_000).toISOString() });
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(2));

  const before = Date.now();
  await choose(user, "Started", "In the last hour");
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(runLinkIn(rows()[0], recent)).toBeVisible();
  // The bound is an hour back from when it was chosen, sent as the service's `started_after`.
  const since = Date.parse(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("started_after")!);
  expect(before - 3600_000 - since).toBeLessThanOrEqual(0);
  expect(Date.now() - 3600_000 - since).toBeGreaterThanOrEqual(0);

  // Back to any time sends no bound at all.
  await choose(user, "Started", "Any time");
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("started_after")).toBeNull();
});

test("a time filter that matches nothing says so, not the empty workspace's teaching", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(1));
  await choose(user, "Started", "In the last hour");
  expect(await screen.findByRole("heading", { name: "No runs match" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "No runs yet" })).toBeNull();
});

test("a_run_that_has_not_ended_is_read_again_until_it_has", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <RunsTable agentId={agent.id} refreshMs={30} />);
  const status = () => rows()[0].querySelector("[data-run-status]")?.getAttribute("data-run-status");
  await waitFor(() => expect(status()).toBe("queued"));
  // The run moves on elsewhere (its own page reading its events), and the list catches up by itself.
  for (let i = 0; i < 10; i += 1)
    await fake.fetch(`http://api.test/v1/runs/${runId}/events?after=${fake.runs.get(runId)!.epoch}.${fake.runs.get(runId)!.events.length}`, {
      headers: { authorization: `Bearer ${fake.lastToken}` },
    });
  await waitFor(() => expect(status()).toBe("succeeded"));
  // And once every run on the page has ended, the page is not read again.
  const reads = fake.requestsTo("/v1/runs", "GET").length;
  await new Promise((r) => setTimeout(r, 150));
  expect(fake.requestsTo("/v1/runs", "GET").length).toBe(reads);
});

test("filter_runs_by_workflow_through_the_service_and_one_of_agent_or_workflow_at_a_time", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  const { workflowId, runId } = plantE1Run(fake);
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(2));

  await choose(user, "Workflow", "Support intake");
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(runLinkIn(rows()[0], runId)).toBeVisible();
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("workflow_id")).toBe(workflowId);
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("agent_id")).toBeNull();

  // A run is one or the other: choosing an agent lets go of the workflow.
  await choose(user, "Agent", "Support bot");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("agent_id")).toBe(agent.id));
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("workflow_id")).toBeNull();
  expect(screen.getByRole("combobox", { name: "Workflow" })).toHaveTextContent("All workflows");
});

test("the_header_links_to_needs_you_with_how_many_wait", async () => {
  const fake = new FakeApi();
  fake.plantWaitingRun();
  fake.plantWaitingRun();
  fake.plantPendingAction({ status: "approved" });
  await renderSignedIn(fake, () => <RunsList />);
  const link = await screen.findByRole("link", { name: "Needs you (2)" });
  expect(link).toHaveAttribute("href", "/runs/pending");
});

test("needs_you_has_no_count_when_nothing_waits", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(fake.requestsTo("/v1/pending-actions", "GET").length).toBeGreaterThan(0));
  expect(await screen.findByRole("link", { name: "Needs you" })).toHaveAttribute("href", "/runs/pending");
});

test("a_row_is_titled_by_what_ran_how_and_when_with_the_id_under_it", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  const runId = fake.plantRun({ agentId: agent.id });
  const { runId: flowRun, workflowId } = plantE1Run(fake);
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(2));

  const row = (id: string) => rows().find((r) => r.getAttribute("data-run-id") === id)!;
  await waitFor(() => expect(within(row(runId)).getByTestId("run-title")).toHaveTextContent(/^Triage bot · Manual · /));
  expect(runLinkIn(row(runId), runId)).toHaveTextContent(/^Triage bot/);
  expect(runLinkIn(row(runId), runId)).not.toHaveTextContent(runId);
  expect(within(row(runId)).getByTestId("run-id")).toHaveTextContent(runId);
  // The workflow is named from the workflow filter's own list: no read of its own.
  await waitFor(() => expect(within(row(flowRun)).getByTestId("run-workflow")).toHaveTextContent("Support intake"));
  expect(fake.requestsTo(`/v1/workflows/${workflowId}`, "GET")).toHaveLength(0);
});

test("a_name_that_cannot_be_read_says_agent_run_or_workflow_run_never_the_id", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Gone bot" });
  const runId = fake.plantRun({ agentId: agent.id });
  const { runId: flowRun } = plantE1Run(fake);
  const refused = (code: string, status: number) => async () =>
    new Response(JSON.stringify({ error: { code, message: "no", message_key: `errors.${code}`, details: {}, request_id: "r" } }), { status });
  fake.on("GET", `/v1/agents/${agent.id}`, refused("agent.not_found", 404), 10);
  fake.on("GET", "/v1/workflows", refused("auth.forbidden", 403), 10);
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(2));

  const row = (id: string) => rows().find((r) => r.getAttribute("data-run-id") === id)!;
  await waitFor(() => expect(within(row(runId)).getByTestId("run-agent")).toHaveTextContent("Agent run"));
  expect(within(row(flowRun)).getByTestId("run-workflow")).toHaveTextContent("Workflow run");
  expect(within(row(runId)).getByTestId("run-title")).not.toHaveTextContent(runId);
});
