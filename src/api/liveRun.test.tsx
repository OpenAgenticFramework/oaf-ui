// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `useLiveRun`: a run read from the event stream, with the poll as the fallback. The claims are the
 * ones a person relies on: the timeline is the same whichever transport carried it, no row arrives
 * twice when the transport changes half way, and a stream that does not work (refused, buffered,
 * dropped for good) never leaves the view waiting.
 */
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test } from "vitest";
import { Providers } from "../App";
import { FakeApi } from "./fake";
import { streamedRunEvent, useLiveRun, usePolledRun } from "./poll";
import { SessionHolder } from "./session";

async function hookHarness(fake: FakeApi) {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  return ({ children }: { children: ReactNode }) => <Providers session={session}>{children}</Providers>;
}

const FAST = { intervalMs: 5, streamStatusMs: 20, streamFallbackMs: 150 };

/** The timeline a run of the fake's script shows when it is polled to its end: the reference. */
async function polledTypes(fake: FakeApi, wrapper: (p: { children: ReactNode }) => ReactNode): Promise<string[]> {
  const id = fake.plantRun();
  const { result, unmount } = renderHook(() => usePolledRun(id, { intervalMs: 5 }), { wrapper });
  await waitFor(() => expect(result.current.stopped).toBe(true));
  const types = result.current.events.map((e) => e.type);
  unmount();
  return types;
}

function expectNoDuplicates(events: { id: string; epoch: number; seq: number }[]) {
  expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
  expect(new Set(events.map((e) => `${e.epoch}.${e.seq}`)).size).toBe(events.length);
}

test("a_run_is_read_from_the_stream_to_its_end_with_the_same_timeline_the_poll_shows", async () => {
  const fake = new FakeApi();
  const wrapper = await hookHarness(fake);
  const reference = await polledTypes(fake, wrapper);
  fake.liveRunStreams = "full";
  const id = fake.plantRun();
  const { result, unmount } = renderHook(() => useLiveRun(id, FAST), { wrapper });
  await waitFor(() => expect(result.current.transport).toBe("stream"));
  await waitFor(() => expect(result.current.stopped).toBe(true));
  expect(result.current.run?.status).toBe("succeeded");
  expect(result.current.transport).toBe("stream");
  expect(result.current.events.map((e) => e.type)).toEqual(reference);
  expectNoDuplicates(result.current.events);
  // The list was read once, to make sure the timeline was whole before "Done", not every second.
  expect(fake.requestsTo(`/v1/runs/${id}/events`).length).toBeLessThanOrEqual(2);
  expect(fake.requestsTo(`/v1/runs/${id}/events/stream`).length).toBeGreaterThanOrEqual(1);
  unmount();
});

test("a_lean_frame_is_placed_by_its_id_and_named_by_its_event", async () => {
  const fake = new FakeApi();
  const wrapper = await hookHarness(fake);
  const reference = await polledTypes(fake, wrapper);
  fake.liveRunStreams = "lean";
  const id = fake.plantRun();
  const { result, unmount } = renderHook(() => useLiveRun(id, FAST), { wrapper });
  await waitFor(() => expect(result.current.stopped).toBe(true));
  expect(result.current.events.map((e) => e.type)).toEqual(reference);
  expectNoDuplicates(result.current.events);
  unmount();
});

test("a_stream_that_is_not_served_falls_back_to_the_poll_at_once", async () => {
  const fake = new FakeApi();
  const wrapper = await hookHarness(fake);
  const reference = await polledTypes(fake, wrapper);
  const id = fake.plantRun(); // `liveRunStreams` off: the stream answers 404
  const { result, unmount } = renderHook(() => useLiveRun(id, { ...FAST, streamFallbackMs: 60_000 }), { wrapper });
  await waitFor(() => expect(result.current.stopped).toBe(true));
  expect(result.current.transport).toBe("poll");
  expect(result.current.error).toBeNull();
  expect(result.current.events.map((e) => e.type)).toEqual(reference);
  unmount();
});

test("a_stream_that_opens_and_says_nothing_is_a_buffer_and_the_poll_takes_over", async () => {
  const fake = new FakeApi();
  const wrapper = await hookHarness(fake);
  const reference = await polledTypes(fake, wrapper);
  fake.liveRunStreams = "silent";
  const id = fake.plantRun();
  const { result, unmount } = renderHook(() => useLiveRun(id, FAST), { wrapper });
  await waitFor(() => expect(result.current.stopped).toBe(true), { timeout: 3000 });
  expect(result.current.transport).toBe("poll");
  expect(result.current.events.map((e) => e.type)).toEqual(reference);
  unmount();
});

test("a_stream_that_drops_and_cannot_come_back_hands_over_to_the_poll_without_a_row_twice", async () => {
  const fake = new FakeApi();
  const wrapper = await hookHarness(fake);
  const reference = await polledTypes(fake, wrapper);
  fake.liveRunStreams = "full";
  // Slow enough that the run is still going when the stream is cut.
  fake.streamStepMs = 100;
  const id = fake.plantRun();
  const { result, unmount } = renderHook(() => useLiveRun(id, FAST), { wrapper });
  await waitFor(() => expect(result.current.transport).toBe("stream"));
  // Let the run take a step or two over the stream, then cut it and refuse the reconnect.
  await waitFor(() => expect(result.current.events.length).toBeGreaterThanOrEqual(1));
  fake.holdRuns = true;
  expect(result.current.stopped).toBe(false);
  fake.liveRunStreams = false;
  fake.dropLiveStreams();
  await waitFor(() => expect(result.current.transport).toBe("poll"));
  fake.holdRuns = false;
  await waitFor(() => expect(result.current.stopped).toBe(true));
  expect(result.current.events.map((e) => e.type)).toEqual(reference);
  expectNoDuplicates(result.current.events);
  // The poll carried on from where the stream had got to, rather than from the start.
  expect(fake.requestsTo(`/v1/runs/${id}/events`)[0].query.get("after")).not.toBeNull();
  unmount();
});

test("a_dropped_stream_reconnects_after_the_last_id_it_had", async () => {
  const fake = new FakeApi();
  const wrapper = await hookHarness(fake);
  fake.liveRunStreams = "full";
  fake.streamStepMs = 100;
  const id = fake.plantRun();
  const { result, unmount } = renderHook(() => useLiveRun(id, { ...FAST, streamFallbackMs: 2000 }), { wrapper });
  await waitFor(() => expect(result.current.events.length).toBeGreaterThanOrEqual(1));
  fake.holdRuns = true;
  expect(result.current.stopped).toBe(false);
  const before = result.current.events.length;
  fake.dropLiveStreams();
  await waitFor(() => expect(fake.requestsTo(`/v1/runs/${id}/events/stream`).length).toBeGreaterThanOrEqual(2));
  const resumed = fake.requestsTo(`/v1/runs/${id}/events/stream`).at(-1)!;
  expect(resumed.headers.get("last-event-id") ?? resumed.query.get("after")).toMatch(/^\d+\.\d+$/);
  fake.holdRuns = false;
  await waitFor(() => expect(result.current.stopped).toBe(true));
  expect(result.current.events.length).toBeGreaterThan(before);
  expectNoDuplicates(result.current.events);
  unmount();
});

test("streamed_run_event_reads_a_stored_event_as_it_is_and_rebuilds_a_lean_one", () => {
  const stored = { id: "evt_9", run_id: "run_1", epoch: 1, seq: 9, type: "run.output.produced", time: "2026-01-01T00:00:00Z", actor: { kind: "system", id: "m09" }, payload: { answer: "hi" }, schema_version: 1, scope: "tenant", tenant_id: null };
  expect(streamedRunEvent({ id: "1.9", type: "run.output.produced", data: stored }, "run_1")).toBe(stored);
  const lean = streamedRunEvent({ id: "1.10", type: "run.run.succeeded", data: { reason: null } }, "run_1");
  expect(lean).toMatchObject({ id: "1.10", epoch: 1, seq: 10, type: "run.run.succeeded", payload: { reason: null }, run_id: "run_1" });
  expect(streamedRunEvent({ id: "", type: "message", data: "x" }, "run_1")).toBeNull();
});
