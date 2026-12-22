// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the review of #259 left open: a cleared search brings the whole list back at once, a screen
 * that keeps one page never says "none" while the list still goes on, and the Memory tab stops
 * reading a next page that keeps failing.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { errorResponse, FakeApi } from "../api/fake";
import { plantE1Run } from "../api/fake.workflowRuns";
import { plantLeadRouting } from "../api/fake.workflowSamples";
import AgentProfile from "./m06/AgentProfile";
import AgentsList from "./m06/AgentsList";
import { MAX_NEXT_PAGE_RETRIES } from "./m06/NotesPanel";
import { openSection } from "./m06/agentPageTest";
import { THREADS_PAGE } from "./m06/ThreadsPanel";
import { SamplesPanel } from "./m08/SamplesPanel";
import WorkflowList from "./m08/WorkflowList";
import RunsList from "./m09/RunsList";
import { renderSignedIn } from "./harness";
import { emptyPagesFirst } from "./shortPages.testing";

vi.setConfig({ testTimeout: 20_000 });

afterEach(() => window.history.replaceState(null, "", "/"));

const FIND = { timeout: 5_000 };
/** Longer than any search waits for typing to stop. */
const SETTLE_MS = 700;
const settle = (ms = SETTLE_MS) => new Promise((resolve) => setTimeout(resolve, ms));

// ---- 1. A cleared search ---------------------------------------------------------------------------

test("agents: clearing the search shows the whole list at once, without waiting for typing to stop", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Triage bot" });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentsList />);
  expect(await screen.findByText("Triage bot", undefined, FIND)).toBeVisible();
  const search = screen.getByRole("searchbox", { name: "Search agents" });
  await user.type(search, "zzz");
  expect(await screen.findByText("No agent matches", undefined, FIND)).toBeVisible();
  await user.clear(search);
  // No wait: the list read before the search is shown again in the same moment.
  expect(screen.getByText("Triage bot")).toBeVisible();
  expect(screen.queryByText("No agent matches")).toBeNull();
});

// ---- 2. Screens that keep one page ---------------------------------------------------------------

test("workflow card: runs that only answer empty pages with a cursor do not say No runs yet", async () => {
  const fake = new FakeApi();
  plantE1Run(fake, { until: "end" });
  emptyPagesFirst(fake, "/v1/runs", Infinity);
  await renderSignedIn(fake, () => <WorkflowList />);
  const card = (await screen.findByText("Support intake", undefined, FIND)).closest("[data-workflow-id], li, article") as HTMLElement;
  await waitFor(() => expect(within(card).queryByTestId("last-run-loading")).toBeNull(), FIND);
  expect(within(card).getByText("Not found yet. There may be more.")).toBeVisible();
  expect(within(card).queryByText("No runs yet")).toBeNull();
});

test("samples: a last run not found in the pages read is not a workflow that never ran", async () => {
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  emptyPagesFirst(fake, "/v1/runs", Infinity);
  await renderSignedIn(fake, () => <SamplesPanel workflowId={ids.leads} nodeId="intake" canPin canMakeTest />);
  const pin = await screen.findByTestId("pin-from-run", undefined, FIND);
  expect(pin).toHaveTextContent("The last run was not found yet. There may be more runs.");
  expect(pin).not.toHaveTextContent("has not run yet");
});

test("waiting run: open requests that only answer empty pages with a cursor keep Needs you, not Working", async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { until: "waiting", advance: true });
  emptyPagesFirst(fake, "/v1/pending-actions", Infinity);
  await renderSignedIn(fake, () => <RunsList />);
  const row = await waitFor(() => {
    const found = within(screen.getByRole("table", { name: "Runs" }))
      .getAllByRole("row")
      .find((r) => r.getAttribute("data-run-id") === runId);
    expect(found).toBeDefined();
    return found!;
  }, FIND);
  await waitFor(() => expect(fake.requestsTo("/v1/pending-actions", "GET").some((r) => r.query.get("run_id") === runId)).toBe(true), FIND);
  await settle();
  expect(within(row).getByText("Needs you")).toBeVisible();
  expect(row.querySelector('[data-waiting-on="step"]')).toBeNull();
});

// ---- 3. The Memory tab and a next page that fails ------------------------------------------------

test("memory: a next page of conversations that keeps failing is tried a bounded number of times, then offered as Try again", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  agent.memory = { conversation: true, notes: true, notes_scope: "agent" };
  fake.plantNote(agent.id, "The customer prefers email.");
  fake.plantThread(agent.id, "thread-one");
  const path = `/v1/agents/${agent.id}/threads`;
  // The first page holds the thread and says more follow; every page after it fails, after a moment
  // as a real network takes (an answer at once lands before the screen ever shows the read going).
  fake.on(
    "GET",
    path,
    async (req) => {
      if (req.query.get("cursor") !== null) {
        await new Promise((resolve) => setTimeout(resolve, 30));
        return errorResponse(503, "platform.unavailable");
      }
      const real = (await (await fake.answerUnheld(req)).json()) as { items: unknown[] };
      return new Response(JSON.stringify({ items: real.items, next_cursor: "more" }), { headers: { "content-type": "application/json" } });
    },
    100,
  );
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} lockRenewMs={40} lockPollMs={25} pollMs={5} />);
  await openSection(user, "Memory");
  await screen.findByRole("list", { name: "Notes" }, FIND);
  const failed = () => fake.requestsTo(path, "GET").filter((r) => r.query.get("limit") === String(THREADS_PAGE) && r.query.get("cursor") !== null).length;
  await waitFor(() => expect(failed()).toBeGreaterThanOrEqual(1), FIND);
  await settle(1_500);
  // The first try and its retries, then no more on its own.
  expect(failed()).toBe(1 + MAX_NEXT_PAGE_RETRIES);
  const again = await screen.findByRole("button", { name: "Try again" }, FIND);
  expect(screen.getByRole("alert")).toBeVisible();
  // Try again is one more read, not another round.
  await user.click(again);
  await settle(1_000);
  expect(failed()).toBe(2 + MAX_NEXT_PAGE_RETRIES);
});
