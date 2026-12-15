// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A move to the current release, followed in Versions** (oaf-ui#126, decision 20; audit-views 1.14,
 * W12). The dialog only asks; once the person confirms, the move is held here, per target
 * (`agent:<id>`, `workflow:<id>`), and the Versions tab shows where it is (`MigrationProgress.tsx`).
 *
 * A target with tests is not moved on the first call: the service starts its tests on a candidate of
 * the new version and answers `*.tests_failed` with `tests_started`, then `tests_pending` while any
 * still runs. So the call is made again every `migrationTiming.pollMs` while the tests run, and only
 * while a Versions tab that shows this target is on screen (one subscriber or more): the person asked
 * for the move, so the call that finds them all passed makes the version. When some fail, nothing is
 * made and the person may go ahead with a reason, asked in Versions.
 *
 * The state lives for the page session: leaving the page pauses the calls, coming back resumes them.
 * After a reload the person confirms again, and the service finds the same candidate and its tests.
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { failingOf, missingOf, testsStartedOf, type MigrateOutcome, type MissingPiece } from "./migrationOutcome";

export type MigrationPhase = "checking" | "testing" | "failed" | "overriding" | "made" | "missing" | "error";

/** Where one move stands. `failing` names the tests with no passing outcome on the candidate yet. */
export interface MigrationState {
  version: number;
  phase: MigrationPhase;
  failing: string[];
  snapshotId: string | null;
  made: number | null;
  missing: MissingPiece[] | null;
  error: ApiErrorBody | null;
  /** How many answers have been read; each one is a reason to read the tests' outcomes again. */
  reads: number;
}

/** One test's line in Versions: its state on the candidate and, once it has one, its run. */
export interface MigrationTestLine {
  state: "working" | "passed" | "failed";
  runId: string | null;
}

/** The phases in which the move still needs the person or the service: one at a time per target. */
export const ACTIVE_PHASES: ReadonlySet<MigrationPhase> = new Set(["checking", "testing", "failed", "overriding"]);

/** How long between two calls while the tests run. A setting so a test can shorten it. */
export const migrationTiming = { pollMs: 5_000 };

interface Entry {
  state: MigrationState;
  call(reason: string | null): Promise<MigrateOutcome>;
  onMade?(): void;
  busy: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();

function emit(key: string) {
  for (const listener of listeners.get(key) ?? []) listener();
}

function set(key: string, entry: Entry, patch: Partial<MigrationState>) {
  entry.state = { ...entry.state, ...patch };
  emit(key);
}

function snapshotOf(error: ApiErrorBody): string | null {
  const id = (error.error.details as Record<string, unknown> | undefined)?.snapshot_id;
  return typeof id === "string" ? id : null;
}

function schedule(key: string, entry: Entry) {
  if (entry.timer !== null || entry.state.phase !== "testing" || (listeners.get(key)?.size ?? 0) === 0) return;
  entry.timer = setTimeout(() => {
    entry.timer = null;
    if (entries.get(key) === entry && entry.state.phase === "testing") void call(key, entry, null);
  }, migrationTiming.pollMs);
}

async function call(key: string, entry: Entry, reason: string | null) {
  if (entry.busy) return;
  entry.busy = true;
  let outcome: MigrateOutcome;
  try {
    outcome = await entry.call(reason);
  } catch (thrown) {
    outcome = { refused: asErrorBody(thrown) };
  }
  entry.busy = false;
  if (entries.get(key) !== entry) return;
  const reads = entry.state.reads + 1;
  if ("version" in outcome) {
    set(key, entry, { phase: "made", made: outcome.version, failing: [], reads });
    entry.onMade?.();
    return;
  }
  const refused = outcome.refused;
  const gaps = missingOf(refused);
  if (gaps !== null) return set(key, entry, { phase: "missing", missing: gaps, reads });
  if (testsStartedOf(refused)) {
    set(key, entry, { phase: "testing", failing: failingOf(refused) ?? [], snapshotId: snapshotOf(refused) ?? entry.state.snapshotId, error: null, reads });
    return schedule(key, entry);
  }
  const ids = reason === null ? failingOf(refused) : null;
  if (ids !== null) return set(key, entry, { phase: "failed", failing: ids, snapshotId: snapshotOf(refused) ?? entry.state.snapshotId, error: null, reads });
  // An override refused for anything else keeps the form, with the refusal under it.
  set(key, entry, reason !== null ? { phase: "failed", error: refused, reads } : { phase: "error", error: refused, reads });
}

/** Starts the move the person confirmed: `call` makes it (`reason` only to go over failing tests). */
export function startMigration(key: string, version: number, migrate: Entry["call"], onMade?: () => void) {
  dismissMigration(key);
  const entry: Entry = {
    state: { version, phase: "checking", failing: [], snapshotId: null, made: null, missing: null, error: null, reads: 0 },
    call: migrate,
    onMade,
    busy: false,
    timer: null,
  };
  entries.set(key, entry);
  emit(key);
  void call(key, entry, null);
}

/** Goes ahead over the failing tests, with the person's reason. */
export function overrideMigration(key: string, reason: string) {
  const entry = entries.get(key);
  if (!entry || entry.busy) return;
  set(key, entry, { phase: "overriding", error: null });
  void call(key, entry, reason);
}

/** Asks again after a refusal that was not about the tests. */
export function retryMigration(key: string) {
  const entry = entries.get(key);
  if (!entry || entry.busy) return;
  set(key, entry, { phase: "checking", error: null });
  void call(key, entry, null);
}

/** Stops following the move: nothing more is called. Tests already started finish on the service. */
export function dismissMigration(key: string) {
  const entry = entries.get(key);
  if (!entry) return;
  if (entry.timer !== null) clearTimeout(entry.timer);
  entries.delete(key);
  emit(key);
}

/** For tests: forget every move. */
export function resetMigrations() {
  for (const key of [...entries.keys()]) dismissMigration(key);
}

function subscribe(key: string, listener: () => void) {
  const set = listeners.get(key) ?? new Set();
  set.add(listener);
  listeners.set(key, set);
  return () => {
    set.delete(listener);
    const entry = entries.get(key);
    if (set.size === 0 && entry?.timer != null) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
  };
}

/**
 * The move held for `key`, or `null`. While a component reads it the tests are followed: mounting
 * again after a pause starts the calls again.
 */
export function useMigration(key: string): MigrationState | null {
  const sub = useCallback((listener: () => void) => subscribe(key, listener), [key]);
  const get = useCallback(() => entries.get(key)?.state ?? null, [key]);
  const state = useSyncExternalStore(sub, get, get);
  useEffect(() => {
    const entry = entries.get(key);
    if (entry && !entry.busy) schedule(key, entry);
  }, [key, state]);
  return state;
}
