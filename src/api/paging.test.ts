// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { MAX_EMPTY_FOLLOWS, MAX_PAGES, listIsEmpty, readPage, walkPages } from "./paging";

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
