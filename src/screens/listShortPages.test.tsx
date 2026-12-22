// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Every list that pages with `next_cursor`, over pages the service may answer: one with no rows that
 * still has a cursor, and one with fewer rows than asked for and a cursor (`shortPages.testing.ts`).
 * An empty page with a cursor is read on from, a few times at most (`readPage`), and never shown as an
 * empty list; a short page keeps its way to the rest.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../api/fake";
import { MAX_EMPTY_FOLLOWS } from "../api/paging";
import { renderSignedIn } from "./harness";
import AgentsList from "./m06/AgentsList";
import AgentProfile from "./m06/AgentProfile";
import { openSection } from "./m06/agentPageTest";
import WorkflowList from "./m08/WorkflowList";
import { WorkflowRunsTab } from "./m08/WorkflowRunsTab";
import { WorkflowVersions } from "./m08/WorkflowVersions";
import PendingActions from "./m09/PendingActions";
import RunPage from "./m09/RunPage";
import RunsList from "./m09/RunsList";
import { openRunDetails } from "./m09/runPage.testing";
import NotificationChannels from "./m13/NotificationChannels";
import Directory from "./operator/Directory";
import AlertRules from "./settings/AlertRules";
import { cursorsRead, emptyPagesFirst, shortFirstPage } from "./shortPages.testing";

afterEach(() => window.history.pushState(null, "", "/"));

const FIND = { timeout: 5_000 };
const NONE_HERE = "Nothing to show here yet. There is more further on.";

// ---- Workflows ---------------------------------------------------------------------------------

function twoWorkflows() {
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  fake.workflows.draft("Invoice check");
  return fake;
}

const workflowCards = () => within(screen.getByRole("list", { name: "Workflows" })).getAllByRole("listitem");

test("workflows: an empty first page with a cursor is read on from, and the workflows show instead of No workflows yet", async () => {
  const fake = twoWorkflows();
  emptyPagesFirst(fake, "/v1/workflows", 2);
  await renderSignedIn(fake, () => <WorkflowList />);
  await screen.findByRole("list", { name: "Workflows" }, FIND);
  expect(workflowCards()).toHaveLength(2);
  expect(screen.queryByRole("heading", { name: "No workflows yet" })).toBeNull();
  expect(cursorsRead(fake, "/v1/workflows")).toEqual([null, "empty_1", "empty_2"]);
});

test("workflows: a short first page with a cursor keeps Next page, which brings the rest", async () => {
  const fake = twoWorkflows();
  shortFirstPage(fake, "/v1/workflows");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowList />);
  await screen.findByRole("list", { name: "Workflows" }, FIND);
  expect(workflowCards()).toHaveLength(1);
  const next = screen.getByRole("button", { name: "Next page" });
  expect(next).toBeEnabled();
  await user.click(next);
  await waitFor(() => expect(cursorsRead(fake, "/v1/workflows")).toContain("short_rest"));
  await waitFor(() => expect(workflowCards()).toHaveLength(1));
  expect(screen.getByRole("button", { name: "Previous page" })).toBeEnabled();
});

test("workflows: pages that stay empty with a cursor stop after the bound and offer Next page, not the empty state", async () => {
  const fake = twoWorkflows();
  emptyPagesFirst(fake, "/v1/workflows", Infinity);
  await renderSignedIn(fake, () => <WorkflowList />);
  expect(await screen.findByText(NONE_HERE, undefined, FIND)).toBeVisible();
  expect(screen.queryByRole("heading", { name: "No workflows yet" })).toBeNull();
  expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
  expect(cursorsRead(fake, "/v1/workflows")).toHaveLength(1 + MAX_EMPTY_FOLLOWS);
  // Not "nothing matches": nothing is announced for a page that has more after it.
  expect(screen.getByTestId("no-match-status")).toHaveTextContent("");
});

test("workflows: a search whose pages stay empty with a cursor is not called a no match", async () => {
  const fake = twoWorkflows();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowList />);
  await screen.findByRole("list", { name: "Workflows" }, FIND);
  emptyPagesFirst(fake, "/v1/workflows", Infinity);
  await user.type(screen.getByRole("searchbox", { name: "Search workflows" }), "Invoice");
  expect(await screen.findByText(NONE_HERE, undefined, FIND)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
  await new Promise((resolve) => setTimeout(resolve, 700));
  expect(screen.getByTestId("no-match-status")).toHaveTextContent("");
});

test("workflows: no rows and no cursor is still No workflows yet", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <WorkflowList />);
  expect(await screen.findByRole("heading", { name: "No workflows yet" }, FIND)).toBeVisible();
  expect(screen.queryByText(NONE_HERE)).toBeNull();
});

// ---- Agents ------------------------------------------------------------------------------------

function twoAgents() {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Triage bot" });
  fake.publishAgent({ name: "Report bot" });
  return fake;
}

const agentCards = () => within(screen.getByRole("list", { name: "Agents" })).getAllByRole("listitem");

test("agents: an empty first page with a cursor is read on from, and the agents show instead of No agents yet", async () => {
  const fake = twoAgents();
  emptyPagesFirst(fake, "/v1/agents");
  await renderSignedIn(fake, () => <AgentsList />);
  await screen.findByRole("list", { name: "Agents" }, FIND);
  expect(agentCards()).toHaveLength(2);
  expect(screen.queryByRole("heading", { name: "No agents yet" })).toBeNull();
});

test("agents: a short first page with a cursor keeps Next page", async () => {
  const fake = twoAgents();
  shortFirstPage(fake, "/v1/agents");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentsList />);
  await screen.findByRole("list", { name: "Agents" }, FIND);
  expect(agentCards()).toHaveLength(1);
  await user.click(screen.getByRole("button", { name: "Next page" }));
  await waitFor(() => expect(cursorsRead(fake, "/v1/agents")).toContain("short_rest"));
  expect(await screen.findByRole("button", { name: "Previous page" })).toBeEnabled();
});

test("agents: pages that stay empty with a cursor offer Next page, not No agents yet", async () => {
  const fake = twoAgents();
  emptyPagesFirst(fake, "/v1/agents", Infinity);
  await renderSignedIn(fake, () => <AgentsList />);
  expect(await screen.findByText(NONE_HERE, undefined, FIND)).toBeVisible();
  expect(screen.queryByRole("heading", { name: "No agents yet" })).toBeNull();
  expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
});

// ---- Runs --------------------------------------------------------------------------------------

function twoRuns() {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.plantRun({ agentId: agent.id });
  fake.plantRun({ agentId: agent.id });
  return fake;
}

const runRows = () => within(screen.getByRole("table", { name: "Runs" })).getAllByRole("row").slice(1);

test("runs: an empty first page with a cursor is read on from, and the runs show instead of No runs yet", async () => {
  const fake = twoRuns();
  emptyPagesFirst(fake, "/v1/runs");
  await renderSignedIn(fake, () => <RunsList />);
  await screen.findByRole("table", { name: "Runs" }, FIND);
  await waitFor(() => expect(runRows()).toHaveLength(2));
  expect(screen.queryByRole("heading", { name: "No runs yet" })).toBeNull();
});

test("runs: pages that stay empty with a cursor offer Older, not No runs yet", async () => {
  const fake = twoRuns();
  emptyPagesFirst(fake, "/v1/runs", Infinity);
  await renderSignedIn(fake, () => <RunsList />);
  expect(await screen.findByTestId("runs-page-hidden", undefined, FIND)).toBeVisible();
  expect(screen.queryByRole("heading", { name: "No runs yet" })).toBeNull();
  expect(screen.getByRole("button", { name: "Older" })).toBeEnabled();
});

test("runs: a short first page with a cursor keeps Older", async () => {
  const fake = twoRuns();
  shortFirstPage(fake, "/v1/runs");
  await renderSignedIn(fake, () => <RunsList />);
  await screen.findByRole("table", { name: "Runs" }, FIND);
  await waitFor(() => expect(runRows()).toHaveLength(1));
  expect(screen.getByRole("button", { name: "Older" })).toBeEnabled();
});

// ---- Requests that wait (pending actions) -------------------------------------------------------

function twoWaiting() {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Report bot" });
  fake.plantWaitingRun({ agentId: agent.id, action: { subject: "Send the weekly report" } });
  fake.plantWaitingRun({ agentId: agent.id, action: { subject: "Send the monthly report" } });
  return fake;
}

test("requests: an empty first page with a cursor is read on from, and nothing says Nothing is waiting on you", async () => {
  const fake = twoWaiting();
  emptyPagesFirst(fake, "/v1/pending-actions");
  await renderSignedIn(fake, () => <PendingActions />);
  const table = await screen.findByRole("table", { name: "Requests" }, FIND);
  await waitFor(() => expect(within(table).getAllByRole("row").slice(1)).toHaveLength(2));
  expect(screen.queryByText("Nothing is waiting on you")).toBeNull();
});

test("requests: pages that stay empty with a cursor offer Next page, not Nothing is waiting on you", async () => {
  const fake = twoWaiting();
  emptyPagesFirst(fake, "/v1/pending-actions", Infinity);
  await renderSignedIn(fake, () => <PendingActions />);
  expect(await screen.findByText(NONE_HERE, undefined, FIND)).toBeVisible();
  expect(screen.queryByText("Nothing is waiting on you")).toBeNull();
  expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
});

test("requests: a short first page with a cursor keeps Next page", async () => {
  const fake = twoWaiting();
  shortFirstPage(fake, "/v1/pending-actions");
  await renderSignedIn(fake, () => <PendingActions />);
  const table = await screen.findByRole("table", { name: "Requests" }, FIND);
  await waitFor(() => expect(within(table).getAllByRole("row").slice(1)).toHaveLength(1));
  expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
});

// ---- Recent alerts -----------------------------------------------------------------------------

function twoAlerts() {
  const fake = new FakeApi();
  fake.me.role = "admin";
  const rule = fake.plantAlertRule({ condition: "workflow_failed" });
  fake.plantAlert(rule, { subjectId: "wf_one" });
  fake.plantAlert(rule, { subjectId: "wf_two" });
  return fake;
}

test("recent alerts: an empty first page with a cursor is read on from, and the alerts show", async () => {
  const fake = twoAlerts();
  emptyPagesFirst(fake, "/v1/alerts");
  await renderSignedIn(fake, () => <AlertRules />);
  expect(await screen.findByText("wf_one", undefined, FIND)).toBeVisible();
  expect(screen.queryByText("No alerts have been raised.")).toBeNull();
});

test("recent alerts: pages that stay empty with a cursor offer Next page, not No alerts have been raised", async () => {
  const fake = twoAlerts();
  emptyPagesFirst(fake, "/v1/alerts", Infinity);
  await renderSignedIn(fake, () => <AlertRules />);
  expect(await screen.findByText(NONE_HERE, undefined, FIND)).toBeVisible();
  expect(screen.queryByText("No alerts have been raised.")).toBeNull();
  expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
});

test("recent alerts: a short first page with a cursor keeps Next page", async () => {
  const fake = twoAlerts();
  shortFirstPage(fake, "/v1/alerts");
  await renderSignedIn(fake, () => <AlertRules />);
  await screen.findByRole("heading", { name: "Recent alerts" }, FIND);
  expect(await screen.findByRole("button", { name: "Next page" }, FIND)).toBeEnabled();
});

// ---- Operator directory ------------------------------------------------------------------------

function twoAccounts() {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  fake.directoryUsers = ["Ada", "Grace"].map((name, i) => ({
    id: `usr_${i + 10}`,
    name,
    email: `${name.toLowerCase()}@example.test`,
    state: "active" as const,
    two_factor_enrolled: false,
    last_sign_in_at: null,
    memberships: [],
  }));
  return fake;
}

test("directory: an empty first page with a cursor is read on from, and the accounts show", async () => {
  const fake = twoAccounts();
  emptyPagesFirst(fake, "/v1/operator/directory/users");
  await renderSignedIn(fake, () => <Directory view="users" />);
  expect(await screen.findByText("Grace", undefined, FIND)).toBeVisible();
  expect(screen.queryByText("There are no accounts yet.")).toBeNull();
});

test("directory: pages that stay empty with a cursor offer Show more, not There are no accounts yet", async () => {
  const fake = twoAccounts();
  emptyPagesFirst(fake, "/v1/operator/directory/users", Infinity);
  await renderSignedIn(fake, () => <Directory view="users" />);
  expect(await screen.findByText(NONE_HERE, undefined, FIND)).toBeVisible();
  expect(screen.queryByText("There are no accounts yet.")).toBeNull();
  expect(screen.getByRole("button", { name: "Show more" })).toBeEnabled();
});

test("directory: a short first page with a cursor keeps Show more, which brings the rest", async () => {
  const fake = twoAccounts();
  shortFirstPage(fake, "/v1/operator/directory/users");
  await renderSignedIn(fake, () => <Directory view="users" />);
  expect(await screen.findByText("Ada", undefined, FIND)).toBeVisible();
  expect(screen.queryByText("Grace")).toBeNull();
  await userEvent.setup().click(screen.getByRole("button", { name: "Show more" }));
  expect(await screen.findByText("Grace")).toBeVisible();
});

// ---- Notification channels ---------------------------------------------------------------------

function twoChannels() {
  const fake = new FakeApi();
  fake.notifications.configureMattermost("https://chat.example.com");
  fake.notifications.plantChannel("mattermost", "person.1");
  fake.notifications.plantChannel("mattermost", "person.2");
  return fake;
}

test("notification channels: an empty first page with a cursor is read on from", async () => {
  const fake = twoChannels();
  emptyPagesFirst(fake, "/v1/me/notification-channels");
  await renderSignedIn(fake, () => <NotificationChannels />);
  expect(await screen.findByText("person.2", undefined, FIND)).toBeVisible();
});

test("notification channels: a short first page with a cursor keeps Load more, which brings the rest", async () => {
  const fake = twoChannels();
  shortFirstPage(fake, "/v1/me/notification-channels");
  await renderSignedIn(fake, () => <NotificationChannels />);
  expect(await screen.findByText("person.1", undefined, FIND)).toBeVisible();
  expect(screen.queryByText("person.2")).toBeNull();
  await userEvent.setup().click(screen.getByRole("button", { name: "Load more" }));
  expect(await screen.findByText("person.2")).toBeVisible();
});

// ---- An agent's notes, conversations and versions ----------------------------------------------

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };

function agentWithMemory() {
  const fake = new FakeApi();
  fake.me.role = "builder";
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  agent.memory = { conversation: true, notes: true, notes_scope: "agent" };
  fake.plantNote(agent.id, "The customer prefers email.");
  fake.plantNote(agent.id, "Invoices go to finance.");
  fake.plantThread(agent.id, "thread-one");
  fake.plantThread(agent.id, "thread-two");
  return { fake, agentId: agent.id };
}

async function openMemory(fake: FakeApi, agentId: string) {
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agentId} {...FAST} />);
  await openSection(user, "Memory");
  return user;
}

test("notes: an empty first page with a cursor is read on from, and the notes show instead of No notes yet", async () => {
  const { fake, agentId } = agentWithMemory();
  emptyPagesFirst(fake, `/v1/agents/${agentId}/notes`);
  await openMemory(fake, agentId);
  const list = await screen.findByRole("list", { name: "Notes" }, FIND);
  await waitFor(() => expect(within(list).getAllByTestId("note")).toHaveLength(2));
  expect(screen.queryByText("No notes yet.")).toBeNull();
});

test("notes: pages that stay empty with a cursor offer Show more notes, not No notes yet", async () => {
  const { fake, agentId } = agentWithMemory();
  emptyPagesFirst(fake, `/v1/agents/${agentId}/notes`, Infinity);
  await openMemory(fake, agentId);
  expect(await screen.findByRole("button", { name: "Show more notes" }, FIND)).toBeVisible();
  expect(screen.queryByText("No notes yet.")).toBeNull();
});

test("notes: a short first page with a cursor keeps Show more notes", async () => {
  const { fake, agentId } = agentWithMemory();
  shortFirstPage(fake, `/v1/agents/${agentId}/notes`);
  const user = await openMemory(fake, agentId);
  const list = await screen.findByRole("list", { name: "Notes" }, FIND);
  expect(within(list).getAllByTestId("note")).toHaveLength(1);
  await user.click(screen.getByRole("button", { name: "Show more notes" }));
  await waitFor(() => expect(within(screen.getByRole("list", { name: "Notes" })).getAllByTestId("note")).toHaveLength(2));
});

test("conversations: pages that stay empty with a cursor are not No conversations yet", async () => {
  const { fake, agentId } = agentWithMemory();
  emptyPagesFirst(fake, `/v1/agents/${agentId}/threads`, Infinity);
  await openMemory(fake, agentId);
  await screen.findByRole("list", { name: "Notes" }, FIND);
  await waitFor(() => expect(screen.getAllByText(NONE_HERE).length).toBeGreaterThan(0));
  expect(screen.queryByText("No conversations yet.")).toBeNull();
});

test("conversations: an empty first page with a cursor is read on from, and the conversations show", async () => {
  const { fake, agentId } = agentWithMemory();
  emptyPagesFirst(fake, `/v1/agents/${agentId}/threads`);
  await openMemory(fake, agentId);
  expect(await screen.findByText("thread-two", undefined, FIND)).toBeVisible();
  expect(screen.queryByText("No conversations yet.")).toBeNull();
});

test("agent versions: pages that stay empty with a cursor are not Not published yet", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  emptyPagesFirst(fake, `/v1/agents/${agent.id}/versions`, Infinity);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(user, "Versions");
  expect(await screen.findByText(NONE_HERE, undefined, FIND)).toBeVisible();
  expect(screen.queryByText("Not published yet. Each publish adds a version here.")).toBeNull();
  expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
});

// ---- A run's files -----------------------------------------------------------------------------

test("run files: pages that stay empty with a cursor are not This run produced no files", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.plantRunFile(runId, { name: "report.md" });
  emptyPagesFirst(fake, "/v1/files", Infinity);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={60_000} />);
  // Beside the answer: the way to the rest, rather than nothing.
  expect(await screen.findByTestId("run-answer-files-more", undefined, FIND)).toBeVisible();
  const details = await openRunDetails();
  expect(await within(details).findByRole("button", { name: "Show more files" })).toBeVisible();
  expect(within(details).queryByText("This run produced no files.")).toBeNull();
});

test("run files: an empty first page with a cursor is read on from, and the file shows", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.plantRunFile(runId, { name: "report.md" });
  emptyPagesFirst(fake, "/v1/files");
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={60_000} />);
  const details = await openRunDetails();
  expect((await within(details).findAllByText("report.md", undefined, FIND)).length).toBeGreaterThan(0);
  expect(within(details).queryByText("This run produced no files.")).toBeNull();
});

// ---- A workflow's runs and versions ------------------------------------------------------------

test("workflow runs: pages that stay empty with a cursor offer Next page, not No runs yet", async () => {
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Fresh");
  emptyPagesFirst(fake, "/v1/runs", Infinity);
  await renderSignedIn(fake, () => <WorkflowRunsTab workflow={wf} />);
  const section = await screen.findByTestId("workflow-runs", undefined, FIND);
  expect(await within(section).findByText(NONE_HERE, undefined, FIND)).toBeVisible();
  expect(screen.queryByTestId("workflow-runs-empty")).toBeNull();
  expect(within(section).getByRole("button", { name: "Next page" })).toBeEnabled();
});

test("workflow versions: pages that stay empty with a cursor offer Next page, not Not published yet", async () => {
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Order sync");
  fake.workflows.publishAsSomebody(wf.id);
  emptyPagesFirst(fake, `/v1/workflows/${wf.id}/versions`, Infinity);
  await renderSignedIn(fake, () => <WorkflowVersions workflow={fake.workflows.row(wf.id)!} />);
  const panel = await screen.findByTestId("workflow-versions", undefined, FIND);
  expect(await within(panel).findByText(NONE_HERE, undefined, FIND)).toBeVisible();
  expect(within(panel).queryByText("Not published yet. Each publish adds a version here.")).toBeNull();
  expect(within(panel).getByRole("button", { name: "Next page" })).toBeEnabled();
});

test("workflow versions: an empty first page with a cursor is read on from, and the version shows", async () => {
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Order sync");
  fake.workflows.publishAsSomebody(wf.id);
  emptyPagesFirst(fake, `/v1/workflows/${wf.id}/versions`);
  await renderSignedIn(fake, () => <WorkflowVersions workflow={fake.workflows.row(wf.id)!} />);
  const panel = await screen.findByTestId("workflow-versions", undefined, FIND);
  expect(await within(panel).findByText("Version 1", undefined, FIND)).toBeVisible();
});

// ---- What ran (the runs list's picker) ---------------------------------------------------------

test("what ran: an empty first page of agents with a cursor is read on from, and the agent is offered", async () => {
  const fake = twoRuns();
  emptyPagesFirst(fake, "/v1/agents");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunsList />);
  await screen.findByRole("table", { name: "Runs" }, FIND);
  await user.click(screen.getByRole("button", { name: /^What ran: / }));
  expect(await screen.findByRole("option", { name: "Triage bot" }, FIND)).toBeVisible();
});
