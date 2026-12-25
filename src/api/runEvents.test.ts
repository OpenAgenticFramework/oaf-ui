// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #286 P2: a run's events are read in pages, as the service serves them (oaf-orchestrator `list_run_events`:
 * `after` is `<epoch>.<seq>`, `limit` is 1..200 and 50 when absent, oldest first, no marker for the last page). The
 * fake served every event in one batch, so a reader of one page could never be caught; it now pages like the service,
 * and `readWholeRun` reads every page or throws: a part of a run never passes for all of it.
 */
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
import { EVENTS_PAGE, readWholeRun } from "./runEvents";
import { SessionHolder } from "./session";

/** An ended agent run of `calls` model calls, each between a tool call's start and end: 3 events a call. */
function longRun(fake: FakeApi, calls: number): string {
  const steps = Array.from({ length: calls }, (_, n) => [
    { type: "run.tool_call.started", payload: { tool_id: "web.fetch", schema_version: 1, input: { n }, untrusted: false } },
    { type: "run.tool_call.completed", payload: { tool_id: "web.fetch", schema_version: 1, output: { n }, error: null, untrusted: false } },
    { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-1", latency_ms: 10, usage: { input_tokens: 2, output_tokens: 1 } } },
  ]).flat();
  return fake.plantTraceRun({ steps: [...steps, { type: "run.engine.finished", payload: { usage: { input_tokens: 2 * calls, output_tokens: calls } } }] });
}

async function client(fake: FakeApi) {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  return createApiClient(fake.baseUrl, session);
}

test("the fake serves a run's events 50 at a time by default and at most 200, as the service does", async () => {
  const fake = new FakeApi();
  const runId = longRun(fake, 80);
  const api = await client(fake);
  const first = await api.GET("/v1/runs/{run_id}/events", { params: { path: { run_id: runId } } });
  expect(first.data?.items).toHaveLength(50);
  const most = await api.GET("/v1/runs/{run_id}/events", { params: { path: { run_id: runId }, query: { limit: 200 } } });
  expect(most.data?.items).toHaveLength(200);
  expect(most.data?.items.map((e) => e.seq)).toEqual(Array.from({ length: 200 }, (_, n) => n + 1));
  for (const limit of [0, 201]) {
    const refused = await api.GET("/v1/runs/{run_id}/events", { params: { path: { run_id: runId }, query: { limit } } });
    expect(refused.response.status).toBe(422);
  }
});

test("readWholeRun reads every page of a run longer than one, oldest first", async () => {
  const fake = new FakeApi();
  const runId = longRun(fake, 80);
  const total = fake.runs.get(runId)!.events.length;
  expect(total).toBeGreaterThan(EVENTS_PAGE);
  const events = await readWholeRun(await client(fake), runId);
  expect(events.map((e) => e.seq)).toEqual(Array.from({ length: total }, (_, n) => n + 1));
  expect(events.at(-1)?.type).toBe("run.run.succeeded");
  expect(fake.requestsTo(`/v1/runs/${runId}/events`).length).toBe(Math.ceil((total + 1) / EVENTS_PAGE));
});

test("readWholeRun throws when a later page is refused, rather than returning the pages it read", async () => {
  const fake = new FakeApi();
  const runId = longRun(fake, 80);
  fake.on("GET", `/v1/runs/${runId}/events`, (req) => fake.answerUnheld(req));
  fake.failNext("GET", `/v1/runs/${runId}/events`, 503, "service.unavailable");
  await expect(readWholeRun(await client(fake), runId)).rejects.toBeTruthy();
});

test("readWholeRun throws when the stream was rebuilt part way, rather than mixing two streams", async () => {
  const fake = new FakeApi();
  const runId = longRun(fake, 80);
  fake.on("GET", `/v1/runs/${runId}/events`, (req) => fake.answerUnheld(req));
  fake.on("GET", `/v1/runs/${runId}/events`, async (req) => {
    const answer = await (await fake.answerUnheld(req)).json();
    return new Response(JSON.stringify({ ...answer, reset: true }), { status: 200, headers: { "content-type": "application/json" } });
  });
  await expect(readWholeRun(await client(fake), runId)).rejects.toMatchObject({ error: { code: "ui.stream_interrupted" } });
});
