// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What Home's "Since your last visit" counts, and how** (the user's answers of 2026-12-26 to the eight
 * data questions of the Home mockup, all answered in oaf-ui, with no oaf-api change). Pure functions, so
 * each rule is tested on its own (`sinceData.test.ts`); `SinceLastVisit.tsx` reads and draws.
 *
 * 1. **Counted in the browser, up to a cap.** The runs and the open Needs you items are read a page at a
 *    time up to `COUNT_CAP` (200) each; past it a count reads "200+" (`countText`).
 * 2. **Since = start time.** `listRuns` filters on `started_after` only, so a run counts when it started
 *    after the last visit.
 * 3. **Failed = failed + timed out.** Cancelled is not a failure (`FAILED`).
 * 4. **Names from cached reads**: the lists of what the person may read (`useReadable`), and one cached read
 *    of the run behind a Needs you item (`SinceLastVisit.tsx`).
 * 5. **Test runs and assistant runs are not shown; a child run is not counted on its own**: a run a
 *    workflow step started counts as part of its parent workflow's run (`countedRuns`).
 * 6. **Needs you: every open item**, not only those since the last visit (an item carries no creation time).
 * 7. **Drafts: the person's assistant builds and the agent drafts they made by hand** (`created_by=me`);
 *    hand-made workflow drafts are not asked for (`listWorkflows` has no `created_by` filter).
 * 8. A role that may build agents but not workflows is told so (`HomeStart.tsx`).
 */
import type { RunSummary } from "../../api/runs";

/** How many runs, and how many open Needs you items, are read at most (answer 1). */
export const COUNT_CAP = 200;
/** How many rows the panel shows before "See all" (the mockup v2: about 3 to 5, then See all). */
export const ROW_CAP = 5;
/** What a browser that never stored a visit covers: the last 24 hours (the approved brief). */
export const FIRST_VISIT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** A run that ended badly for Home (answer 3): cancelled is somebody's choice, not a failure. */
const FAILED = new Set<RunSummary["status"]>(["failed", "timed_out"]);

// ---- the last visit, kept in this browser -------------------------------------------------------------

/** What this visit covers: from `since`; `stored` is false on a browser that never kept a visit. */
export interface Since {
  since: string;
  stored: boolean;
}

/** One key per person, so two people who share a browser do not move each other's last visit. */
export const lastVisitKey = (userId: string) => `oaf.home.last-visit.${userId}`;
/** The window this tab's visit uses, so going to another page and back to Home keeps the same list. */
export const visitKey = (userId: string) => `oaf.home.visit.${userId}`;

type Store = Pick<Storage, "getItem" | "setItem">;

function read(store: Store | undefined, key: string): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null; // storage refused (private mode, a policy): this visit covers the default window
  }
}

function write(store: Store | undefined, key: string, value: string): void {
  try {
    store?.setItem(key, value);
  } catch {
    // nothing to keep: the next visit covers the default window again
  }
}

/**
 * The start of what Home shows on this visit, and the visit recorded for the next one.
 *
 * - The first Home of a tab reads the last visit this browser kept for the person (`localStorage`), or,
 *   on a new browser, takes the last 24 hours; then it keeps `now` as the last visit for next time.
 * - The tab remembers the window it took (`sessionStorage`): coming back to Home from another page in the
 *   same tab shows the same list rather than an empty one that starts a minute ago.
 *
 * A stored time that does not parse, or lies in the future (a clock moved back), counts as none.
 */
export function startVisit(userId: string, now: number, local: Store | undefined, session: Store | undefined): Since {
  const held = read(session, visitKey(userId));
  if (held) {
    try {
      const parsed = JSON.parse(held) as Partial<Since>;
      if (typeof parsed.since === "string" && !Number.isNaN(Date.parse(parsed.since))) return { since: parsed.since, stored: parsed.stored === true };
    } catch {
      // not ours: start the visit again
    }
  }
  const last = read(local, lastVisitKey(userId));
  const lastAt = last === null ? Number.NaN : Date.parse(last);
  const visit: Since = Number.isNaN(lastAt) || lastAt > now ? { since: new Date(now - FIRST_VISIT_WINDOW_MS).toISOString(), stored: false } : { since: new Date(lastAt).toISOString(), stored: true };
  write(session, visitKey(userId), JSON.stringify(visit));
  write(local, lastVisitKey(userId), new Date(now).toISOString());
  return visit;
}

/** "200+" past the cap, else the number (answer 1). */
export function countText(count: number, capped: boolean): string {
  return capped ? `${COUNT_CAP}+` : String(count);
}

/**
 * "N+" for runs read up to the cap: N is what Home counted among the rows it read (`countedRuns`, so not the
 * test and child runs the cap also spent), and the "+" says the newest rows were all that was read.
 */
export function atLeastText(count: number): string {
  return `${count}+`;
}

// ---- runs --------------------------------------------------------------------------------------------

/**
 * The runs Home counts (answer 5): not a test run, not an assistant run, and not a child run. A run a
 * workflow step started (`parent_run_id`) is part of its parent's run: the parent workflow's run is counted
 * once, under the workflow, and its outcome already says how its steps went.
 */
export function countedRuns(runs: readonly RunSummary[]): RunSummary[] {
  return runs.filter((run) => !run.test && run.definition.kind !== "assistant" && !run.parent_run_id);
}

/** One agent's or workflow's runs since the last visit. */
export interface RunGroup {
  kind: "agent" | "workflow";
  id: string;
  total: number;
  failed: number;
  done: number;
  /** The newest failed run (its start time and id), for "See run" and "Failed at". */
  lastFailed: { id: string; at: string | null } | null;
  /** When the newest run started. */
  lastAt: string | null;
}

const newer = (a: string | null, b: string | null) => (a ?? "") > (b ?? "");

/**
 * The counted runs grouped per agent or workflow: those with a failure first, then the rest, each part
 * newest first. A run of any other kind is left out (`countedRuns` already drops the assistant's), and so
 * is a group with no run done or failed yet.
 */
export function groupRuns(runs: readonly RunSummary[]): RunGroup[] {
  const groups = new Map<string, RunGroup>();
  for (const run of countedRuns(runs)) {
    const kind = run.definition.kind;
    if (kind !== "agent" && kind !== "workflow") continue;
    const key = `${kind}:${run.definition.id}`;
    const group = groups.get(key) ?? { kind, id: run.definition.id, total: 0, failed: 0, done: 0, lastFailed: null, lastAt: null };
    group.total += 1;
    if (run.status === "succeeded") group.done += 1;
    if (FAILED.has(run.status)) {
      group.failed += 1;
      if (group.lastFailed === null || newer(run.started_at, group.lastFailed.at)) group.lastFailed = { id: run.id, at: run.started_at };
    }
    if (newer(run.started_at, group.lastAt)) group.lastAt = run.started_at;
    groups.set(key, group);
  }
  const byNewest = (a: RunGroup, b: RunGroup) => (b.lastAt ?? "").localeCompare(a.lastAt ?? "");
  // A group whose runs are all still going or were cancelled has nothing to report yet ("ran once, 0 done").
  const all = [...groups.values()].filter((g) => g.failed > 0 || g.done > 0);
  return [...all.filter((g) => g.failed > 0).sort(byNewest), ...all.filter((g) => g.failed === 0).sort(byNewest)];
}

// ---- rows and the cap --------------------------------------------------------------------------------

export type RowGroup = "needs" | "runs" | "drafts";

/** The rows in the panel's order (Needs you, Runs, Drafts), cut at `ROW_CAP`. */
export function capRows<T extends { group: RowGroup }>(rows: readonly T[], cap: number = ROW_CAP): { shown: T[]; total: number } {
  const order: Record<RowGroup, number> = { needs: 0, runs: 1, drafts: 2 };
  const sorted = [...rows].sort((a, b) => order[a.group] - order[b.group]);
  return { shown: sorted.slice(0, cap), total: rows.length };
}
