// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What a run view needs to know about a run, beyond the generated types: where an event sits in its
 * stream, and whether the run has stopped moving.
 *
 * The types come from oaf-api's published document at the pin in `openapi/SOURCE`. Nothing here
 * decides anything the service decides: `TERMINAL_STATUSES` is M09 section 3's *Run end*, and the
 * cursor format is ADR 0015 rule 7.
 */
import type { components } from "./schema";

type Schemas = components["schemas"];

export type Run = Schemas["Run"];
export type RunStatus = Run["status"];
export type RunEvent = Schemas["RunEvent"];
export type EventBatch = Schemas["RunEventBatch"];
export type RunSummary = Schemas["RunSummary"];
export type Thread = Schemas["Thread"];
export type ThreadMessage = Schemas["ThreadMessage"];
export type ThreadPage = Schemas["ThreadPage"];

/**
 * `startRun`'s body for a run with no parent, which is every run this UI starts.
 *
 * oaf-api's document gives `awaited` a default, so the generated type requires it. oaf-orchestrator
 * refuses `awaited` on a run with no `parent_run_id` (400 `request.validation`, field `awaited`),
 * and M09's `startRun` lists it as optional, so a top-level run leaves it out (oaf-api#454).
 */
export function topLevelRun(body: Omit<Schemas["StartRunBody"], "awaited" | "parent_run_id">): Schemas["StartRunBody"] {
  return body as Schemas["StartRunBody"];
}

/**
 * Which statuses a run never leaves: one entry per status M09 declares.
 *
 * A `Record` keyed by the status union rather than a list of the terminal ones, because the claim
 * worth making is about **completeness**: a status added to the document and not named here is a
 * typecheck failure. A list of four with `satisfies readonly RunStatus[]` reads as if it made that
 * claim and does not — `satisfies` checks that each member belongs to the union, never that the
 * union is covered — so a new terminal status would have left a finished run polling for ever.
 */
const OVER: Record<RunStatus, boolean> = {
  queued: false,
  starting: false,
  running: false,
  waiting: false,
  succeeded: true,
  failed: true,
  cancelled: true,
  timed_out: true,
};

/** Every status M09 declares, in the order a run passes through them. */
export const RUN_STATUSES: readonly RunStatus[] = Object.keys(OVER) as RunStatus[];

/** The statuses a run never leaves, derived so the list and the rule cannot disagree. */
export const TERMINAL_STATUSES: readonly RunStatus[] = (Object.keys(OVER) as RunStatus[]).filter((s) => OVER[s]);

export function isRunOver(run: { status: RunStatus } | undefined): boolean {
  return run !== undefined && OVER[run.status] === true;
}

/** How far a run that has not ended has got: getting ready, then working (waiting is working too). */
const REACHED: Partial<Record<RunStatus, number>> = { queued: 0, starting: 1, running: 2, waiting: 2 };

/**
 * **Within a run the status only moves forward on screen** (oaf-ui#145, N5). The service re-claims a run
 * that resumes, so a workflow whose agent step has just finished reads `starting` (and may read `queued`)
 * for a moment before `running` again: shown as is, the card stepped back from "Working" to "Starting".
 * A read behind what was shown keeps the run where it got to, and a run that was waiting reads as
 * working: it is carrying on. An ending, or anything ahead, is the read as it is.
 */
export function forwardRun<R extends { status: RunStatus }>(shown: { status: RunStatus } | undefined, next: R): R {
  const was = shown ? REACHED[shown.status] : undefined;
  const now = REACHED[next.status];
  if (was === undefined || now === undefined || now >= was) return next;
  return { ...next, status: shown!.status === "waiting" ? "running" : shown!.status };
}

/**
 * An event's position in its run's stream, written as the `after` parameter and the SSE id take it:
 * `<epoch>.<seq>` (ADR 0015 rule 7).
 */
export function eventCursor(event: Pick<RunEvent, "epoch" | "seq">): string {
  return `${event.epoch}.${event.seq}`;
}
