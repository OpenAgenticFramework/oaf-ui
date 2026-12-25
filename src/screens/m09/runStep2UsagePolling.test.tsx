// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #287 P2-1: the run tree's total reads an ended child once, and stops paging when it is no longer wanted
 * (runs step 2h).
 *
 * `UsageTotals` reads the tree again on every poll while any run in it is live, and each child's events are read in
 * full (`readWholeRun`, review #286). Reading every child in full on every poll multiplied the requests by the pages
 * of each child, ended children included, whose totals never change. Now an ended child's usage is read once and kept
 * (react-query, by run id, never stale), only once every page was read; a live child is read in full on each poll. The
 * query's abort signal reaches every page, so a poll that is dropped stops paging, and an aborted read keeps nothing.
 */
import { act, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { createApiClient } from "../../api/client";
import { FakeApi } from "../../api/fake";
import { createQueryClient } from "../../api/react";
import { readWholeRun } from "../../api/runEvents";
import { SessionHolder } from "../../api/session";
import { provideQueryClient, renderSignedIn } from "../harness";
import { UsageTotals } from "./UsageTotals";

const POLL = 5;
const WAIT = { timeout: 8000 };

/** `calls` model calls of 2 tokens in and 1 out, 3 events each, then the engine's total. */
function agentRun(calls: number) {
  const steps = Array.from({ length: calls }, () => [
    { type: "run.tool_call.started", payload: { tool_id: "web.fetch", schema_version: 1, input: {}, untrusted: false } },
    { type: "run.tool_call.completed", payload: { tool_id: "web.fetch", schema_version: 1, output: {}, error: null, untrusted: false } },
    { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-1", latency_ms: 10, usage: { input_tokens: 2, output_tokens: 1 } } },
  ]).flat();
  return [...steps, { type: "run.engine.finished", payload: { usage: { input_tokens: 2 * calls, output_tokens: calls } } }];
}

const eventReads = (fake: FakeApi, runId: string) => fake.requestsTo(`/v1/runs/${runId}/events`).length;
const treeReads = (fake: FakeApi, parent: string) => fake.requestsTo("/v1/runs", "GET").filter((r) => r.query.get("parent_run_id") === parent).length;

test("on a live tree, each ended child is read once in all, and the live child in full on every poll", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const parent = fake.plantTraceRun({ status: "running", steps: [] });
  // Two ended children and a live one, each of more than one page (200 events).
  const ended = [fake.plantTraceRun({ parentRunId: parent, steps: agentRun(80) }), fake.plantTraceRun({ parentRunId: parent, steps: agentRun(70) })];
  const live = fake.plantTraceRun({ parentRunId: parent, status: "running", steps: agentRun(80) });
  for (const run of [...ended, live]) expect(fake.runs.get(run)!.events.length).toBeGreaterThan(200);
  fake.holdRuns = true;
  await renderSignedIn(fake, () => <UsageTotals runId={parent} events={fake.runs.get(parent)!.events} over={false} pollMs={POLL} />);
  expect(await screen.findByTestId("run-usage-tree")).toHaveTextContent("460 tokens in, 230 out");
  await waitFor(() => expect(treeReads(fake, parent)).toBeGreaterThanOrEqual(5), WAIT);
  const polls = treeReads(fake, parent);
  // Two pages each, once in all.
  for (const run of ended) expect(eventReads(fake, run)).toBe(2);
  // Two pages a poll for the live one (the poll under way may have read one of its pages only).
  expect(eventReads(fake, live)).toBeGreaterThanOrEqual(2 * (polls - 1));
  expect(screen.getByTestId("run-usage-tree")).toHaveTextContent("460 tokens in, 230 out");
});

test("readWholeRun hands its signal to every page, and stops paging once it is aborted", async () => {
  const fake = new FakeApi();
  const runId = fake.plantTraceRun({ steps: agentRun(150) });
  const path = `/v1/runs/${runId}/events`;
  // The signal each events request went out with.
  const signals: AbortSignal[] = [];
  const fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    if (new URL(request.url).pathname === path) signals.push(request.signal);
    return fake.fetch(request);
  };
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch, channel: null });
  await session.resume();
  const api = createApiClient(fake.baseUrl, session);
  const controller = new AbortController();
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on(
    "GET",
    path,
    async (req) => {
      // The second page is held until the reader was aborted.
      if (fake.requestsTo(path).length === 2) await held;
      return fake.answerUnheld(req);
    },
    10,
  );
  const read = readWholeRun(api, runId, controller.signal);
  await waitFor(() => expect(fake.requestsTo(path)).toHaveLength(2));
  controller.abort();
  release();
  await expect(read).rejects.toBeTruthy();
  // The page after it was never asked for; each page carried the reader's signal.
  expect(fake.requestsTo(path)).toHaveLength(2);
  expect(signals).toHaveLength(2);
  for (const signal of signals) expect(signal.aborted).toBe(true);
});

test("a tree total that is no longer shown stops paging its children", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const parent = fake.plantTraceRun({ status: "running", steps: [] });
  const live = fake.plantTraceRun({ parentRunId: parent, status: "running", steps: agentRun(150) });
  fake.holdRuns = true;
  const path = `/v1/runs/${live}/events`;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on(
    "GET",
    path,
    async (req) => {
      if (fake.requestsTo(path).length === 2) await held;
      return fake.answerUnheld(req);
    },
    10,
  );
  const view = await renderSignedIn(fake, () => <UsageTotals runId={parent} events={fake.runs.get(parent)!.events} over={false} pollMs={POLL} />);
  await waitFor(() => expect(fake.requestsTo(path)).toHaveLength(2), WAIT);
  view.unmount();
  release();
  await act(() => new Promise((r) => setTimeout(r, 100)));
  // The third page of the live child was never asked for.
  expect(fake.requestsTo(path)).toHaveLength(2);
});

test("an ended child's read dropped part way keeps nothing, and is read in full next time", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const parent = fake.plantTraceRun({ status: "running", steps: [] });
  const ended = fake.plantTraceRun({ parentRunId: parent, steps: agentRun(150) });
  fake.holdRuns = true;
  const path = `/v1/runs/${ended}/events`;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on(
    "GET",
    path,
    async (req) => {
      if (fake.requestsTo(path).length === 2) await held;
      return fake.answerUnheld(req);
    },
    1,
  );
  fake.on("GET", path, async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  const queries = createQueryClient();
  provideQueryClient(fake, queries);
  const view = await renderSignedIn(fake, () => <UsageTotals runId={parent} events={fake.runs.get(parent)!.events} over={false} pollMs={POLL} />);
  await waitFor(() => expect(fake.requestsTo(path)).toHaveLength(2), WAIT);
  view.unmount();
  release();
  await act(() => new Promise((r) => setTimeout(r, 100)));
  expect(fake.requestsTo(path)).toHaveLength(2);
  expect(queries.getQueryData(["run-ended-usage", ended])).toBeUndefined();
  // Shown again, it is read in full, three pages, and kept.
  await renderSignedIn(fake, () => <UsageTotals runId={parent} events={fake.runs.get(parent)!.events} over={false} pollMs={POLL} />);
  expect(await screen.findByTestId("run-usage-tree")).toHaveTextContent("300 tokens in, 150 out");
  expect(fake.requestsTo(path)).toHaveLength(5);
  expect(queries.getQueryData(["run-ended-usage", ended])).toEqual({ input: 300, output: 150, cached: 0 });
});
