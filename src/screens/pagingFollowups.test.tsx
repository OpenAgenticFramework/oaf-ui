// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What a page with no rows but a `next_cursor` costs and says, past the lists themselves
 * (`listShortPages.test.tsx`): a run's file count, the reads a search makes while it is typed, the
 * reads the Memory tab makes on its own, and the screens that read one page to fill a choice or to
 * find one row.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../api/fake";
import { renderSignedIn } from "./harness";
import AcceptInvitation from "./m01/AcceptInvitation";
import AgentProfile from "./m06/AgentProfile";
import AgentsList from "./m06/AgentsList";
import { MAX_THREAD_READS } from "./m06/NotesPanel";
import NewAgentDialog from "./m06/NewAgentDialog";
import { openSection } from "./m06/agentPageTest";
import { THREADS_PAGE } from "./m06/ThreadsPanel";
import WorkflowList from "./m08/WorkflowList";
import RunPage from "./m09/RunPage";
import RunsList from "./m09/RunsList";
import Home from "./home/Home";
import { forgetUnstored } from "./m15/assistant";
import { emptyPagesFirst } from "./shortPages.testing";

afterEach(() => {
  window.history.replaceState(null, "", "/");
  forgetUnstored();
  sessionStorage.clear();
});

const FIND = { timeout: 5_000 };
const NONE_HERE = "Nothing to show here yet. There is more further on.";
const NO_ANSWER = "This run ended without an answer.";
const TYPED = "abcde";
/** Longer than any search waits for typing to stop. */
const SETTLE_MS = 700;

const settle = (ms = SETTLE_MS) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

/** The `q` of each read of `path` since the test began, `""` for none. */
const searchesRead = (fake: FakeApi, path: string) => fake.requestsTo(path, "GET").map((r) => r.query.get("q") ?? "");

// ---- 1. A run's kept files ---------------------------------------------------------------------

/** An agent run that ended with no answer to show (a summary-only run keeps no output): only its files say it made something. */
function runWithoutAnswer(fake: FakeApi): string {
  fake.publishAgent({ name: "Trial agent" });
  return fake.plantRun({ summaryOnly: true, ended: true });
}

test("run files: a run with no answer and no files says it ended without an answer", async () => {
  const fake = new FakeApi();
  const runId = runWithoutAnswer(fake);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={60_000} />);
  expect(await screen.findByText(NO_ANSWER, undefined, FIND)).toBeVisible();
});

test("run files: an empty first page of files with a cursor is not a count of none, so nothing says ended without an answer", async () => {
  const fake = new FakeApi();
  const runId = runWithoutAnswer(fake);
  fake.plantRunFile(runId, { name: "report.md" });
  emptyPagesFirst(fake, "/v1/files", Infinity);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={60_000} />);
  expect(await screen.findByTestId("run-answer-files-more", undefined, FIND)).toBeVisible();
  expect(screen.queryByText(NO_ANSWER)).toBeNull();
});

// ---- 2. Searches: typed, settled, and a stale one stopped -------------------------------------

test(`agents: typing "${TYPED}" against a service that only answers empty pages with a cursor reads for the settled search only`, async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Triage bot" });
  emptyPagesFirst(fake, "/v1/agents", Infinity);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentsList />);
  expect(await screen.findByText(NONE_HERE, undefined, FIND)).toBeVisible();
  const before = searchesRead(fake, "/v1/agents").length;
  await user.type(screen.getByRole("searchbox", { name: "Search agents" }), TYPED);
  await settle();
  const typed = searchesRead(fake, "/v1/agents").slice(before);
  expect(typed.every((q) => q === TYPED)).toBe(true);
  expect(typed).toHaveLength(6);
});

test(`workflows: typing "${TYPED}" against a service that only answers empty pages with a cursor reads for the settled search only`, async () => {
  const fake = new FakeApi();
  fake.workflows.draft("Invoice check");
  emptyPagesFirst(fake, "/v1/workflows", Infinity);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowList />);
  expect(await screen.findByText(NONE_HERE, undefined, FIND)).toBeVisible();
  const before = searchesRead(fake, "/v1/workflows").length;
  await user.type(screen.getByRole("searchbox", { name: "Search workflows" }), TYPED);
  await settle();
  const typed = searchesRead(fake, "/v1/workflows").slice(before);
  expect(typed.every((q) => q === TYPED)).toBe(true);
  expect(typed).toHaveLength(6);
});

test(`what ran: typing "${TYPED}" against services that only answer empty pages with a cursor reads for the settled search only`, async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.plantRun({ agentId: agent.id });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunsList />);
  await screen.findByRole("table", { name: "Runs" }, FIND);
  emptyPagesFirst(fake, "/v1/agents", Infinity);
  emptyPagesFirst(fake, "/v1/workflows", Infinity);
  await user.click(screen.getByRole("button", { name: /^What ran: / }));
  const search = await screen.findByRole("combobox", { name: "Find an agent or a workflow" }, FIND);
  await settle();
  const before = { agents: searchesRead(fake, "/v1/agents").length, workflows: searchesRead(fake, "/v1/workflows").length };
  await user.type(search, TYPED);
  await settle();
  const typed = [...searchesRead(fake, "/v1/agents").slice(before.agents), ...searchesRead(fake, "/v1/workflows").slice(before.workflows)];
  expect(typed.every((q) => q === TYPED)).toBe(true);
  expect(typed).toHaveLength(12);
});

test("agents: leaving the list while its empty pages are still being followed stops following them", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Triage bot" });
  // Every page empty with a cursor, and each one slow enough to leave while the next is due.
  fake.on(
    "GET",
    "/v1/agents",
    async (req) => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      const at = Number(/^empty_(\d+)$/.exec(req.query.get("cursor") ?? "")?.[1] ?? 0);
      return new Response(JSON.stringify({ items: [], next_cursor: `empty_${at + 1}` }), { headers: { "content-type": "application/json" } });
    },
    100,
  );
  const shown = await renderSignedIn(fake, () => <AgentsList />);
  const followed = () => fake.requestsTo("/v1/agents", "GET").filter((r) => r.query.get("cursor") !== null).length;
  await waitFor(() => expect(followed()).toBeGreaterThanOrEqual(1), FIND);
  shown.unmount();
  const atLeaving = fake.requestsTo("/v1/agents", "GET").length;
  await settle(1_500);
  // The read in flight may land; none starts after it.
  expect(fake.requestsTo("/v1/agents", "GET").length).toBeLessThanOrEqual(atLeaving);
});

// ---- 3. The Memory tab's own reads -------------------------------------------------------------

test("memory: conversations that only answer empty pages with a cursor cost a bounded number of reads for opening the tab", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  agent.memory = { conversation: true, notes: true, notes_scope: "agent" };
  fake.plantNote(agent.id, "The customer prefers email.");
  fake.plantThread(agent.id, "thread-one");
  emptyPagesFirst(fake, `/v1/agents/${agent.id}/threads`, Infinity);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} lockRenewMs={40} lockPollMs={25} pollMs={5} />);
  await openSection(user, "Memory");
  await screen.findByRole("list", { name: "Notes" }, FIND);
  await settle(1_500);
  // The tab's own reads (50 a page); the chat's thread list reads 20 a page and is not the tab's.
  const reads = fake.requestsTo(`/v1/agents/${agent.id}/threads`, "GET").filter((r) => r.query.get("limit") === String(THREADS_PAGE)).length;
  expect(reads).toBeLessThanOrEqual(MAX_THREAD_READS);
  expect(screen.queryByText("No conversations yet.")).toBeNull();
});

// ---- 4. Screens that read one page ---------------------------------------------------------------

test("copy from: an empty first page of agents with a cursor is read on from, and the agent is offered", async () => {
  const fake = new FakeApi();
  fake.draftAgent("Research a topic");
  emptyPagesFirst(fake, "/v1/agents", 2);
  await renderSignedIn(fake, () => <NewAgentDialog onClose={() => undefined} initialWay="copy" />);
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  const from = within(dialog).getByRole("group", { name: "Agent to copy" });
  expect(await within(from).findByRole("radio", { name: "Research a topic" }, FIND)).toBeVisible();
  expect(within(from).queryByText("No agent matches.")).toBeNull();
});

test("copy from: pages that stay empty with a cursor do not say No agent matches, and offer the rest", async () => {
  const fake = new FakeApi();
  fake.draftAgent("Research a topic");
  emptyPagesFirst(fake, "/v1/agents", Infinity);
  await renderSignedIn(fake, () => <NewAgentDialog onClose={() => undefined} initialWay="copy" />);
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  const from = within(dialog).getByRole("group", { name: "Agent to copy" });
  expect(await within(from).findByText(NONE_HERE, undefined, FIND)).toBeVisible();
  expect(within(from).getByRole("button", { name: "Show more" })).toBeEnabled();
  expect(within(from).queryByText("No agent matches.")).toBeNull();
});

test("onboarding: an open onboarding conversation behind an empty first page is picked up, not doubled", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.plantConversation({ mode: "onboarding", turns: [["assistant", "Asked elsewhere?"]] });
  emptyPagesFirst(fake, "/v1/assistant/conversations", 2);
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText("Asked elsewhere?", undefined, FIND)).toBeVisible();
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(0);
});

test("invitation: the workspace joined is named although the memberships answer an empty first page with a cursor", async () => {
  const fake = new FakeApi();
  fake.invitationRows.push({
    invitation_id: "inv_9",
    email: fake.me.email,
    workspace_name: "Gamma Works",
    role: "builder",
    team_ids: [],
    state: "pending",
    expires_at: "2026-12-15T09:00:00.000Z",
    token: "tok_inv_9",
  });
  window.history.replaceState(null, "", "/auth/invitation#token=tok_inv_9");
  await renderSignedIn(fake, () => <AcceptInvitation />);
  const user = userEvent.setup();
  emptyPagesFirst(fake, "/v1/me/memberships", 2);
  await user.click(await screen.findByRole("button", { name: "Join workspace" }, FIND));
  expect(await screen.findByRole("status", undefined, FIND)).toHaveTextContent("You joined Gamma Works.");
});
