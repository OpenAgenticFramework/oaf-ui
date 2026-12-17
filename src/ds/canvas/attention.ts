// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { RunNodeState } from "../patterns/StatusBadge";

/** The states that call for a look, most urgent first: what failed, what waits for a person, what is working. */
const NEEDS_A_LOOK: readonly RunNodeState[] = ["failed", "waiting_for_person", "running"];

/**
 * The step of a run that needs attention, for the canvas to bring into view: the one that failed, else the
 * one waiting for a person, else the one running, else the last one finished. `order` is the steps' ids in
 * reading order (`readingOrder`), so "first" is the earliest in the flow and "last" the latest. `null`
 * when no step has started (or `states` names none of `order`).
 */
export function attentionStep(order: readonly string[], states: Readonly<Record<string, RunNodeState>> | undefined): string | null {
  if (!states) return null;
  for (const state of NEEDS_A_LOOK) {
    const found = order.find((id) => states[id] === state);
    if (found !== undefined) return found;
  }
  for (let i = order.length - 1; i >= 0; i--) if (states[order[i]] === "done") return order[i];
  return null;
}
