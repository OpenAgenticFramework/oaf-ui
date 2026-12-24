// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A node's output items in a run's `listRunSteps` rows (M09 section 1): a step over one item has an
 * object as its output, a step over all items a list. Pure, so `FakeApi` pins samples by the same rule
 * the panels read them with.
 */
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * `nodeId`'s output items (of `port`, if given) in the run's steps: the last attempt of each succeeded step, in item order.
 * `null` when the node has no succeeded step (it did not run, or failed).
 */
export function nodeOutputItems(steps: readonly Record<string, unknown>[], nodeId: string, port?: string): Record<string, unknown>[] | null {
  const last = new Map<string, Record<string, unknown>>();
  for (const row of steps) {
    if (row.node_id !== nodeId) continue;
    // One entry per item (the node row's is `null`), its last attempt: a retry is a row of its own (M09 `Step`).
    const key = String(row.item_index ?? "");
    const before = last.get(key);
    if (!before || (num(row.attempt) ?? 0) >= (num(before.attempt) ?? 0)) last.set(key, row);
  }
  const done = [...last.values()].filter((r) => r.status === "succeeded").sort((a, b) => (num(a.item_index) ?? -1) - (num(b.item_index) ?? -1));
  if (done.length === 0) return null;
  const items: Record<string, unknown>[] = [];
  for (const row of done) {
    for (const out of outputsOf(row, port)) {
      if (Array.isArray(out)) items.push(...out.filter(isItem));
      else if (isItem(out)) items.push(out);
    }
  }
  return items;
}

const isItem = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x);

/**
 * What one step row output: the service's `outputs` (a map from port to `{count, items}`, the items inline or, over
 * the threshold, a reference that is not readable here), taking `port` when the step has it, else its `main`, else
 * every port. Test pass, WF-4: reading the fake's old `output` made every run of the real service look like it had
 * no items; the fake now sends `outputs` too (runs step 2e).
 */
function outputsOf(row: Record<string, unknown>, port?: string): unknown[] {
  const ports = row.outputs;
  if (ports === null || typeof ports !== "object" || Array.isArray(ports)) return [];
  const byPort = ports as Record<string, unknown>;
  const names = port !== undefined && port in byPort ? [port] : "main" in byPort ? ["main"] : Object.keys(byPort);
  return names.map((name) => (byPort[name] as { items?: unknown } | null)?.items).filter(Array.isArray);
}
