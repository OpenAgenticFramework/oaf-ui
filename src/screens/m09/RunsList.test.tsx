// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { expect, onTestFinished, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { plantE1Run } from "../../api/fake.workflowRuns";
import RunPage from "./RunPage";
import RunsList, { RUNS_PAGE, RunsTable } from "./RunsList";
import { liveSeconds } from "./RunsListRows";
import { WHAT_RAN_PAGE } from "./WhatRanPicker";

/** A runs row's way in, by the run it opens: its words are the run's title, not its id. */
function runLinkIn(container: HTMLElement, runId: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`a[href="/runs/${encodeURIComponent(runId)}"]`);
}

function rows() {
  return within(screen.getByRole("table", { name: "Runs" })).getAllByRole("row").slice(1);
}

/** Picks `option` from the Status or Started menu, by the filter's name ("Status", "Started"). */
async function choose(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await user.click(screen.getByRole("button", { name: new RegExp(`^${name}: `) }));
  await user.click(await screen.findByRole("menuitemradio", { name: option }));
}

/** Picks an agent or a workflow (or "All agents and workflows") from What ran. */
async function pickWhatRan(user: ReturnType<typeof userEvent.setup>, option: string) {
  await user.click(screen.getByRole("button", { name: /^What ran: / }));
  await user.click(await screen.findByRole("option", { name: option }));
}

test("test_runs_list_shows_status_agent_and_start_naming_agents_from_the_list_never_by_id", async () => {
  const fake = new FakeApi();
  const support = fake.publishAgent({ name: "Support bot" });
  const billing = fake.publishAgent({ name: "Billing helper" });
  const first = fake.plantRun({ agentId: support.id });
  fake.plantRun({ agentId: billing.id, outcome: "failed" });
  fake.plantRun({ agentId: support.id });
  fake.plantRun({ agentId: support.id });
  await renderSignedIn(fake, () => <RunsList />);

  await waitFor(() => expect(rows()).toHaveLength(4));
  // Newest first, and each agent by its name from the list of agents the person may read.
  await waitFor(() => expect(screen.getAllByTestId("run-agent").map((c) => c.textContent)).toEqual(["Support bot", "Support bot", "Billing helper", "Support bot"]));
  // No agent is read by id (oaf-ui#142): one that may not be read would answer 403.
  expect(fake.requestsTo(`/v1/agents/${support.id}`, "GET")).toHaveLength(0);
  expect(fake.requestsTo(`/v1/agents/${billing.id}`, "GET")).toHaveLength(0);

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

  expect(screen.getByTestId("runs-pager")).toHaveTextContent(`1–${RUNS_PAGE}, newest first`);
  await user.click(screen.getByRole("button", { name: "Older" }));
  await waitFor(() => expect(rows()).toHaveLength(3));
  // The oldest three, newest first.
  expect(rows().map((r) => r.getAttribute("data-run-id"))).toEqual([ids[2], ids[1], ids[0]]);
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("cursor")).toBe(`rcur_${RUNS_PAGE}`);
  expect(screen.getByTestId("runs-pager")).toHaveTextContent(`${RUNS_PAGE + 1}–${RUNS_PAGE + 3}, newest first`);
  await user.click(screen.getByRole("button", { name: "Newer" }));
  await waitFor(() => expect(rows()).toHaveLength(RUNS_PAGE));
});

test("test_runs_list_empty_state_teaches", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <RunsList />);
  expect(await screen.findByRole("heading", { name: "No runs yet" })).toBeVisible();
  // The page keeps its own title above the empty state.
  expect(screen.getByRole("heading", { level: 1, name: "Runs" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Read more" })).toHaveAttribute("href", expect.stringMatching(/\/help\/runs\.md$/));
  // The one thing that fills it.
  expect(screen.getByRole("link", { name: "Go to Agents" })).toHaveAttribute("href", "/agents");
  // The list has the run pages' width (LAYOUT.md "Page widths"); its empty box keeps the reading width inside it.
  expect(document.querySelector("[data-page]")).toHaveAttribute("data-width", "wide");
  expect(screen.getByRole("heading", { name: "No runs yet" }).closest("[data-card-grid-empty]")).not.toBeNull();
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

  await pickWhatRan(user, "Support intake");
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(runLinkIn(rows()[0], runId)).toBeVisible();
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("workflow_id")).toBe(workflowId);
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("agent_id")).toBeNull();
  expect(screen.getByRole("button", { name: /^What ran: / })).toHaveTextContent("Support intake");

  // A run is one or the other: one picker, so choosing an agent lets go of the workflow.
  await pickWhatRan(user, "Support bot");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("agent_id")).toBe(agent.id));
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("workflow_id")).toBeNull();

  // Its × lets go of it.
  await user.click(screen.getByRole("button", { name: "Clear the filter Support bot" }));
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(screen.getByRole("button", { name: /^What ran: / })).toHaveTextContent("All agents and workflows");
});

test("the_header_links_to_needs_you_with_how_many_wait", async () => {
  const fake = new FakeApi();
  fake.plantWaitingRun();
  fake.plantWaitingRun();
  fake.plantPendingAction({ status: "approved" });
  await renderSignedIn(fake, () => <RunsList />);
  // One in the header from 600 px, one under the meta line on a phone (CSS picks; jsdom has both).
  // The count is the Needs you pill (solid, with its slow ring until seen), "2 waiting for you" when heard.
  const links = await screen.findAllByRole("link", { name: "Needs you 2 waiting for you" });
  expect(links).toHaveLength(2);
  for (const link of links) {
    expect(link).toHaveAttribute("href", "/runs/pending");
    expect(within(link).getByTestId("needs-you-count")).toHaveClass("bg-needs-you", "fb-ring-attention");
  }
});

test("at 200% text on a phone the Needs you under the meta line takes the page's edge and a card's date and type may wrap (oaf-ui#402)", async () => {
  const fake = new FakeApi();
  fake.plantRun({ agentId: fake.publishAgent({ name: "Triage bot" }).id });
  await renderSignedIn(fake, () => <RunsList />);
  const links = await screen.findAllByRole("link", { name: "Needs you" });
  // Only the one under the meta line (a phone's) asks the shell for the room the menu button keeps; the header's does not.
  expect(links.filter((link) => link.hasAttribute("data-phone-edge"))).toHaveLength(1);
  expect(links.find((link) => link.hasAttribute("data-phone-edge"))).toHaveClass("tablet:hidden", "flex-wrap", "min-w-0");
  const css = readFileSync("src/shell/shell.css", "utf8");
  expect(css).toMatch(/> :first-child > \[data-phone-edge\] \{\s*width: calc\(100% \+ var\(--oaf-shell-offset\)\);\s*margin-inline-start: calc\(-1 \* var\(--oaf-shell-offset\)\);/);
  // A card's date, type and way back wrap when the card is narrow; a table row keeps each on one line (from 600 px).
  await waitFor(() => expect(rows()).toHaveLength(1));
  for (const cell of [screen.getByTestId("run-type").closest("td")!, rows()[0].querySelector("td[data-slot=when]")!, screen.getByTestId("run-definition-link").closest("td")!]) {
    expect(cell).toHaveClass("@min-[600px]:whitespace-nowrap");
    expect(cell).not.toHaveClass("whitespace-nowrap");
  }
  expect(screen.getByTestId("run-type")).toHaveClass("@min-[600px]:whitespace-nowrap");
  expect(screen.getByTestId("run-type")).not.toHaveClass("whitespace-nowrap");
});

test("needs_you_has_no_count_when_nothing_waits", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(fake.requestsTo("/v1/pending-actions", "GET").length).toBeGreaterThan(0));
  for (const link of await screen.findAllByRole("link", { name: "Needs you" })) expect(link).toHaveAttribute("href", "/runs/pending");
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
  // The lists of what the person may read cannot be had: nothing is hidden on a guess, nothing is
  // read by id instead, and the rows say what kind of run they are.
  fake.on("GET", "/v1/workflows", refused("auth.forbidden", 403), 10);
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(2));

  const row = (id: string) => rows().find((r) => r.getAttribute("data-run-id") === id)!;
  await waitFor(() => expect(within(row(runId)).getByTestId("run-agent")).toHaveTextContent("Agent run"));
  expect(within(row(flowRun)).getByTestId("run-workflow")).toHaveTextContent("Workflow run");
  expect(within(row(runId)).getByTestId("run-title")).not.toHaveTextContent(runId);
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "GET")).toHaveLength(0);
  // A refusal is asked once, not once per row (StrictMode mounts twice).
  expect(fake.requests.filter((r) => r.path === "/v1/workflows" && r.query.get("limit") === "200").length).toBeLessThanOrEqual(2);
});

test("runs_list_shows_only_runs_the_person_may_open_and_reads_no_agent_by_id", async () => {
  // oaf-ui#142 (A8): a Builder sees other members' runs of agents they may not read. `listAgents`
  // answers only what they may read, so those runs are left out without asking for each agent.
  const fake = new FakeApi();
  const mine = fake.publishAgent({ name: "My bot" });
  const kept = fake.plantRun({ agentId: mine.id });
  // Somebody else's agent, which this person's `listAgents` does not answer.
  const hidden = fake.plantRun({ agentId: "agt_somebody_elses" });
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(rows()[0].getAttribute("data-run-id")).toBe(kept);
  expect(document.querySelector(`[data-run-id="${hidden}"]`)).toBeNull();
  expect(within(rows()[0]).getByTestId("run-agent")).toHaveTextContent("My bot");
  expect(fake.requests.filter((r) => r.method === "GET" && /^\/v1\/agents\/[^/]+$/.test(r.path))).toHaveLength(0);
});

test("another member's assistant run the service lists stays listed: the person may open it (oaf-ui#144, A8)", async () => {
  // Second login pass, checked on the instance: the 18 assistant runs listed to a Builder, 15 of them
  // another member's from before the account existed, each answered 200 to getRun and to its events.
  // The service lists only what the person may read, so nothing here hides them on a guess.
  const fake = new FakeApi();
  const theirs = fake.plantAssistantRun({ userId: "usr_other" }).runId;
  const mine = fake.plantAssistantRun().runId;
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(rows().map((r) => r.getAttribute("data-run-id")).sort()).toEqual([mine, theirs].sort());
  expect(runLinkIn(screen.getByRole("table", { name: "Runs" }), theirs)).not.toBeNull();
});

test("runs_list_filters_by_agent", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const other = fake.publishAgent({ name: "Other bot" });
  fake.plantRun({ agentId: agent.id });
  fake.plantRun({ agentId: other.id });
  await renderSignedIn(fake, () => <RunsList />);
  const table = await screen.findByRole("table", { name: "Runs" });
  await waitFor(() => expect(within(table).getAllByTestId("run-agent")).toHaveLength(2));
  const user = userEvent.setup();
  await pickWhatRan(user, "Other bot");
  await waitFor(() => expect(within(screen.getByRole("table", { name: "Runs" })).getAllByTestId("run-agent").map((c) => c.textContent)).toEqual(["Other bot"]));
  expect(fake.requests.filter((r) => r.path === "/v1/runs").at(-1)!.query.get("agent_id")).toBe(other.id);
});

test("what_ran_searches_on_the_service_pages_past_the_first_page_and_groups_agents_and_workflows", async () => {
  const fake = new FakeApi();
  for (let i = 1; i <= WHAT_RAN_PAGE + 3; i++) fake.publishAgent({ name: `Agent ${String(i).padStart(2, "0")}` });
  const far = fake.publishAgent({ name: "Zeta reporter" });
  fake.plantRun({ agentId: far.id });
  plantE1Run(fake);
  await renderSignedIn(fake, () => <RunsList />);
  await screen.findByRole("table", { name: "Runs" });
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /^What ran: / }));
  const list = await screen.findByRole("listbox", { name: "What ran" });
  // Agents and workflows in one list, each under its own name.
  await waitFor(() => expect(within(list).getByRole("group", { name: "Workflows" })).toHaveTextContent("Support intake"));
  expect(within(list).getByRole("group", { name: "Agents" })).toBeVisible();
  // Paging: the first page does not reach every agent, and Show more reads the next.
  await user.click(screen.getByRole("button", { name: "Show more" }));
  await waitFor(() => expect(fake.requests.filter((r) => r.path === "/v1/agents" && r.query.get("cursor") !== null).length).toBeGreaterThan(0));
  // Searching asks the service, so an agent on no loaded page is found; Enter picks the active one.
  await user.type(screen.getByRole("combobox", { name: "Find an agent or a workflow" }), "Zeta");
  await waitFor(() => expect(fake.requests.filter((r) => r.path === "/v1/agents").at(-1)!.query.get("q")).toBe("Zeta"));
  expect(fake.requests.filter((r) => r.path === "/v1/workflows").at(-1)!.query.get("q")).toBe("Zeta");
  await within(screen.getByRole("listbox", { name: "What ran" })).findByRole("option", { name: "Zeta reporter" });
  await user.keyboard("{ArrowDown}{Enter}");
  await waitFor(() => expect(fake.requests.filter((r) => r.path === "/v1/runs").at(-1)!.query.get("agent_id")).toBe(far.id));
  expect(screen.getByRole("button", { name: /^What ran: / })).toHaveTextContent("Zeta reporter");
});

test("a_row_says_how_long_an_ended_run_took_and_a_dash_while_it_goes_on", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const going = fake.plantRun({ agentId: agent.id });
  const ended = fake.plantRun({ agentId: agent.id });
  const state = fake.runs.get(ended)!;
  state.position = state.script.length;
  await renderSignedIn(fake, () => <RunsTable agentId={agent.id} refreshMs={60_000} />);
  await waitFor(() => expect(rows()).toHaveLength(2));
  const row = (id: string) => rows().find((r) => r.getAttribute("data-run-id") === id)!;
  await waitFor(() => expect(within(row(ended)).getByTestId("run-duration")).toHaveTextContent(/^\d+ (s|min|h)\b/));
  expect(within(row(going)).getByTestId("run-duration")).toHaveTextContent("—Not ended yet");
});

test("filters_that_leave_nothing_offer_clear_filters_which_brings_every_run_back", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(1));
  await pickWhatRan(user, "Support bot");
  await choose(user, "Status", "Timed out");
  const empty = await screen.findByTestId("runs-no-match");
  expect(within(empty).getByRole("heading", { name: "No runs match" })).toBeVisible();
  expect(empty).toHaveTextContent("Support bot has no run that matches.");
  // The DS no-match box, said once politely.
  await waitFor(() => expect(screen.getByTestId("no-match-status")).toHaveTextContent("No runs match"));
  // The phone's Filters button counts what is on.
  expect(screen.getByTestId("phone-filters")).toHaveTextContent("Filters (2)");
  await user.click(within(empty).getByRole("button", { name: "Clear filters" }));
  await waitFor(() => expect(rows()).toHaveLength(1));
  const last = fake.requestsTo("/v1/runs", "GET").at(-1)!.query;
  expect([last.get("agent_id"), last.get("status")]).toEqual([null, null]);
  expect(screen.getByTestId("phone-filters")).toHaveTextContent(/^Filters$/);
});

test("the_first_load_is_shaped_like_the_list", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  // The first read of the list is held until the skeleton has been seen.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("GET", "/v1/runs", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <RunsList />);
  const loading = await screen.findByTestId("runs-loading");
  expect(loading).toHaveAccessibleName("Loading runs");
  // Loading A: after 300 ms the label and neutral skeleton rows with their sheen, no pulsing grey.
  await waitFor(() => expect(within(loading).getByRole("status")).toHaveTextContent("Loading runs"));
  // Its status is spoken: not inside the busy placeholder.
  expect(within(loading).getByRole("status").closest("[aria-busy]")).toBeNull();
  expect(loading.querySelector("[aria-busy=true]")).not.toBeNull();
  expect(loading.querySelectorAll("[data-skeleton]").length).toBeGreaterThan(0);
  expect(loading.querySelector(".animate-pulse")).toBeNull();
  release();
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(screen.queryByTestId("runs-loading")).toBeNull();
});

test("filter runs by kind through the service (oaf-ui#224)", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  const { runId } = plantE1Run(fake);
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(2));

  await choose(user, "Kind", "Workflows");
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(runLinkIn(rows()[0], runId)).toBeVisible();
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("definition_kind")).toBe("workflow");

  await choose(user, "Kind", "All kinds");
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("definition_kind")).toBeNull();
});

test("filter runs to the ones I started through the service (oaf-ui#224)", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const mine = fake.plantRun({ agentId: agent.id });
  const theirs = fake.plantRun({ agentId: agent.id });
  fake.runs.get(theirs)!.run.started_by = { kind: "user", id: "usr_someone_else" };
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(2));

  await choose(user, "Started by", "Me");
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(runLinkIn(rows()[0], mine)).toBeVisible();
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("started_by")).toBe(fake.me.user_id);

  // Clear filters lets go of it with the rest.
  await choose(user, "Started by", "Anyone");
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("started_by")).toBeNull();
});

// ---- feedback states (approved 2026-12-20) -----------------------------------------------------------

test("a_working_runs_duration_counts_up_and_an_ended_or_unstarted_one_does_not", () => {
  const at = Date.parse("2026-12-21T10:00:00Z");
  const started = "2026-12-21T09:59:18Z";
  expect(liveSeconds({ status: "running", started_at: started, ended_at: null }, at)).toBe(42);
  expect(liveSeconds({ status: "starting", started_at: started, ended_at: null }, at)).toBe(42);
  // Waiting on a person, queued, or ended: no count.
  expect(liveSeconds({ status: "waiting", started_at: started, ended_at: null }, at)).toBeNull();
  expect(liveSeconds({ status: "queued", started_at: null, ended_at: null }, at)).toBeNull();
  expect(liveSeconds({ status: "succeeded", started_at: started, ended_at: "2026-12-21T09:59:30Z" }, at)).toBeNull();
});

test("a_run_that_ends_while_the_list_is_open_is_said_once_and_its_badge_arrives", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <RunsTable agentId={agent.id} refreshMs={30} />);
  const status = () => rows()[0].querySelector("[data-run-status]")?.getAttribute("data-run-status");
  await waitFor(() => expect(status()).toBe("queued"));
  expect(screen.getByTestId("runs-updated")).toBeEmptyDOMElement();
  fake.playRunToEnd(runId);
  await waitFor(() => expect(status()).toBe("succeeded"));
  await waitFor(() => expect(screen.getByTestId("runs-updated")).toHaveTextContent("Support bot: Done"));
  // The check draws in with one ring: the badge saw the run end.
  expect(rows()[0].querySelector('[data-state="done"]')).toHaveAttribute("data-arrived");
});

test("a_run_that_comes_onto_the_page_arrives_and_the_first_read_is_still", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <RunsTable agentId={agent.id} refreshMs={30} />);
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(rows()[0]).not.toHaveAttribute("data-fresh");
  fake.plantRun({ agentId: agent.id });
  await waitFor(() => expect(rows()).toHaveLength(2), { timeout: 3000 });
  expect(rows().filter((row) => row.hasAttribute("data-fresh"))).toHaveLength(1);
  expect(rows().find((row) => row.hasAttribute("data-fresh"))).toHaveClass("fb-enter");
});

test("while a starters name is read its cell shows a placeholder, never the kind it is about to replace", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on(
    "GET",
    "/v1/members",
    async (req) => {
      await held;
      return fake.answerUnheld(req);
    },
    100,
  );
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(1));
  // The fake's runs are started by the signed-in member, whose name is held.
  const cell = within(rows()[0]).getByTestId("run-started-by");
  expect(cell).toHaveAttribute("data-kind", "user");
  expect(cell).toHaveAttribute("data-state", "reading");
  expect(cell.querySelector("[data-skeleton]")).not.toBeNull();
  expect(cell).toHaveTextContent("Reading who started it");
  release();
  await waitFor(() => expect(within(rows()[0]).getByTestId("run-started-by")).not.toHaveAttribute("data-state"));
});

/** Opens the list at `/runs?since=…`, as Home's "See runs since" link does, and puts the address back after. */
function atAddress(search: string) {
  window.history.replaceState(null, "", `/runs${search}`);
  onTestFinished(() => window.history.replaceState(null, "", "/"));
}

test("an address with since lists the runs started since then, says so, and removing it shows them all", async () => {
  // Pinned to midday: the label gives the time alone for today and the date too before it, and "an hour ago"
  // falls on the day before in the first hour of the day, so the wall clock would pick the wording.
  vi.setSystemTime(new Date(2026, 11, 29, 12, 0, 0));
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  // The fake's clock starts days back; one run started a minute ago is the only one since the visit.
  fake.plantRun({ agentId: agent.id });
  const recent = fake.plantRun({ agentId: agent.id, startedAt: new Date(Date.now() - 60_000).toISOString() });
  const since = new Date(Date.now() - 3_600_000).toISOString();
  atAddress(`?since=${encodeURIComponent(since)}`);
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(runLinkIn(rows()[0], recent)).toBeVisible();
  // Sent as the service's `started_after`, the bound Home counted with.
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("started_after")).toBe(since);
  // Shown as the Started filter, in words, with its own way out.
  const started = screen.getByRole("button", { name: /^Started: Since / });
  expect(started).toHaveTextContent(/^Since \d/);
  await user.click(screen.getByRole("button", { name: /^Clear the filter Since / }));
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("started_after")).toBeNull();
  expect(screen.getByRole("button", { name: "Started: Any time" })).toBeVisible();
  // Out of the address too: a reload does not bring it back.
  expect(window.location.search).toBe("");
});

test("since is one of the Started choices, and another choice replaces it in the list and the address", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id, startedAt: new Date(Date.now() - 60_000).toISOString() });
  atAddress(`?since=${encodeURIComponent(new Date(Date.now() - 600_000).toISOString())}`);
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(1));
  await user.click(screen.getByRole("button", { name: /^Started: Since / }));
  expect(await screen.findByRole("menuitemradio", { name: /^Since / })).toHaveAttribute("aria-checked", "true");
  await user.click(screen.getByRole("menuitemradio", { name: "In the last 24 hours" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Started: In the last 24 hours" })).toBeVisible());
  expect(screen.queryByRole("button", { name: /^Clear the filter Since / })).toBeNull();
  // The window takes since's place in the address (oaf-ui#171).
  expect(window.location.search).toBe("?started=day");
});

test("a since that does not parse, or is ahead of now, is ignored", async () => {
  for (const bad of ["yesterday", new Date(Date.now() + 86_400_000).toISOString()]) {
    const fake = new FakeApi();
    const agent = fake.publishAgent({ name: "Support bot" });
    fake.plantRun({ agentId: agent.id });
    atAddress(`?since=${encodeURIComponent(bad)}`);
    const { unmount } = await renderSignedIn(fake, () => <RunsList />);
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("started_after")).toBeNull();
    expect(screen.getByRole("button", { name: "Started: Any time" })).toBeVisible();
    unmount();
  }
});

test("a filter of since that matches nothing says No runs match, and Clear filters takes since out of the list and the address", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  atAddress(`?since=${encodeURIComponent(new Date(Date.now() - 60_000).toISOString())}&x=1`);
  await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  const empty = await screen.findByRole("heading", { name: "No runs match" });
  expect(empty).toBeVisible();
  expect(screen.queryByRole("heading", { name: "No runs yet" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("started_after")).toBeNull();
  expect(screen.getByRole("button", { name: "Started: Any time" })).toBeVisible();
  // Out of the address, the rest of it kept: a reload does not bring since back.
  expect(window.location.search).toBe("?x=1");
});

test("Back or Forward to an address with since makes it the filter", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  const recent = fake.plantRun({ agentId: agent.id, startedAt: new Date(Date.now() - 60_000).toISOString() });
  atAddress("");
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(screen.getByRole("button", { name: "Started: Any time" })).toBeVisible();
  const since = new Date(Date.now() - 3_600_000).toISOString();
  act(() => {
    window.history.pushState(null, "", `/runs?since=${encodeURIComponent(since)}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(runLinkIn(rows()[0], recent)).toBeVisible();
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("started_after")).toBe(since);
  expect(screen.getByRole("button", { name: /^Started: Since / })).toBeVisible();
});

/** A run of `agentId` played to its end as failed, so the list shows it as Failed. */
function plantFailed(fake: FakeApi, agentId: string): string {
  const id = fake.plantRun({ agentId, outcome: "failed" });
  fake.runs.get(id)!.position = fake.runs.get(id)!.script.length;
  return id;
}

test("the status filter goes into the address, and a reload of that address opens the list filtered (oaf-ui#171)", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  const failed = plantFailed(fake, agent.id);
  atAddress("?x=1");
  const { unmount } = await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(2));
  await choose(user, "Status", "Failed");
  await waitFor(() => expect(rows()).toHaveLength(1));
  // In place, the rest of the address kept: no new history entry for a filter.
  await waitFor(() => expect(window.location.search).toBe("?x=1&status=failed"));
  unmount();

  // A reload, or the same link opened by someone else.
  const asked = fake.requestsTo("/v1/runs", "GET").length;
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(runLinkIn(rows()[0], failed)).toBeVisible();
  // Its very first read is already filtered.
  expect(fake.requestsTo("/v1/runs", "GET")[asked].query.get("status")).toBe("failed");
  expect(screen.getByRole("button", { name: /^Status: Failed/ })).toBeVisible();

  // Any status takes it out again.
  await choose(user, "Status", "Any status");
  await waitFor(() => expect(rows()).toHaveLength(2));
  await waitFor(() => expect(window.location.search).toBe("?x=1"));
});

test("an address with what ran, kind, started by and started opens the list with all of them", async () => {
  vi.setSystemTime(new Date(2026, 11, 29, 12, 0, 0));
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id, startedAt: new Date(Date.now() - 60_000).toISOString() });
  atAddress(`?agent=${agent.id}&kind=agent&started_by=me&started=day`);
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(1));
  const query = fake.requestsTo("/v1/runs", "GET")[0].query;
  expect(query.get("agent_id")).toBe(agent.id);
  expect(query.get("definition_kind")).toBe("agent");
  expect(query.get("started_by")).not.toBeNull();
  // A day back from when the address was opened.
  expect(Date.parse(query.get("started_after")!)).toBe(Date.now() - 86_400_000);
  // The agent is named from the agents the person may read: the address holds only its id.
  await waitFor(() => expect(screen.getByRole("button", { name: /^What ran: Support bot/ })).toBeVisible());
  expect(screen.getByRole("button", { name: "Started: In the last 24 hours" })).toBeVisible();
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "GET")).toHaveLength(0);
});

test("values the list does not know are ignored, as a plain /runs", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  atAddress("?status=broken&kind=robot&started_by=someone&started=decade&agent=a1&workflow=w1");
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(1));
  const query = fake.requestsTo("/v1/runs", "GET")[0].query;
  for (const name of ["status", "definition_kind", "started_by", "started_after", "agent_id", "workflow_id"]) expect(query.get(name)).toBeNull();
  expect(screen.getByRole("button", { name: /^Status: Any status/ })).toBeVisible();
});

test("Back or Forward to an address with a status makes it the filter", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  const failed = plantFailed(fake, agent.id);
  atAddress("");
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(2));
  act(() => {
    window.history.pushState(null, "", "/runs?status=failed");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(runLinkIn(rows()[0], failed)).toBeVisible();
  act(() => {
    window.history.pushState(null, "", "/runs");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(screen.getByRole("button", { name: /^Status: Any status/ })).toBeVisible();
});

test("an agent's Runs tab neither reads nor writes the address's filters", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  plantFailed(fake, agent.id);
  atAddress("?status=failed");
  await renderSignedIn(fake, () => <RunsTable agentId={agent.id} />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(2));
  await choose(user, "Status", "Queued");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("status")).toBe("queued"));
  expect(window.location.search).toBe("?status=failed");
});

test("a run page's Runs link goes back to the list with the filters it was left with", async () => {
  window.sessionStorage.clear();
  onTestFinished(() => window.sessionStorage.clear());
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  const failed = plantFailed(fake, agent.id);
  atAddress("");
  const list = await renderSignedIn(fake, () => <RunsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(rows()).toHaveLength(2));
  await choose(user, "Status", "Failed");
  await waitFor(() => expect(window.location.search).toBe("?status=failed"));
  list.unmount();

  // The run, opened from the list: its one way back is the list as it was, not a bare /runs.
  window.history.pushState(null, "", `/runs/${failed}`);
  await renderSignedIn(fake, () => <RunPage runId={failed} />);
  const crumbs = await screen.findByTestId("run-crumbs");
  const back = crumbs.querySelector("a")!;
  expect(back).toHaveTextContent(/^Runs$/);
  expect(back).toHaveAttribute("href", "/runs?status=failed");
});

test("an address naming a workflow opens the list on its runs, by its name", async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { until: "end" });
  atAddress(`?workflow=${workflowId}`);
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "GET")[0].query.get("workflow_id")).toBe(workflowId));
  await waitFor(() => expect(screen.getByRole("button", { name: /^What ran: Support intake/ })).toBeVisible());
});

test("an address naming an agent or a workflow the person cannot read says so, in both languages", async () => {
  for (const [search, words] of [
    ["?agent=agt_0123abc", "An agent you can't see"],
    ["?workflow=wf_0123abc", "A workflow you can't see"],
  ] as const) {
    const fake = new FakeApi();
    atAddress(search);
    const { unmount } = await renderSignedIn(fake, () => <RunsList />);
    await waitFor(() => expect(screen.getByRole("button", { name: `What ran: ${words}` })).toBeVisible());
    unmount();
  }
  const es = (await import("../../i18n/lazy/runsList.json")).default.es.runs.list_v1;
  expect(es.what_ran_unseen_workflow).toBe("Un flujo de trabajo que no puedes ver");
});

test("an agent id without its prefix is ignored on its own too", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  atAddress("?agent=foo");
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(fake.requestsTo("/v1/runs", "GET")[0].query.get("agent_id")).toBeNull();
  expect(screen.getByRole("button", { name: /^What ran: All agents and workflows/ })).toBeVisible();
});

test("while the agents are read, What ran from the address says Loading and its robot waits", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: agent.id });
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  fake.on("GET", "/v1/agents", async () => {
    await held;
    return new Response(JSON.stringify({ items: [{ id: agent.id, name: "Support bot", current_version: 1 }], next_cursor: null }), { status: 200, headers: { "content-type": "application/json" } });
  });
  atAddress(`?agent=${agent.id}`);
  await renderSignedIn(fake, () => <RunsList />);
  const button = await screen.findByRole("button", { name: "What ran: Loading…" });
  expect(button.querySelector("[data-testid='agent-avatar']")).toHaveAttribute("data-pending", "true");
  // Nothing asks for the agent's robot by id while its list is out.
  expect(fake.requestsTo("/v1/agents/robots", "POST")).toHaveLength(0);
  release();
  await waitFor(() => expect(screen.getByRole("button", { name: /^What ran: Support bot/ })).toBeVisible());
});
