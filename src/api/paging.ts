// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { uiError } from "./errors";

/**
 * How many pages a whole-list read follows before it gives up. At the 100 a page `listMyMemberships`
 * allows that is 5,000 rows — far past any real list — so reaching it means the cursor is not
 * ending, and the walk stops rather than calling forever.
 */
export const MAX_PAGES = 50;

/**
 * Every item of a cursor-paged list: calls `fetchPage` with `undefined`, then with each
 * `next_cursor`, until one comes back `null`.
 *
 * A page's refusal is thrown as it came. Running out of pages throws too, as
 * `ui.unknown_error_key`, rather than returning what was read so far: a list that silently stops
 * part way looks complete, and the person has no way to tell that a workspace is missing.
 */
export async function walkPages<T>(
  fetchPage: (cursor: string | undefined) => Promise<{ items: T[]; next_cursor?: string | null }>,
  maxPages: number = MAX_PAGES,
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const result = await fetchPage(cursor);
    items.push(...result.items);
    cursor = result.next_cursor ?? undefined;
    if (cursor === undefined) return items;
  }
  throw uiError("ui.unknown_error_key");
}

/**
 * How many more pages one read follows when a page comes back with no rows but a `next_cursor`. A
 * service may answer a short or even empty page and still say more follow: it filters what the caller
 * may see after it has read the rows (oaf-api documents this for `listAgents` and `listConnections`).
 * Five is enough to step over a run of hidden rows, and bounds what one press of Next can cost.
 */
export const MAX_EMPTY_FOLLOWS = 5;

/**
 * The part of React Query's query function context `readPage` uses: whose query this read is, and its
 * abort signal. Pass the context object itself, not `signal` taken out of it: reading `signal` tells
 * React Query the read can be cancelled, and `readPage` does that only once it follows an empty page.
 */
export type PageQuery = { readonly client: QueryClient; readonly queryKey: QueryKey; readonly signal: AbortSignal };

/** What one `readPage` may be told: the query it reads for, and how many empty pages it steps over. */
export type ReadPageOptions = { query?: PageQuery; maxFollows?: number };

/** How many reads each page `readPage` answered took (the page itself, and the empty ones before it). */
const readsTaken = new WeakMap<object, number>();

/**
 * Whether no screen waits for `query` any more: a search typed over, or a screen left. It is then
 * cancelled as React Query cancels a query nobody observes, so what it had before is kept.
 */
function unwanted(query: PageQuery): boolean {
  const cached = query.client.getQueryCache().find({ queryKey: query.queryKey, exact: true });
  if (cached === undefined || cached.getObserversCount() > 0) return false;
  void query.client.cancelQueries({ queryKey: query.queryKey, exact: true });
  return true;
}

/**
 * One page of a cursor-paged list for a screen that shows a page at a time: reads from `cursor`, and
 * while the page has no rows and a `next_cursor`, reads on from that cursor, at most
 * `MAX_EMPTY_FOLLOWS` times more. It answers the first page that has rows, with that page's own
 * `next_cursor`, so the next page starts after every row already read.
 *
 * A short page with a cursor is answered as it came: it has rows, and the pager offers the rest. An
 * empty page still holding a cursor after the bound is answered too, and the screen offers Next
 * rather than saying the list is empty (`listIsEmpty`).
 *
 * With `query` (the query function's context, for a query a screen observes), the extra reads stop
 * when nobody waits for them: before each one the query must still be observed, and each one carries
 * the query's abort signal (`fetchPage`'s second argument), so React Query cancels the read in flight
 * when the screen stops observing. The first read goes as any read does: a screen mounted twice in a
 * row (React's StrictMode) keeps it rather than reading it twice.
 */
export async function readPage<P extends { items: unknown[]; next_cursor?: string | null }>(
  fetchPage: (cursor: string | undefined, signal?: AbortSignal) => Promise<P>,
  cursor: string | undefined,
  { query, maxFollows = MAX_EMPTY_FOLLOWS }: ReadPageOptions = {},
): Promise<P> {
  let page = await fetchPage(cursor);
  let reads = 1;
  for (let follow = 0; follow < maxFollows && page.items.length === 0 && page.next_cursor; follow++) {
    if (query !== undefined && unwanted(query)) throw new DOMException("No screen waits for this list any more.", "AbortError");
    const signal = query?.signal;
    signal?.throwIfAborted();
    page = await fetchPage(page.next_cursor, signal);
    reads += 1;
  }
  readsTaken.set(page, reads);
  return page;
}

/**
 * How many reads `page` took: more than one when `readPage` stepped over empty pages to reach it. A
 * screen that reads several pages on its own (not on a press) adds these up to bound what it costs.
 */
export function readsOf(page: object): number {
  return readsTaken.get(page) ?? 1;
}

/**
 * The first item of a cursor-paged list that `found` accepts, or `null` once the list has ended
 * without one. For a screen that looks for one row (an open conversation, a membership): a short or
 * empty page with a cursor is read on from, so "none" is only said when there is nothing after it.
 * Running out of pages throws, as `walkPages` does, rather than answering "none" it cannot know.
 */
export async function findInPages<T>(
  fetchPage: (cursor: string | undefined) => Promise<{ items: T[]; next_cursor?: string | null }>,
  found: (item: T) => boolean,
  maxPages: number = MAX_PAGES,
): Promise<T | null> {
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const result = await fetchPage(cursor);
    const match = result.items.find(found);
    if (match !== undefined) return match;
    cursor = result.next_cursor ?? undefined;
    if (cursor === undefined) return null;
  }
  throw uiError("ui.unknown_error_key");
}

/** No rows and nothing after them: the only page that says a list is empty. */
export function listIsEmpty(page: { items: unknown[]; next_cursor?: string | null }): boolean {
  return page.items.length === 0 && !page.next_cursor;
}

/**
 * No rows, yet a cursor says the list goes on: what `readPage` answers once it has stepped over as
 * many empty pages as it may. What the list holds is not known, so a screen that keeps this one page
 * must not say "none" (no runs, never run, no open request): it says there may be more.
 */
export function notFoundYet(page: { items: unknown[]; next_cursor?: string | null }): boolean {
  return page.items.length === 0 && Boolean(page.next_cursor);
}
