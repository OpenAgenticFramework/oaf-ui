// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { MAX_PAGES, walkPages } from "./paging";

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
