// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";
import { MAX_EMPTY_FOLLOWS, MAX_PAGES, findInPages, listIsEmpty, notFoundYet, readPage, readsOf, walkPages } from "./paging";

test("walkPages follows next_cursor to the end, including an empty last page", async () => {
  const pages: Record<string, { items: number[]; next_cursor: string | null }> = {
    "": { items: [1, 2], next_cursor: "a" },
    a: { items: [3, 4], next_cursor: "b" },
    // The service ends a list that is an exact multiple of the page on an empty page.
    b: { items: [], next_cursor: null },
  };
  const seen: (string | undefined)[] = [];
  const items = await walkPages(async (cursor) => {
    seen.push(cursor);
    return pages[cursor ?? ""];
  });
  expect(items).toEqual([1, 2, 3, 4]);
  expect(seen).toEqual([undefined, "a", "b"]);
});

test("walkPages stops at the page cap and throws instead of returning a partial list", async () => {
  let calls = 0;
  const walk = walkPages(async () => {
    calls += 1;
    return { items: [calls], next_cursor: `c${calls}` };
  });
  await expect(walk).rejects.toMatchObject({ error: { code: "ui.unknown_error_key" } });
  expect(calls).toBe(MAX_PAGES);
});

test("walkPages passes a page's refusal through unchanged", async () => {
  const refusal = { error: { code: "request.validation", message: "", message_key: "errors.request.validation", details: {}, request_id: "r" } };
  await expect(walkPages(() => Promise.reject(refusal))).rejects.toBe(refusal);
});

test("readPage follows a page that comes back empty with a cursor, and stops at the first rows", async () => {
  const pages: Record<string, { items: number[]; next_cursor: string | null }> = {
    "": { items: [], next_cursor: "a" },
    a: { items: [], next_cursor: "b" },
    b: { items: [7], next_cursor: "c" },
    c: { items: [8], next_cursor: null },
  };
  const seen: (string | undefined)[] = [];
  const page = await readPage(async (cursor) => {
    seen.push(cursor);
    return pages[cursor ?? ""];
  }, undefined);
  // The rows of the first page that has any, and that page's cursor: the next read starts after it.
  expect(page).toEqual({ items: [7], next_cursor: "c" });
  expect(seen).toEqual([undefined, "a", "b"]);
});

test("readPage keeps a short page with a cursor as it came, with no extra read", async () => {
  const seen: (string | undefined)[] = [];
  const page = await readPage(async (cursor) => {
    seen.push(cursor);
    return { items: [1], next_cursor: "more" };
  }, "start");
  expect(page).toEqual({ items: [1], next_cursor: "more" });
  expect(seen).toEqual(["start"]);
});

test("readPage gives up after MAX_EMPTY_FOLLOWS extra reads and answers the empty page with its cursor", async () => {
  let calls = 0;
  const page = await readPage(async () => {
    calls += 1;
    return { items: [] as number[], next_cursor: `c${calls}` };
  }, undefined);
  expect(calls).toBe(1 + MAX_EMPTY_FOLLOWS);
  expect(page).toEqual({ items: [], next_cursor: `c${calls}` });
});

test("readPage ends on an empty page with no cursor: the list is empty", async () => {
  const page = await readPage(async () => ({ items: [] as number[], next_cursor: null }), undefined);
  expect(page).toEqual({ items: [], next_cursor: null });
  expect(listIsEmpty(page)).toBe(true);
  expect(listIsEmpty({ items: [], next_cursor: "more" })).toBe(false);
  expect(listIsEmpty({ items: [1], next_cursor: null })).toBe(false);
});

test("notFoundYet: only an empty page that still has a cursor leaves what the list holds unknown", async () => {
  const page = await readPage(async () => ({ items: [] as number[], next_cursor: "more" }), undefined, { maxFollows: 1 });
  expect(notFoundYet(page)).toBe(true);
  expect(listIsEmpty(page)).toBe(false);
  expect(notFoundYet({ items: [], next_cursor: null })).toBe(false);
  expect(notFoundYet({ items: [1], next_cursor: "more" })).toBe(false);
  expect(notFoundYet({ items: [] })).toBe(false);
});

/** A query React Query knows, observed by a screen unless `observed` is false, and its context. */
function pageQuery(observed = true) {
  const client = new QueryClient();
  const queryKey = ["list"];
  const controller = new AbortController();
  const observer = new QueryObserver(client, { queryKey, queryFn: () => null, enabled: false });
  const unsubscribe = observed ? observer.subscribe(() => undefined) : () => undefined;
  client.getQueryCache().build(client, { queryKey });
  return { query: { client, queryKey, signal: controller.signal }, controller, unsubscribe };
}

test("readPage sends the first read with no signal, and each extra read with the query's", async () => {
  const { query } = pageQuery();
  const signals: (AbortSignal | undefined)[] = [];
  let calls = 0;
  await readPage(
    async (_cursor, signal) => {
      signals.push(signal);
      calls += 1;
      return calls < 3 ? { items: [] as number[], next_cursor: `c${calls}` } : { items: [1], next_cursor: null };
    },
    undefined,
    { query },
  );
  expect(signals).toEqual([undefined, query.signal, query.signal]);
});

test("readPage stops following once nobody observes the query, and cancels it", async () => {
  const { query, unsubscribe } = pageQuery();
  const cancel = vi.spyOn(query.client, "cancelQueries");
  let calls = 0;
  const read = readPage(
    async () => {
      calls += 1;
      // The screen is left (or the search typed over) while the second page is read.
      if (calls === 2) unsubscribe();
      return { items: [] as number[], next_cursor: `c${calls}` };
    },
    undefined,
    { query },
  );
  await expect(read).rejects.toMatchObject({ name: "AbortError" });
  expect(calls).toBe(2);
  expect(cancel).toHaveBeenCalledWith({ queryKey: query.queryKey, exact: true });
});

test("readPage stops following once the query's signal is aborted", async () => {
  const { query, controller } = pageQuery();
  let calls = 0;
  const read = readPage(
    async () => {
      calls += 1;
      if (calls === 2) controller.abort();
      return { items: [] as number[], next_cursor: `c${calls}` };
    },
    undefined,
    { query },
  );
  await expect(read).rejects.toMatchObject({ name: "AbortError" });
  expect(calls).toBe(2);
});

test("readsOf tells how many reads a page took: one for a page with rows, more for the empty ones stepped over", async () => {
  const full = await readPage(async () => ({ items: [1], next_cursor: null }), undefined);
  expect(readsOf(full)).toBe(1);
  let calls = 0;
  const empty = await readPage(async () => {
    calls += 1;
    return { items: [] as number[], next_cursor: `c${calls}` };
  }, undefined);
  expect(readsOf(empty)).toBe(1 + MAX_EMPTY_FOLLOWS);
  expect(readsOf({ items: [], next_cursor: null })).toBe(1);
});

test("findInPages reads on past short and empty pages until a row matches, and no further", async () => {
  const pages: Record<string, { items: number[]; next_cursor: string | null }> = {
    "": { items: [], next_cursor: "a" },
    a: { items: [1], next_cursor: "b" },
    b: { items: [2, 3], next_cursor: "c" },
    c: { items: [4], next_cursor: null },
  };
  const seen: (string | undefined)[] = [];
  const found = await findInPages(
    async (cursor) => {
      seen.push(cursor);
      return pages[cursor ?? ""];
    },
    (n) => n === 3,
  );
  expect(found).toBe(3);
  expect(seen).toEqual([undefined, "a", "b"]);
});

test("findInPages answers null only once the list has ended", async () => {
  const found = await findInPages(async (cursor) => (cursor ? { items: [2], next_cursor: null } : { items: [], next_cursor: "a" }), (n) => n === 9);
  expect(found).toBeNull();
});

test("findInPages stops at its page cap and throws rather than answering not found", async () => {
  let calls = 0;
  const find = findInPages(
    async () => {
      calls += 1;
      return { items: [] as number[], next_cursor: `c${calls}` };
    },
    () => true,
    4,
  );
  await expect(find).rejects.toMatchObject({ error: { code: "ui.unknown_error_key" } });
  expect(calls).toBe(4);
});
