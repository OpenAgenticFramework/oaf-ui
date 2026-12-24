// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { nodeOutputItems } from "./runItems";

/** Rows as the service sends them (`listRunSteps`: `outputs` by port, as in the live data of the test pass). */
const row = (node: string, outputs: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ id: `stp_${node}`, node_id: node, attempt: 1, item_index: null, status: "succeeded", outputs, ...extra });

test("the items of a step are read from the service's `outputs`, by port (test pass, WF-4)", () => {
  const steps = [row("start", { main: { count: 1, items: [{}] } }), row("pages", { main: { count: 2, items: [{ url: "https://example.com/" }, { url: "https://example.org/" }] } })];
  expect(nodeOutputItems(steps, "pages")).toEqual([{ url: "https://example.com/" }, { url: "https://example.org/" }]);
  expect(nodeOutputItems(steps, "nobody")).toBeNull();
});

test("a named port is taken when the step has it, else main, else every port; a reference is not read", () => {
  const steps = [row("check", { yes: { count: 1, items: [{ a: 1 }] }, no: { count: 1, items: [{ b: 2 }] } }), row("big", { main: { count: 9000, items: { file_id: "fil_1", count: 9000, size_bytes: 10 } } })];
  expect(nodeOutputItems(steps, "check", "no")).toEqual([{ b: 2 }]);
  expect(nodeOutputItems(steps, "check")).toEqual([{ a: 1 }, { b: 2 }]);
  expect(nodeOutputItems(steps, "big")).toEqual([]);
});

test("the last attempt of an item counts, and a failed step has no items; the fake's old `output` is not read (runs step 2e)", () => {
  const steps = [
    row("pages", { main: { count: 1, items: [{ old: true }] } }, { id: "stp_a1", attempt: 1 }),
    row("pages", { main: { count: 1, items: [{ fresh: true }] } }, { id: "stp_a2", attempt: 2 }),
    { node_id: "legacy", status: "succeeded", attempt: 1, output: [{ x: 1 }] },
    { node_id: "broken", status: "failed", attempt: 1, outputs: {} },
  ];
  expect(nodeOutputItems(steps, "pages")).toEqual([{ fresh: true }]);
  expect(nodeOutputItems(steps, "legacy")).toEqual([]);
  expect(nodeOutputItems(steps, "broken")).toBeNull();
});
