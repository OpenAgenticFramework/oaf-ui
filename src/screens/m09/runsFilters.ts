// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The Runs list's filters, kept in the address** (oaf-ui#171): `/runs?status=failed` opens the list on the
 * failed runs, so a reload, Back from a run, or a link sent to someone keeps the filter. Each choice the person
 * makes is written in place (no new history entry, as `since` is taken out in `runsSince.ts`), and every other
 * part of the address is kept.
 *
 * - `status`: one of `STATUS_CHOICES`.
 * - `kind`: `agent` or `workflow`.
 * - `started_by=me`: the person's own runs.
 * - `agent=<id>` or `workflow=<id>`: What ran. Only the id is kept; the name comes from what the person may read.
 * - `started`: a window back from now (`hour`, `day`, `week`, `month`). It is read again from the moment the
 *   address is opened, so "In the last hour" in a link means the hour before it is opened. Home's `since`
 *   (`runsSince.ts`) is a fixed moment and wins over it.
 *
 * A value the list does not know is ignored, as an unreadable `since` is: the list then shows what a plain
 * `/runs` shows for that filter. Only the Runs screen keeps them; an agent's Runs tab has an address of its own.
 */
import type { RunStatus } from "../../api/runs";

/**
 * The status filter's choices, in the mockup's order: what needs someone first, then what is going,
 * then how runs ended. `starting` is left out: it lasts a moment and reads as Queued (the badge's
 * own rule, `runStatus.tsx`).
 */
export const STATUS_CHOICES: readonly RunStatus[] = ["waiting", "running", "queued", "succeeded", "failed", "timed_out", "cancelled"];

/** The time filter's choices, and how far back each reaches. `any` sends no bound. */
export const TIME_WINDOWS = { any: 0, hour: 3600_000, day: 86_400_000, week: 7 * 86_400_000, month: 30 * 86_400_000 } as const;
export type TimeWindow = keyof typeof TIME_WINDOWS;

/** The Kind filter's choices (oaf-ui#224): `definition_kind` on `listRuns`; `any` sends none. */
export type KindFilter = "any" | "agent" | "workflow";
export const KIND_CHOICES: readonly KindFilter[] = ["any", "agent", "workflow"];
/** The Started by filter's choices: `me` sends the person's own id as `started_by`. */
export type WhoFilter = "anyone" | "me";
export const WHO_CHOICES: readonly WhoFilter[] = ["anyone", "me"];

/** The status filter's "any status" choice. */
export const ALL = "all";

/** The path whose address holds the filters: the Runs screen's own. */
export const RUNS_PATH = "/runs";

const STATUS_PARAM = "status";
const KIND_PARAM = "kind";
const WHO_PARAM = "started_by";
const AGENT_PARAM = "agent";
const WORKFLOW_PARAM = "workflow";
const STARTED_PARAM = "started";

export type AddressFilters = {
  status: RunStatus | typeof ALL;
  kind: KindFilter;
  who: WhoFilter;
  what: { kind: "agent" | "workflow"; id: string } | null;
  started: TimeWindow;
};

export const NO_FILTERS: AddressFilters = { status: ALL, kind: "any", who: "anyone", what: null, started: "any" };

function oneOf<T extends string>(raw: string | null, choices: readonly T[], fallback: T): T {
  return raw !== null && (choices as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

/** The filters a query string names; anything absent or unknown is that filter's "any". */
export function filtersOf(search: string): AddressFilters {
  const params = new URLSearchParams(search);
  const agent = params.get(AGENT_PARAM);
  const workflow = params.get(WORKFLOW_PARAM);
  return {
    status: oneOf(params.get(STATUS_PARAM), STATUS_CHOICES, ALL),
    kind: oneOf(params.get(KIND_PARAM), KIND_CHOICES, "any"),
    who: oneOf(params.get(WHO_PARAM), WHO_CHOICES, "anyone"),
    // One of the two: an address naming both is ambiguous, and neither is taken.
    what: agent && !workflow ? { kind: "agent", id: agent } : workflow && !agent ? { kind: "workflow", id: workflow } : null,
    started: oneOf(params.get(STARTED_PARAM), Object.keys(TIME_WINDOWS) as TimeWindow[], "any"),
  };
}

/** `search` with the filters written in it: each "any" taken out, every other part of it kept. */
export function withFilters(search: string, filters: AddressFilters): string {
  const params = new URLSearchParams(search);
  const put = (name: string, value: string | undefined) => (value ? params.set(name, value) : params.delete(name));
  put(STATUS_PARAM, filters.status === ALL ? undefined : filters.status);
  put(KIND_PARAM, filters.kind === "any" ? undefined : filters.kind);
  put(WHO_PARAM, filters.who === "anyone" ? undefined : filters.who);
  put(AGENT_PARAM, filters.what?.kind === "agent" ? filters.what.id : undefined);
  put(WORKFLOW_PARAM, filters.what?.kind === "workflow" ? filters.what.id : undefined);
  put(STARTED_PARAM, filters.started === "any" ? undefined : filters.started);
  const query = params.toString();
  return query ? `?${query}` : "";
}

/** Writes the filters in the address, in place, while it is the Runs screen's; nothing when it already says so. */
export function writeFilters(filters: AddressFilters): void {
  if (window.location.pathname !== RUNS_PATH) return;
  const search = withFilters(window.location.search, filters);
  if (search === window.location.search) return;
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${search}${window.location.hash}`);
}
