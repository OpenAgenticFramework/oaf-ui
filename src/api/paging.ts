// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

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
 * One page of a cursor-paged list for a screen that shows a page at a time: reads from `cursor`, and
 * while the page has no rows and a `next_cursor`, reads on from that cursor, at most
 * `MAX_EMPTY_FOLLOWS` times more. It answers the first page that has rows, with that page's own
 * `next_cursor`, so the next page starts after every row already read.
 *
 * A short page with a cursor is answered as it came: it has rows, and the pager offers the rest. An
 * empty page still holding a cursor after the bound is answered too, and the screen offers Next
 * rather than saying the list is empty (`listIsEmpty`).
 */
export async function readPage<P extends { items: unknown[]; next_cursor?: string | null }>(
  fetchPage: (cursor: string | undefined) => Promise<P>,
  cursor: string | undefined,
  maxFollows: number = MAX_EMPTY_FOLLOWS,
): Promise<P> {
  let page = await fetchPage(cursor);
  for (let follow = 0; follow < maxFollows && page.items.length === 0 && page.next_cursor; follow++) {
    page = await fetchPage(page.next_cursor);
  }
  return page;
}

/** No rows and nothing after them: the only page that says a list is empty. */
export function listIsEmpty(page: { items: unknown[]; next_cursor?: string | null }): boolean {
  return page.items.length === 0 && !page.next_cursor;
}
