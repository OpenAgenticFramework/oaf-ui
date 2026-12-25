// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A whole run's events, every page** (review #286 P2). `listRunEvents` serves a run's events oldest first, `limit`
 * at a time (1..200, 50 when not asked; oaf-orchestrator `list_run_events`, oaf-kernel `pagination.py`), after the
 * position `after` (`<epoch>.<seq>`, M09 `EventCursor`), and says nothing of a next page: its query never returns
 * fewer than `limit` rows while more are left, so a short page is the last (as `poll.ts` reads it). There is no filter
 * by type and no newest-first order, so a figure from the end of a run (`run.engine.finished`) needs every page.
 *
 * What is read is all of the run or nothing: a refused page, or a stream rebuilt part way (`reset`), throws rather
 * than return the pages before it, and so does a run past `EVENTS_PAGES` pages, and a read whose `signal` was aborted
 * (each page is sent with it, review #287 P2-1). A caller never shows a part of a run as the whole, and a query that
 * throws keeps nothing in its cache.
 */
import type { ApiClient } from "./client";
import { uiError } from "./errors";
import { eventCursor, type RunEvent } from "./runs";

/** One page: the most the service serves. */
export const EVENTS_PAGE = 200;
/** The most pages one read follows: 10,000 events, far past any run seen; past it the read gives up. */
export const EVENTS_PAGES = 50;

export async function readWholeRun(client: ApiClient, runId: string, signal?: AbortSignal): Promise<RunEvent[]> {
  const events: RunEvent[] = [];
  for (let page = 0; page < EVENTS_PAGES; page++) {
    // A reader no longer wanted stops here, between pages, whether or not its last request heard the abort.
    signal?.throwIfAborted();
    const after = events.length > 0 ? eventCursor(events[events.length - 1]) : undefined;
    const { data, error } = await client.GET("/v1/runs/{run_id}/events", { params: { path: { run_id: runId }, query: { after, limit: EVENTS_PAGE } }, signal });
    if (!data) throw error;
    signal?.throwIfAborted();
    // A position the service no longer knows: what was read belongs to a stream that was rebuilt.
    if (after !== undefined && data.reset) throw uiError("ui.stream_interrupted");
    events.push(...data.items);
    if (data.items.length < EVENTS_PAGE) return events;
  }
  throw uiError("ui.unknown_error_key");
}
