// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The two polls this UI makes.
 *
 * The edit-lock viewer's (M16 section 2; ADR 0008 point 3): while someone else holds the lock,
 * re-read the draft every 2–3 s with `If-None-Match`, keep what we have on 304, replace it on 200.
 *
 * And a run's, until the run ends: the events after the cursor we hold, plus the run itself, every
 * second. The live transport for a run is the event stream (`useRunEvents`, ADR 0015); this poll is
 * what the first screens use while the stream is not yet wired through the gateway, and it reads the
 * same cursor so a page can change transport without changing what it shows.
 */
import { useEffect, useRef, useState } from "react";
import { asErrorBody, NetworkUnreachableError, type ApiErrorBody } from "./errors";
import { useApi } from "./react";
import { eventCursor, isRunOver, type Run, type RunEvent } from "./runs";

export const EDIT_LOCK_POLL_MS = 2500;

/** One conditional read: the caller passes the ETag to send; answers the response and its body. */
export type ConditionalLoad<T> = (ifNoneMatch: string | undefined) => Promise<{ response: Response; data?: T }>;

export function useConditionalPoll<T>(
  load: ConditionalLoad<T>,
  opts: { enabled?: boolean; intervalMs?: number } = {},
): { data: T | undefined; version: string | undefined } {
  const enabled = opts.enabled ?? true;
  const intervalMs = opts.intervalMs ?? EDIT_LOCK_POLL_MS;
  const [state, setState] = useState<{ data: T | undefined; version: string | undefined }>({ data: undefined, version: undefined });
  const etag = useRef<string | undefined>(undefined);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const { response, data } = await loadRef.current(etag.current);
        if (!stopped && response.status === 200 && data !== undefined) {
          etag.current = response.headers.get("etag") ?? undefined;
          setState({ data, version: etag.current });
        }
      } catch {
        // A failed poll is retried on the next tick; the banner keeps showing the last copy.
      }
      if (!stopped) timer = setTimeout(tick, intervalMs);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [enabled, intervalMs]);

  return state;
}



/** How often a run's events and status are re-read while the run is still moving (S8). */
export const RUN_POLL_MS = 1000;

/**
 * How long the poll keeps retrying, measured from the last answer it got, before it stops and says so.
 *
 * The bound is on **time since the last success**, not on a count of attempts. Retries back off, so a
 * count of four covered about four seconds of a restarting API and stopped a run's page for good while
 * the run was still going. What must be bounded is the case where nothing is coming back, because that
 * is the one a person cannot tell from a quiet run; two minutes covers a restart and not an outage.
 */
export const GIVE_UP_AFTER_MS = 120_000;

/** The longest wait between two retries: 1, 2, 4, 8, 16 s and then this. */
export const MAX_BACKOFF_MS = 30_000;

/** The longest `Retry-After` honoured. A service asking for an hour is not asking this page to wait one. */
export const MAX_RETRY_AFTER_MS = 60_000;

/**
 * How long one read may take before it counts as a poll that did not answer.
 *
 * A failure bound cannot bound anything if a request simply never settles: nothing throws, the next
 * tick is never scheduled, and the view sits for ever showing a run that is still going. The deadline
 * is what turns that into a missed poll, and a stretch of missed polls into an answer.
 */
export const POLL_TIMEOUT_MS = 15_000;

/** How many pages of events one tick may read before it leaves the rest to the next one. */
export const MAX_PAGES_PER_TICK = 50;

/** What one `listRunEvents` asks for. The kernel's page params allow up to 200. */
export const EVENT_PAGE = 200;

export interface PolledRun {
  /** The run as last read, or `undefined` before the first answer. */
  run: Run | undefined;
  /** Every event read so far, oldest first. */
  events: RunEvent[];
  /** Why the poll stopped, when it stopped for a reason a person needs to see. */
  error: ApiErrorBody | null;
  /** True once the run reached a terminal status, or the poll gave up. */
  stopped: boolean;
  /** True while reads are failing and being tried again, so the page can say it is reconnecting. */
  retrying: boolean;
}

/** Shared because it is never written to: the state before the first answer, and between runs. */
const NOTHING_YET: PolledRun = Object.freeze({ run: undefined, events: [], error: null, stopped: false, retrying: false });

/**
 * A bound has to be a finite whole number of at least one, or it bounds nothing.
 *
 * `Infinity - 1` is `Infinity`, so a page budget of `Infinity` never runs down and one tick could
 * read for ever; a give-up time of `NaN` could never be reached.
 * Both arrive the same way — a caller passing a number it worked out rather than typed — and both
 * turn a loop that is bounded by construction into one that is not.
 */
function bound(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
}

/** A refusal, carrying the status as well as the body: the two decide different things. */
class Refusal extends Error {
  constructor(
    readonly body: ApiErrorBody,
    readonly status: number,
    /** The wait the service asked for with `Retry-After`, in ms, or `undefined`. */
    readonly retryAfterMs?: number,
  ) {
    super(body.error.code);
    this.name = "Refusal";
  }
}

/** `Retry-After` is whole seconds or an HTTP date; anything else is no instruction. */
function parseRetryAfter(value: string | null, now: number): number | undefined {
  if (value === null) return undefined;
  const text = value.trim();
  if (/^\d+$/.test(text)) return Math.min(Number(text) * 1000, MAX_RETRY_AFTER_MS);
  const at = Date.parse(text);
  if (Number.isNaN(at)) return undefined;
  return Math.min(Math.max(at - now, 0), MAX_RETRY_AFTER_MS);
}

function refusal(error: unknown, response: Response): Refusal {
  const retryAfter = response.status === 429 || response.status === 503 ? parseRetryAfter(response.headers.get("retry-after"), Date.now()) : undefined;
  return new Refusal(asErrorBody(error), response.status, retryAfter);
}

/**
 * Whether a failed read is worth trying again.
 *
 * A dropped connection and a read that ran out of time may both answer next second. So may a service
 * that said **not now** rather than **no**: `429` and every `5xx` are the service asking to be asked
 * again, and treating them as final left a view permanently stopped on a rate limit that had already
 * expired. A `404` will answer the same way for ever, and retrying it is only noise.
 */
function worthRetrying(thrown: unknown): boolean {
  if (thrown instanceof NetworkUnreachableError) return true;
  return thrown instanceof Refusal && (thrown.status === 429 || thrown.status >= 500);
}

/** A position in a run's stream. `eventCursor` is the one place that knows how one is written. */
type Position = Pick<RunEvent, "epoch" | "seq">;

function isAfter(a: Position, b: Position): boolean {
  return a.epoch > b.epoch || (a.epoch === b.epoch && a.seq > b.seq);
}

/** How far through the stream this run's view has been brought, kept across restarts of the effect. */
interface Progress {
  /** Ids already on screen, so an event delivered twice is a row once. */
  seen: Set<string>;
  /** The position of the furthest event shown, or none. */
  at: Position | null;
}

/**
 * A run's events and status, re-read every second until the run ends.
 *
 * **Events first, then the status, and the status is not shown until the events that explain it
 * are.** A run that ends between the two reads has written its terminal event already (M09 section 3
 * *Run end* records the state and its event together), so the poll reads the events once more before
 * it stops. Without that, a run whose last events landed in the gap showed "Done" over a timeline
 * that never reached the end — and since the poll had stopped, nothing would ever fetch them.
 *
 * **A refusal ends the poll; a dropped connection, a deadline and a "not now" do not.**
 *
 * **Nothing advances until it is on screen.** `seen` and the cursor move in the same step as the
 * events they describe, after the cancellation check — so a tick whose answer is thrown away (the
 * discarded first mount of a `StrictMode` effect) costs the view nothing, and a restarted effect
 * resumes from what is displayed instead of reading the stream again and doubling every row.
 */
export function usePolledRun(
  runId: string,
  opts: { intervalMs?: number; giveUpAfterMs?: number; maxBackoffMs?: number; timeoutMs?: number; maxPagesPerTick?: number } = {},
): PolledRun {
  const client = useApi();
  const intervalMs = bound(opts.intervalMs, RUN_POLL_MS);
  const giveUpAfter = bound(opts.giveUpAfterMs, GIVE_UP_AFTER_MS);
  const maxBackoff = bound(opts.maxBackoffMs, MAX_BACKOFF_MS);
  const timeoutMs = bound(opts.timeoutMs, POLL_TIMEOUT_MS);
  // Lowered by a test, so "a run with more events than one tick may read" is a few hundred rather
  // than ten thousand: the behaviour is the same and only the arithmetic is smaller.
  const maxPages = bound(opts.maxPagesPerTick, MAX_PAGES_PER_TICK);
  const [state, setState] = useState<PolledRun & { key: string }>({ ...NOTHING_YET, key: runId });
  /**
   * Progress by run, **read and written only from the effect**.
   *
   * Not reset during render, which is where it was: a render for another run that React then
   * abandons — one that suspends, one thrown away under concurrent rendering — would have cleared
   * the progress of the run still on screen, and the next restart of its effect would read the
   * stream from the beginning and append every row a second time. An effect only runs for a render
   * that was committed, so doing it here cannot be undone by a render that never counted.
   */
  const progressByRun = useRef(new Map<string, Progress>());

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let missed = 0;
    // When the current run of failures began. Not the time of the last success: a laptop that slept
    // for an hour has had no failures in that hour, and its first one on waking is not the last.
    let failingSince: number | undefined;
    const known = progressByRun.current.get(runId);
    const held = known ?? { seen: new Set<string>(), at: null };
    // Only the run being polled, so this cannot grow with every run a page visits.
    progressByRun.current = new Map([[runId, held]]);
    const update = (f: (s: PolledRun) => Partial<PolledRun>) =>
      setState((s) => {
        const base: PolledRun = s.key === runId ? s : NOTHING_YET;
        return { key: runId, ...base, ...f(base) };
      });

    // **And then the two are in step.** Starting with no progress for this run means nothing of its
    // stream has been read, so anything still displayed for it is from a view that was dropped —
    // showing run B and coming back to A left A's rows on screen with A's position forgotten, and
    // the re-read appended every one of them a second time. Clearing them costs a second of an
    // empty timeline and is the only answer that cannot double a row.
    if (!known) update(() => ({ events: [] }));

    /** One `listRunEvents`, with the position we hold; throws a `Refusal` or a transport failure. */
    const readPage = async () => {
      const { data, error, response } = await client.GET("/v1/runs/{run_id}/events", {
        params: { path: { run_id: runId }, query: { after: held.at ? eventCursor(held.at) : undefined, limit: EVENT_PAGE } },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (data === undefined) throw refusal(error, response);
      return data;
    };

    /** Pages this tick may still read. Shared by both of its reads, and reset at the top of a tick. */
    let budget = maxPages;

    /**
     * Reads pages until one comes back short, which is the only answer that means "that is all there
     * is". A full page says the opposite, and waiting a second before asking for the rest would show
     * a run's timeline a page at a time long after it had finished.
     *
     * **Answers whether it established the end of the stream** — that is, whether it saw a short
     * page. Running out of the tick's page budget is not the same as having read everything, and
     * treating it as such lost the tail of any run with more events than one tick may read: the poll
     * stopped, so nothing would ever fetch them. `false` does not promise there is more (the budget
     * may have run out on an exact multiple of the page size); it says the end was not established,
     * which is the thing the caller must not assume.
     */
    const readEvents = async (): Promise<boolean> => {
      while (budget > 0) {
        budget -= 1;
        const batch = await readPage();
        // `reset`: the stream was rebuilt, so the position we hold names an event of another epoch.
        // Everything shown came from the old one and none of it is still addressable.
        const seen = batch.reset ? new Set<string>() : new Set(held.seen);
        const fresh: RunEvent[] = [];
        for (const event of batch.items) {
          // Within the batch as well as across batches: one page answered with the same event twice
          // is one row, and two rows would also share a React key.
          if (seen.has(event.id)) continue;
          seen.add(event.id);
          fresh.push(event);
        }
        // By position, not by the order they were handed over: the timeline is the run's order.
        fresh.sort((a, b) => a.epoch - b.epoch || a.seq - b.seq);
        // Nothing read after the effect was cancelled is shown, so nothing is recorded as shown
        // either. The answer is unobserved — the caller checks `cancelled` next — and `false` is the
        // honest one: this did not get to the end of the stream.
        if (cancelled) return false;
        held.seen = seen;
        if (batch.reset) held.at = null;
        for (const event of batch.items) {
          // Only forward, and the furthest rather than the last: a replayed page ending behind where
          // we are, or a page answered out of order, would otherwise walk the cursor backwards and
          // the poll would read the same span for ever.
          if (held.at === null || isAfter(event, held.at)) held.at = { epoch: event.epoch, seq: event.seq };
        }
        if (batch.reset || fresh.length)
          update((s) => {
            const base = batch.reset ? [] : s.events;
            const merged = [...base, ...fresh];
            // Appended when the page carries on from the last row, which is every ordinary answer;
            // sorted only when it does not, so the timeline is in the run's order even then without
            // re-sorting a long run's whole stream every second.
            const last = base.at(-1);
            const carriesOn = last === undefined || fresh.length === 0 || isAfter(fresh[0], last);
            return { events: carriesOn ? merged : merged.sort((a, b) => a.epoch - b.epoch || a.seq - b.seq) };
          });
        if (batch.items.length < EVENT_PAGE) return true;
      }
      return false;
    };

    const tick = async () => {
      let delay = intervalMs;
      try {
        budget = maxPages;
        await readEvents();
        if (cancelled) return;
        const { data: run, error, response } = await client.GET("/v1/runs/{run_id}", {
          params: { path: { run_id: runId } },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (run === undefined) throw refusal(error, response);
        if (cancelled) return;
        // The run has ended: read its events once more, so the timeline is whole before "Done" and
        // before this poll stops asking. A run with more events than this tick may read is not shown
        // as finished yet either — the next tick carries on from the cursor and finishes the job.
        // **A budget of its own**, rather than whatever the read above left. With one page a tick the
        // first read spent it and this one could never ask for anything, so `whole` was false for
        // ever and a finished run was never shown as finished at all. Two budgets still bound the
        // tick; a budget that cannot be spent at all does not bound it, it stalls it.
        budget = maxPages;
        const whole = isRunOver(run) ? await readEvents() : false;
        if (cancelled) return;
        // **After every read of the tick, not after the first one that worked.** Resetting it before
        // the read above meant a drain that failed every time could never reach the bound: each tick
        // put the counter back to nought and the view polled for ever.
        missed = 0;
        failingSince = undefined;
        if (isRunOver(run) && !whole) {
          // What is on screen is behind the run: keep the status it had rather than announcing an
          // ending the timeline has not reached.
          update((s) => ({ run: s.run, error: null, stopped: false, retrying: false }));
        } else {
          update(() => ({ run, error: null, stopped: isRunOver(run), retrying: false }));
          if (isRunOver(run)) return;
        }
      } catch (thrown) {
        if (cancelled) return;
        if (!worthRetrying(thrown)) {
          update(() => ({ error: asErrorBody(thrown instanceof Refusal ? thrown.body : thrown), stopped: true, retrying: false }));
          return;
        }
        missed += 1;
        failingSince ??= Date.now();
        if (Date.now() - failingSince >= giveUpAfter) {
          update(() => ({ error: asErrorBody(thrown instanceof Refusal ? thrown.body : thrown), stopped: true, retrying: false }));
          return;
        }
        update(() => ({ retrying: true }));
        // 1, 2, 4 ... times the interval up to the cap; a service that said how long it wants is
        // never asked sooner than that.
        const backoff = Math.min(intervalMs * 2 ** (missed - 1), maxBackoff);
        delay = Math.max(backoff, thrown instanceof Refusal ? (thrown.retryAfterMs ?? 0) : 0);
      }
      if (!cancelled) timer = setTimeout(() => void tick(), delay);
    };

    void tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [client, runId, intervalMs, giveUpAfter, maxBackoff, timeoutMs, maxPages]);

  // A different run starts empty rather than showing the last one's timeline for a tick.
  if (state.key !== runId) return NOTHING_YET;
  return { run: state.run, events: state.events, error: state.error, stopped: state.stopped, retrying: state.retrying };
}
