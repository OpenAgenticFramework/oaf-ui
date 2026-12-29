// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { Providers } from "../App";
import { createApiClient } from "./client";
import { errorResponse, FakeApi } from "./fake";
import { EDIT_LOCK_POLL_MS, EVENT_PAGE, GIVE_UP_AFTER_MS, MAX_BACKOFF_MS, RUN_POLL_MS, useConditionalPoll, usePolledRun } from "./poll";
import { SessionHolder } from "./session";

test("test_edit_lock_viewer_polls_with_if_none_match_and_updates", async () => {
  expect(EDIT_LOCK_POLL_MS).toBeGreaterThanOrEqual(2000);
  expect(EDIT_LOCK_POLL_MS).toBeLessThanOrEqual(3000);
  const fake = new FakeApi();
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  const client = createApiClient(fake.baseUrl, session);
  // The draft answers 304 when the caller already holds the current version.
  let version = 1;
  const draft = () => ({ name: `draft v${version}` });
  for (let i = 0; i < 50; i++)
    fake.on("GET", "/v1/me", (req) =>
      req.headers.get("if-none-match") === `"v${version}"`
        ? new Response(null, { status: 304, headers: { etag: `"v${version}"` } })
        : new Response(JSON.stringify(draft()), { status: 200, headers: { etag: `"v${version}"`, "content-type": "application/json" } }),
    );
  const load = (etag: string | undefined) =>
    client.GET("/v1/me", { headers: etag ? { "If-None-Match": etag } : {} }) as unknown as Promise<{ response: Response; data?: { name: string } }>;
  const { result, unmount } = renderHook(() => useConditionalPoll(load, { intervalMs: 20 }));
  await waitFor(() => expect(result.current.data?.name).toBe("draft v1"));
  await waitFor(() => expect(fake.requestsTo("/v1/me").length).toBeGreaterThanOrEqual(3));
  const reads = fake.requestsTo("/v1/me");
  expect(reads[0].headers.get("if-none-match")).toBeNull();
  expect(reads[1].headers.get("if-none-match")).toBe('"v1"');
  expect(result.current.data?.name).toBe("draft v1"); // 304 kept the copy
  act(() => {
    version = 2;
  });
  await waitFor(() => expect(result.current.data?.name).toBe("draft v2"));
  expect(result.current.version).toBe('"v2"');
  unmount();
});

// ---- the run poll (S8) --------------------------------------------------------------------------

/** An `ApiProvider` over `fake`, for a hook that reaches for the client itself. */
async function hookHarness(fake: FakeApi) {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  return ({ children }: { children: ReactNode }) => <Providers session={session}>{children}</Providers>;
}

const RUN = "run_x";

function event(epoch: number, seq: number, type: string) {
  return { id: `evt_${epoch}_${seq}`, run_id: RUN, seq, epoch, type, time: new Date().toISOString(), actor: { kind: "user", id: "usr_1" }, payload: {}, schema_version: 1 };
}

function body(value: unknown): Response {
  return new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
}

function runBody(status: string) {
  return {
    id: RUN, kind: "agent", definition: { kind: "agent", id: "agt_1", version: 1 }, status, status_reason: null,
    failed_step: null, limit_hit: null, parent_run_id: null, root_run_id: RUN, awaited: false, trigger: null,
    started_by: { kind: "user", id: "usr_1" }, test: false, summary_only: false, long_lived: false,
    untrusted_input_seen: false, input: {}, output: null, data_kept: true, started_at: new Date().toISOString(), ended_at: null,
  };
}

test("test_a_rebuilt_stream_drops_what_was_shown_and_starts_again", async () => {
  const fake = new FakeApi();
  let reads = 0;
  // Three answers: one page of the old epoch, then a `reset` with the new epoch's events, then
  // nothing more. The claim is that the first page leaves the screen rather than staying above
  // events it can no longer be ordered against (ADR 0015 rule 7).
  fake.on(
    "GET",
    `/v1/runs/${RUN}/events`,
    () => {
      reads += 1;
      if (reads === 1) return body({ items: [event(1, 1, "run.run.queued")], reset: false });
      if (reads === 2) return body({ items: [event(2, 1, "run.run.starting"), event(2, 2, "run.run.started")], reset: true });
      return body({ items: [], reset: false });
    },
    Infinity,
  );
  fake.on("GET", `/v1/runs/${RUN}`, () => body(runBody(reads >= 3 ? "succeeded" : "running")), Infinity);

  const wrapper = await hookHarness(fake);
  const { result, unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 5 }), { wrapper });
  await waitFor(() => expect(result.current.stopped).toBe(true));

  expect(result.current.events.map((e) => e.type)).toEqual(["run.run.starting", "run.run.started"]);
  // And it asked from the new epoch's position, not from the one it had been told to forget.
  expect(fake.requestsTo(`/v1/runs/${RUN}/events`).at(-1)!.query.get("after")).toBe("2.2");
  unmount();
});

test("a dropped connection is retried, and the timeline keeps what it had", async () => {
  const fake = new FakeApi();
  // **The run ends when this test says so, not after N polls.** A run that advanced with the clock
  // could finish before the first `waitFor` looked, and the test would then measure a drop against a
  // run that was already over.
  let reads = 0;
  let ending = false;
  fake.on(
    "GET",
    `/v1/runs/${RUN}/events`,
    () => {
      reads += 1;
      if (reads === 1) return body({ items: [event(1, 1, "run.run.queued")], reset: false });
      return body({ items: ending ? [event(1, 2, "run.run.succeeded")] : [], reset: false });
    },
    Infinity,
  );
  fake.on("GET", `/v1/runs/${RUN}`, () => body(runBody(ending ? "succeeded" : "running")), Infinity);
  // The harness signs in first: a network that was already down would leave the holder with no
  // token, and what this measures is a dropped poll, not a session that never started.
  const wrapper = await hookHarness(fake);
  const { result, unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 5 }), { wrapper });

  // **Events first, then the drop.** Dropping before anything had arrived left "the timeline keeps
  // what it had" asserted against an empty timeline, which clearing it on every failure would also
  // satisfy — a test that could not fail for the reason its name gives.
  await waitFor(() => expect(result.current.events).toHaveLength(1));
  const before = fake.requestsTo(`/v1/runs/${RUN}/events`).length;
  fake.setNetworkDown(true);

  await waitFor(() => expect(fake.requestsTo(`/v1/runs/${RUN}/events`).length).toBeGreaterThanOrEqual(before + 2));
  // Still trying, nothing shown as an error yet, and the row it had is still on screen.
  expect(result.current.error).toBeNull();
  expect(result.current.stopped).toBe(false);
  expect(result.current.events.map((e) => e.type)).toEqual(["run.run.queued"]);

  fake.setNetworkDown(false);
  ending = true;
  await waitFor(() => expect(result.current.stopped).toBe(true));
  expect(result.current.run?.status).toBe("succeeded");
  expect(result.current.error).toBeNull();
  // And nothing was shown twice across the drop.
  expect(result.current.events.map((e) => e.type)).toEqual(["run.run.queued", "run.run.succeeded"]);
  unmount();
});

test("test_a_poll_that_keeps_failing_stops_and_says_so", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  const wrapper = await hookHarness(fake);
  fake.setNetworkDown(true);
  const { result, unmount } = renderHook(() => usePolledRun(runId, { intervalMs: 5, maxBackoffMs: 5, giveUpAfterMs: 40 }), { wrapper });

  await waitFor(() => expect(result.current.stopped).toBe(true));
  expect(result.current.error?.error.message_key).toBe("ui.network_unreachable");
  // It gave up where it said it would, rather than retrying for as long as the page was open.
  const tries = fake.requestsTo(`/v1/runs/${runId}/events`).length;
  expect(tries).toBeGreaterThanOrEqual(2);
  await new Promise((r) => setTimeout(r, 40));
  expect(fake.requestsTo(`/v1/runs/${runId}/events`).length).toBe(tries);
  unmount();
});

test("a refusal stops the poll at once: it will not answer differently next second", async () => {
  const fake = new FakeApi();
  const wrapper = await hookHarness(fake);
  const { result, unmount } = renderHook(() => usePolledRun("run_missing", { intervalMs: 5 }), { wrapper });

  await waitFor(() => expect(result.current.stopped).toBe(true));
  expect(result.current.error?.error.code).toBe("run.not_found");
  expect(fake.requestsTo("/v1/runs/run_missing/events").length).toBe(1);
  unmount();
});

test("RUN_POLL_MS, MAX_BACKOFF_MS and GIVE_UP_AFTER_MS are the values the slice asks for", () => {
  expect(RUN_POLL_MS).toBe(1000);
  expect(MAX_BACKOFF_MS).toBe(30_000);
  expect(GIVE_UP_AFTER_MS).toBe(120_000);
});

test("test_a_dropped_status_read_does_not_cost_the_timeline_that_poll_s_events", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  // Wrapped **before** the harness: the session holder is handed `fake.fetch` when it is built, so a
  // replacement installed afterwards is never the one the client calls.
  // The events of a tick arrive and the status read for the same tick drops. Those events must be on
  // screen anyway: the cursor has already moved past them, so nothing will ever send them again, and
  // a timeline missing a row it was handed looks exactly like a run that never had it.
  let dropNextRunRead = true;
  const inner = fake.fetch;
  Object.defineProperty(fake, "fetch", {
    configurable: true,
    value: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const request = input instanceof Request ? input : new Request(input, init);
      if (dropNextRunRead && new URL(request.url).pathname === `/v1/runs/${runId}`) {
        dropNextRunRead = false;
        throw new TypeError("Failed to fetch");
      }
      return inner(input, init);
    },
  });
  const wrapper = await hookHarness(fake);

  const { result, unmount } = renderHook(() => usePolledRun(runId, { intervalMs: 5 }), { wrapper });
  await waitFor(() => expect(result.current.stopped).toBe(true));

  expect(dropNextRunRead).toBe(false);
  expect(result.current.events.map((e) => e.type)).toContain("run.run.queued");
  expect(result.current.events).toHaveLength(7);
  unmount();
});

test("test_the_timeline_is_whole_before_the_run_is_shown_as_over", async () => {
  const fake = new FakeApi();
  let reads = 0;
  // The run ends between the events read and the status read, which is an ordinary second. Its last
  // event is written by then (M09 records the terminal state and its event together), so it is there
  // to be read — and if the poll stops on the status without looking again, nothing ever fetches it.
  fake.on(
    "GET",
    `/v1/runs/${RUN}/events`,
    () => {
      reads += 1;
      if (reads === 1) return body({ items: [event(1, 1, "run.run.queued")], reset: false });
      if (reads === 2) return body({ items: [event(1, 2, "run.run.succeeded")], reset: false });
      return body({ items: [], reset: false });
    },
    Infinity,
  );
  fake.on("GET", `/v1/runs/${RUN}`, () => body(runBody("succeeded")), Infinity);

  const wrapper = await hookHarness(fake);
  // Every state the hook published, not only the last. Asserting the final state alone would hold
  // just as well if the terminal status were shown first and the missing event appended after it —
  // which is the defect, so the order is what has to be measured.
  const published: { status: string | undefined; events: number }[] = [];
  const { result, unmount } = renderHook(
    () => {
      const polled = usePolledRun(RUN, { intervalMs: 5 });
      published.push({ status: polled.run?.status, events: polled.events.length });
      return polled;
    },
    { wrapper },
  );
  await waitFor(() => expect(result.current.stopped).toBe(true));

  expect(result.current.events.map((e) => e.type)).toEqual(["run.run.queued", "run.run.succeeded"]);
  // The run was never shown as finished with the timeline short of its last event.
  expect(published.filter((p) => p.status === "succeeded").map((p) => p.events)).not.toContain(1);
  expect(published.some((p) => p.status === "succeeded" && p.events === 2)).toBe(true);
  unmount();
});

test("test_a_full_page_of_events_is_followed_at_once_rather_than_a_second_later", async () => {
  const fake = new FakeApi();
  // A page that comes back full is the service saying "there is more", and the only answer that
  // means "that is all" is a short one. Waiting for the next tick between pages showed a finished
  // run's timeline a page at a time, and stopping on the status lost everything past the first page.
  const page = Array.from({ length: 200 }, (_, i) => event(1, i + 1, "run.log.appended"));
  let reads = 0;
  fake.on(
    "GET",
    `/v1/runs/${RUN}/events`,
    () => {
      reads += 1;
      if (reads === 1) return body({ items: page, reset: false });
      if (reads === 2) return body({ items: [event(1, 201, "run.log.appended")], reset: false });
      return body({ items: [], reset: false });
    },
    Infinity,
  );
  // **The run never ends here**, and that is what makes this test about the page and not the drain.
  // With a terminal status the second page also arrives through the read that happens when a run is
  // over, so the test passed with the full-page follow removed — found by mutation.
  fake.on("GET", `/v1/runs/${RUN}`, () => body(runBody("running")), Infinity);

  const wrapper = await hookHarness(fake);
  const { result, unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 5_000 }), { wrapper });
  // The interval is five seconds, so anything this test sees was read inside one tick.
  await waitFor(() => expect(result.current.events).toHaveLength(201));
  expect(result.current.events.at(-1)!.seq).toBe(201);
  expect(result.current.stopped).toBe(false);
  unmount();
});

test("test_one_page_carrying_an_event_twice_is_one_row", async () => {
  const fake = new FakeApi();
  const twice = event(1, 1, "run.run.queued");
  let reads = 0;
  fake.on(
    "GET",
    `/v1/runs/${RUN}/events`,
    () => {
      reads += 1;
      // The same event, with the same id, twice in one answer. Two rows would also share a key.
      if (reads === 1) return body({ items: [twice, twice], reset: false });
      return body({ items: [], reset: false });
    },
    Infinity,
  );
  fake.on("GET", `/v1/runs/${RUN}`, () => body(runBody(reads >= 2 ? "succeeded" : "running")), Infinity);

  const wrapper = await hookHarness(fake);
  const { result, unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 5 }), { wrapper });
  await waitFor(() => expect(result.current.stopped).toBe(true));

  expect(result.current.events).toHaveLength(1);
  unmount();
});

test("test_the_cursor_only_ever_moves_forward", async () => {
  const fake = new FakeApi();
  let reads = 0;
  // A page whose **last** item sits behind the furthest event already shown. Taking the last one
  // walked the cursor backwards, and the poll then read the same span for ever.
  fake.on(
    "GET",
    `/v1/runs/${RUN}/events`,
    () => {
      reads += 1;
      if (reads === 1) return body({ items: [event(1, 1, "run.run.queued"), event(1, 10, "run.engine.started")], reset: false });
      if (reads === 2) return body({ items: [event(1, 5, "run.log.appended")], reset: false });
      return body({ items: [], reset: false });
    },
    Infinity,
  );
  fake.on("GET", `/v1/runs/${RUN}`, () => body(runBody(reads >= 3 ? "succeeded" : "running")), Infinity);

  const wrapper = await hookHarness(fake);
  const { result, unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 5 }), { wrapper });
  await waitFor(() => expect(result.current.stopped).toBe(true));

  const asked = fake.requestsTo(`/v1/runs/${RUN}/events`).map((r) => r.query.get("after"));
  expect(asked[0]).toBeNull();
  expect(asked[1]).toBe("1.10");
  expect(asked[2]).toBe("1.10");
  unmount();
});

test("test_a_service_that_says_not_now_is_asked_again", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  const wrapper = await hookHarness(fake);
  // 429 and 5xx are the service asking to be asked again; treating every refusal as final left the
  // view stopped on a rate limit that had already expired.
  fake.failNext("GET", `/v1/runs/${runId}/events`, 429, "api.rate_limited");
  fake.failNext("GET", `/v1/runs/${runId}/events`, 503, "platform.database_unreachable");
  const { result, unmount } = renderHook(() => usePolledRun(runId, { intervalMs: 5 }), { wrapper });

  await waitFor(() => expect(result.current.stopped).toBe(true));
  expect(result.current.error).toBeNull();
  expect(result.current.run?.status).toBe("succeeded");
  unmount();
});

test("test_a_read_that_never_settles_is_bounded_by_its_own_deadline", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  // A failure bound bounds nothing if a request never answers: nothing throws, no next tick is
  // scheduled, and the view sits for ever on a run it will never hear about again.
  const inner = fake.fetch;
  // Held as a real fetch holds its request: a Request nothing refers to may be collected while it waits, and its
  // signal then never aborts.
  const pending: Request[] = [];
  Object.defineProperty(fake, "fetch", {
    configurable: true,
    value: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const request = input instanceof Request ? input : new Request(input, init);
      if (new URL(request.url).pathname.endsWith("/events")) {
        pending.push(request);
        // Never resolves on its own; only the deadline's abort ends it.
        return new Promise<Response>((_resolve, reject) => {
          request.signal.addEventListener("abort", () => reject(request.signal.reason));
        });
      }
      return inner(input, init);
    },
  });
  const wrapper = await hookHarness(fake);

  const { result, unmount } = renderHook(() => usePolledRun(runId, { intervalMs: 5, maxBackoffMs: 5, timeoutMs: 15, giveUpAfterMs: 30 }), { wrapper });
  await waitFor(() => expect(result.current.stopped).toBe(true), { timeout: 3_000 });
  expect(result.current.error?.error.message_key).toBe("ui.network_unreachable");
  unmount();
});

test("test_a_run_with_more_events_than_one_tick_may_read_is_not_shown_as_finished_yet", async () => {
  const fake = new FakeApi();
  // Three full pages and then a short one, from a run that is already over. The page budget is the
  // bound that keeps one tick finite; treating "ran out of budget" as "read everything" showed the
  // run as finished with the tail missing, and the poll then stopped, so nothing ever fetched it.
  const full = (from: number) => Array.from({ length: EVENT_PAGE }, (_, i) => event(1, from + i, "run.log.appended"));
  // Six full pages and a short one: more than the two budgets (the read and the read after the run
  // ends) of one tick, so finishing it has to take more than one tick however the fixture is sized.
  const pages = [...Array.from({ length: 6 }, (_, p) => full(1 + p * EVENT_PAGE)), [event(1, 1 + 6 * EVENT_PAGE, "run.run.succeeded")]];
  let reads = 0;
  fake.on(
    "GET",
    `/v1/runs/${RUN}/events`,
    () => {
      const items = pages[reads] ?? [];
      reads += 1;
      return body({ items, reset: false });
    },
    Infinity,
  );
  fake.on("GET", `/v1/runs/${RUN}`, () => body(runBody("succeeded")), Infinity);

  const published: { status: string | undefined; events: number }[] = [];
  const wrapper = await hookHarness(fake);
  const { result, unmount } = renderHook(
    () => {
      // Two pages a tick, so the run takes more than one tick to read however small the fixture.
      const polled = usePolledRun(RUN, { intervalMs: 5, maxPagesPerTick: 2 });
      published.push({ status: polled.run?.status, events: polled.events.length });
      return polled;
    },
    { wrapper },
  );

  await waitFor(() => expect(result.current.stopped).toBe(true), { timeout: 5_000 });
  const all = 6 * EVENT_PAGE + 1;
  expect(result.current.events).toHaveLength(all);
  expect(result.current.events.at(-1)!.type).toBe("run.run.succeeded");
  // It was never once shown as finished over a short timeline — and it *was* shown as finished, so
  // this is not an assertion about a status that never arrived.
  expect(published.some((p) => p.status === "succeeded" && p.events === all)).toBe(true);
  expect(published.filter((p) => p.status === "succeeded").every((p) => p.events === all)).toBe(true);
  // **And the budget was honoured.** Reading every page in one go would satisfy everything above,
  // so what pins it is the shape of the traffic: a status read comes between pages of events rather
  // than after all of them.
  const order = fake.requests
    .filter((r) => r.path === `/v1/runs/${RUN}` || r.path === `/v1/runs/${RUN}/events`)
    .map((r) => (r.path.endsWith("/events") ? "events" : "run"));
  expect(order.slice(0, 5)).toContain("run");
  unmount();
});

test("test_coming_back_to_a_run_does_not_show_its_events_twice", async () => {
  const fake = new FakeApi();
  // Two runs, one view. Going to B and back to A used to leave A's rows on screen with A's position
  // forgotten, so the re-read appended every one of them again.
  const a = fake.plantRun();
  const b = fake.plantRun();
  const wrapper = await hookHarness(fake);
  const { result, rerender, unmount } = renderHook(({ id }: { id: string }) => usePolledRun(id, { intervalMs: 5 }), {
    wrapper,
    initialProps: { id: a },
  });

  await waitFor(() => expect(result.current.events.length).toBeGreaterThan(0));
  rerender({ id: b });
  await waitFor(() => expect(result.current.events.length).toBeGreaterThan(0));
  rerender({ id: a });
  await waitFor(() => expect(result.current.stopped).toBe(true));

  const ids = result.current.events.map((e) => e.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(result.current.events.every((e) => e.run_id === a)).toBe(true);
  unmount();
});

test("test_a_read_that_only_ever_fails_after_the_run_ends_still_reaches_the_bound", async () => {
  const fake = new FakeApi();
  // The first read of every tick answers and the one after the terminal status always fails. With
  // the failure counter reset as soon as any read worked, each tick put it back to nought and the
  // view polled for ever on a service that was never going to answer.
  let reads = 0;
  fake.on(
    "GET",
    `/v1/runs/${RUN}/events`,
    () => {
      reads += 1;
      if (reads === 1) return body({ items: [event(1, 1, "run.run.queued")], reset: false });
      return reads % 2 === 0 ? errorResponse(503, "platform.database_unreachable") : body({ items: [], reset: false });
    },
    Infinity,
  );
  fake.on("GET", `/v1/runs/${RUN}`, () => body(runBody("succeeded")), Infinity);

  const wrapper = await hookHarness(fake);
  const { result, unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 5, maxBackoffMs: 5, giveUpAfterMs: 30 }), { wrapper });

  await waitFor(() => expect(result.current.stopped).toBe(true), { timeout: 2_000 });
  expect(result.current.error?.error.code).toBe("platform.database_unreachable");
  unmount();
});

test("test_a_run_finishes_even_when_a_tick_may_read_only_one_page", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  const wrapper = await hookHarness(fake);
  // One page a tick is the smallest budget there is, and it is the case that found the defect: with
  // the read that happens after a run ends sharing the budget the read before it had spent, that
  // read could never ask for anything, so the run was never established as over and the poll never
  // stopped. A budget that cannot be spent at all does not bound a tick, it stalls it.
  const { result, unmount } = renderHook(() => usePolledRun(runId, { intervalMs: 5, maxPagesPerTick: 1 }), { wrapper });

  await waitFor(() => expect(result.current.stopped).toBe(true), { timeout: 3_000 });
  expect(result.current.run?.status).toBe("succeeded");
  expect(result.current.events).toHaveLength(7);
  unmount();
});

test("test_a_bound_that_is_not_a_number_falls_back_to_one_that_is", async () => {
  // A give-up time of NaN is never exceeded, so it is a bound that can never be reached: the view
  // would have polled a dead service for as long as the page was open. The same shape as a page
  // budget of `Infinity`, which never runs down. The fallback is the default, so a fake clock.
  const mode: { fail: Fail | null } = { fail: { kind: "down" } };
  const { wrapper } = await outageHarness(mode);
  const { result, unmount } = renderHook(
    () => usePolledRun(RUN, { intervalMs: 1000, giveUpAfterMs: Number.NaN, maxBackoffMs: Number.NaN, timeoutMs: Number.POSITIVE_INFINITY }),
    { wrapper },
  );
  await advance(GIVE_UP_AFTER_MS + MAX_BACKOFF_MS + 1000);
  expect(result.current.stopped).toBe(true);
  expect(result.current.error?.error.message_key).toBe("ui.network_unreachable");
  unmount();
});

test("test_coming_back_to_a_run_whose_successor_never_answered_does_not_double_its_rows", async () => {
  const fake = new FakeApi();
  const a = fake.plantRun();
  const b = fake.plantRun();
  // **B never answers**, which is the sequence that matters. When B answers, its first update
  // replaces what is on screen and A's rows go with it; when it does not, A's rows are still there
  // while A's position has been forgotten — and the re-read on returning appended every one again.
  let askedAboutB = 0;
  const inner = fake.fetch;
  Object.defineProperty(fake, "fetch", {
    configurable: true,
    value: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const request = input instanceof Request ? input : new Request(input, init);
      if (new URL(request.url).pathname.includes(b)) {
        // Counted here rather than read from `fake.requests`: a request this wrapper answers never
        // reaches the fake, so the fake has no record of it to wait on.
        askedAboutB += 1;
        return new Promise<Response>(() => {});
      }
      return inner(input, init);
    },
  });
  const wrapper = await hookHarness(fake);
  const { result, rerender, unmount } = renderHook(({ id }: { id: string }) => usePolledRun(id, { intervalMs: 5 }), {
    wrapper,
    initialProps: { id: a },
  });

  await waitFor(() => expect(result.current.events.length).toBeGreaterThan(0));
  rerender({ id: b });
  await waitFor(() => expect(askedAboutB).toBeGreaterThan(0));
  const readsOfA = fake.requestsTo(`/v1/runs/${a}/events`).length;
  rerender({ id: a });

  // **Waited on the re-read, not on `stopped`.** A was already finished before the switch, so its
  // `stopped` is true the instant it comes back: a wait for that resolves before the returning poll
  // has read anything, and the duplicate rows this test exists to catch arrive after it.
  await waitFor(() => expect(fake.requestsTo(`/v1/runs/${a}/events`).length).toBeGreaterThan(readsOfA + 1));

  const ids = result.current.events.map((e) => e.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(result.current.events.every((e) => e.run_id === a)).toBe(true);
  unmount();
});

// ---- Backoff, give-up by elapsed time, Retry-After, and the retrying flag (fake clock) ----

afterEach(() => {
  vi.useRealTimers();
});

type Fail = { kind: "down" } | { kind: "status"; status: number; headers?: Record<string, string> };

/** A run whose events endpoint fails while `mode.fail` is set, recording when each events read arrived. */
async function outageHarness(mode: { fail: Fail | null }) {
  const fake = new FakeApi();
  const times: number[] = [];
  let next = 1;
  fake.on(
    "GET",
    `/v1/runs/${RUN}/events`,
    () => {
      // One new event per answered read, so a gap or a repeat across the outage shows in the ids.
      const n = next++;
      return body({ items: [event(1, n, `run.step.${n}`)], reset: false });
    },
    Infinity,
  );
  fake.on("GET", `/v1/runs/${RUN}`, () => body(runBody("running")), Infinity);
  const inner = fake.fetch;
  Object.defineProperty(fake, "fetch", {
    configurable: true,
    value: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const request = input instanceof Request ? input : new Request(input, init);
      if (new URL(request.url).pathname.endsWith("/events") && mode.fail) {
        times.push(Date.now());
        if (mode.fail.kind === "down") throw new TypeError("Failed to fetch");
        return errorResponse(mode.fail.status, "platform.database_unreachable", mode.fail.headers ?? {});
      }
      return inner(input, init);
    },
  });
  const wrapper = await hookHarness(fake);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  return { wrapper, times };
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

test("test_retries_back_off: the gap after the second failure is larger than after the first", async () => {
  const mode: { fail: Fail | null } = { fail: { kind: "down" } };
  const { wrapper, times } = await outageHarness(mode);
  const { unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 1000 }), { wrapper });
  await advance(10_000);
  expect(times.length).toBeGreaterThanOrEqual(3);
  expect(times[2] - times[1]).toBeGreaterThan(times[1] - times[0]);
  unmount();
});

test("test_a_four_second_outage_does_not_stop_the_poll_and_loses_no_events", async () => {
  const mode: { fail: Fail | null } = { fail: null };
  const { wrapper } = await outageHarness(mode);
  const { result, unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 1000 }), { wrapper });
  await advance(2500);
  const before = result.current.events.length;
  expect(before).toBeGreaterThan(0);
  mode.fail = { kind: "down" };
  await advance(4000);
  mode.fail = null;
  await advance(20_000);
  expect(result.current.stopped).toBe(false);
  expect(result.current.error).toBeNull();
  expect(result.current.events.length).toBeGreaterThan(before);
  // Consecutive and once each: nothing lost across the outage and nothing shown twice.
  expect(result.current.events.map((e) => e.seq)).toEqual(result.current.events.map((_, i) => i + 1));
  unmount();
});

test("test_gives_up_only_after_the_elapsed_bound_since_the_last_success", async () => {
  const mode: { fail: Fail | null } = { fail: null };
  const { wrapper } = await outageHarness(mode);
  const { result, unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 1000, giveUpAfterMs: 60_000 }), { wrapper });
  await advance(1500);
  mode.fail = { kind: "down" };
  await advance(50_000);
  expect(result.current.stopped).toBe(false);
  await advance(30_000);
  expect(result.current.stopped).toBe(true);
  expect(result.current.error?.error.message_key).toBe("ui.network_unreachable");
  expect(result.current.retrying).toBe(false);
  unmount();
});

test("test_a_failure_after_a_long_sleep_retries_rather_than_giving_up", async () => {
  const mode: { fail: Fail | null } = { fail: null };
  const { wrapper } = await outageHarness(mode);
  const { result, unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 1000, giveUpAfterMs: 60_000 }), { wrapper });
  await advance(1500);
  // The lid closes for ten minutes: the clock moves, no timer fires, nothing fails.
  vi.setSystemTime(Date.now() + 10 * 60_000);
  mode.fail = { kind: "down" };
  await advance(1500);
  expect(result.current.stopped).toBe(false);
  expect(result.current.retrying).toBe(true);
  unmount();
});

test("test_retry_after_is_honoured_on_a_rate_limit", async () => {
  const mode: { fail: Fail | null } = { fail: { kind: "status", status: 429, headers: { "retry-after": "20" } } };
  const { wrapper, times } = await outageHarness(mode);
  const { unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 1000 }), { wrapper });
  await advance(25_000);
  expect(times.length).toBeGreaterThanOrEqual(2);
  expect(times[1] - times[0]).toBeGreaterThanOrEqual(20_000);
  unmount();
});

test("test_retry_after_as_an_http_date_is_honoured_and_clamped", async () => {
  const date = new Date(Date.now() + 15_000).toUTCString();
  const mode: { fail: Fail | null } = { fail: { kind: "status", status: 503, headers: { "retry-after": date } } };
  const { wrapper, times } = await outageHarness(mode);
  const { unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 1000 }), { wrapper });
  await advance(20_000);
  expect(times[1] - times[0]).toBeGreaterThanOrEqual(13_000);
  unmount();
  const second: { fail: Fail | null } = { fail: { kind: "status", status: 503, headers: { "retry-after": "86400" } } };
  vi.useRealTimers();
  const again = await outageHarness(second);
  const hook = renderHook(() => usePolledRun(RUN, { intervalMs: 1000 }), { wrapper: again.wrapper });
  await advance(70_000);
  // A day asked for, a minute at most waited.
  expect(again.times.length).toBeGreaterThanOrEqual(2);
  expect(again.times[1] - again.times[0]).toBeLessThanOrEqual(60_000);
  hook.unmount();
});

test("test_retrying_is_true_during_failures_and_false_after_recovery", async () => {
  const mode: { fail: Fail | null } = { fail: null };
  const { wrapper } = await outageHarness(mode);
  const { result, unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 1000 }), { wrapper });
  await advance(1500);
  expect(result.current.retrying).toBe(false);
  mode.fail = { kind: "status", status: 503 };
  await advance(2500);
  expect(result.current.retrying).toBe(true);
  expect(result.current.stopped).toBe(false);
  mode.fail = null;
  await advance(10_000);
  expect(result.current.retrying).toBe(false);
  unmount();
});

test("a retry because nobody answered is the offline kind; a busy service's retry is not", async () => {
  const mode: { fail: Fail | null } = { fail: null };
  const { wrapper } = await outageHarness(mode);
  const { result, unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 1000 }), { wrapper });
  await advance(1500);
  expect(result.current.offline).toBe(false);
  mode.fail = { kind: "status", status: 503 };
  await advance(2500);
  expect(result.current.retrying).toBe(true);
  expect(result.current.offline).toBe(false);
  mode.fail = { kind: "down" };
  await advance(5000);
  expect(result.current.retrying).toBe(true);
  expect(result.current.offline).toBe(true);
  mode.fail = null;
  await advance(10_000);
  expect(result.current.retrying).toBe(false);
  expect(result.current.offline).toBe(false);
  unmount();
});

test("an access token that expires while the run's events are polled is refreshed once, with the refresh cookie and no bearer, and the poll goes on (oaf-api#610)", async () => {
  const fake = new FakeApi();
  let expired: string | null = null;
  let reads = 0;
  let started = false;
  // The events route answers as the API does for an expired bearer, and anything else as a live run.
  fake.on(
    "GET",
    `/v1/runs/${RUN}/events`,
    (req) => {
      if (expired !== null && req.headers.get("authorization") === `Bearer ${expired}`) return errorResponse(401, "auth.unauthenticated");
      reads += 1;
      return body({ items: reads === 1 ? [event(1, 1, "run.run.queued")] : started ? [event(1, 2, "run.run.started")] : [], reset: false });
    },
    Infinity,
  );
  fake.on("GET", `/v1/runs/${RUN}`, () => body(runBody("running")), Infinity);
  // A refresh is answered only once two reads have been refused, so both are waiting on it at once:
  // one refresh between them, not one each.
  let refused = 0;
  let bothRefused: () => void = () => undefined;
  const bothIn = new Promise<void>((resolve) => (bothRefused = resolve));
  const transport = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    if (expired !== null && new URL(request.url).pathname.endsWith("/v1/auth/refresh")) await Promise.race([bothIn, new Promise((r) => setTimeout(r, 1_000))]);
    const response = await fake.fetch(request);
    if (response.status === 401 && !new URL(request.url).pathname.includes("/v1/auth/") && ++refused === 2) bothRefused();
    return response;
  };
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: transport, channel: null });
  await session.resume();
  const wrapper = ({ children }: { children: ReactNode }) => <Providers session={session}>{children}</Providers>;
  const { result, unmount } = renderHook(() => usePolledRun(RUN, { intervalMs: 5 }), { wrapper });
  await waitFor(() => expect(result.current.events.map((e) => e.type)).toEqual(["run.run.queued"]));

  // The token expires mid-poll, while another read of the page is in flight too.
  const refreshesBefore = fake.requestsTo("/v1/auth/refresh").length;
  expired = session.token;
  fake.expireToken(expired);
  const client = createApiClient(fake.baseUrl, session);
  const other = client.GET("/v1/me");
  started = true;

  await waitFor(() => expect(result.current.events.map((e) => e.type)).toEqual(["run.run.queued", "run.run.started"]));
  expect((await other).response.ok).toBe(true);
  const refreshes = fake.requestsTo("/v1/auth/refresh").slice(refreshesBefore);
  expect(refreshes).toHaveLength(1);
  // The one refresh carries what the auth service needs: the cookie (credentials included) and the header.
  expect(refreshes[0].credentials).toBe("include");
  expect(refreshes[0].headers.get("x-oaf-auth")).toBe("1");
  // And no bearer: the one it would carry is the one that just expired (oaf-api#610).
  expect(refreshes[0].headers.get("authorization")).toBeNull();
  expect(session.state).toBe("signed_in");
  expect(session.token).not.toBe(expired);
  unmount();
});

test("test_a_resumed_run_never_steps_back_to_starting (oaf-ui#145, N5)", async () => {
  const fake = new FakeApi();
  // What the instance answered for "UX Test Website to CSV": the service re-claims the run when its
  // agent step ends, so it reads `starting` between `waiting` and `running` again.
  const statuses = ["starting", "running", "waiting", "starting", "queued", "running", "succeeded"];
  let reads = 0;
  fake.on("GET", `/v1/runs/${RUN}/events`, () => body({ items: [], reset: false }), Infinity);
  fake.on("GET", `/v1/runs/${RUN}`, () => body(runBody(statuses[Math.min(reads++, statuses.length - 1)])), Infinity);
  const wrapper = await hookHarness(fake);
  const shown: string[] = [];
  const { result, unmount } = renderHook(
    () => {
      const polled = usePolledRun(RUN, { intervalMs: 5 });
      if (polled.run && shown.at(-1) !== polled.run.status) shown.push(polled.run.status);
      return polled;
    },
    { wrapper },
  );
  await waitFor(() => expect(result.current.stopped).toBe(true));
  // The first `starting` is the run getting ready; once it worked, it reads as working until it ends.
  expect(shown).toEqual(["starting", "running", "waiting", "running", "succeeded"]);
  unmount();
});
