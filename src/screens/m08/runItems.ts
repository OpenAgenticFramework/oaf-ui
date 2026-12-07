// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A node's output items in a run's `listRunSteps` rows (M09 section 1): a step over one item has an
 * object as its output, a step over all items a list. Pure, so `FakeApi` pins samples by the same rule
 * the panels read them with.
 */
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * `nodeId`'s output items in the run's steps: the last attempt of each succeeded step, in item order.
 * `null` when the node has no succeeded step (it did not run, or failed).
 */
export function nodeOutputItems(steps: readonly Record<string, unknown>[], nodeId: string): Record<string, unknown>[] | null {
  const last = new Map<string, Record<string, unknown>>();
  for (const row of steps) {
    if (row.node_id !== nodeId) continue;
    const key = `${String(row.step_id)}\u0000${String(row.item_index ?? "")}`;
    const before = last.get(key);
    if (!before || (num(row.attempt) ?? 0) >= (num(before.attempt) ?? 0)) last.set(key, row);
  }
  const done = [...last.values()].filter((r) => r.status === "succeeded").sort((a, b) => (num(a.item_index) ?? -1) - (num(b.item_index) ?? -1));
  if (done.length === 0) return null;
  const items: Record<string, unknown>[] = [];
  for (const row of done) {
    const out = row.output;
    if (Array.isArray(out)) items.push(...out.filter((x): x is Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x)));
    else if (out !== null && typeof out === "object") items.push(out as Record<string, unknown>);
  }
  return items;
}
