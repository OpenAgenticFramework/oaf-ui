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
