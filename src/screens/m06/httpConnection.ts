// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent's HTTP connection** (OpenAgenticFramework#754): which connections the control offers
 * and what choosing one writes to the draft's `connections`.
 *
 * `http.get` and `http.request` on a path go through the agent's one connection of an HTTP kind
 * (oaf-box `builtin/http.py`; two of them is `broker.destination_not_bound` at the call). M5 then
 * checks at test and publish that the person may use it and, for a restricted one, that it is
 * assigned to this agent (`connection.not_assigned`, M05 #671 item 6). So the control offers what
 * those checks will let through: every unrestricted HTTP connection the person can see, and a
 * restricted one only once `listTargetConnections` says it is assigned to this agent.
 *
 * Imports only types, so the profile's first load carries nothing more (`engineGit.ts` explains why
 * that matters).
 */
import type { Connection } from "../m05/data";

/** The kinds `http.get` and `http.request` call a path through. */
export const HTTP_KINDS: ReadonlySet<string> = new Set(["http_api_key", "http_bearer", "http_basic"]);

/** One row of `listTargetConnections`. */
export interface TargetRow {
  connection: Connection;
  assigned: boolean;
  restricted: boolean;
}

/**
 * The connections the control offers, in the order listed: of an HTTP kind, and unrestricted or
 * assigned to this agent. `targets` undefined (not read yet, or refused) offers nothing restricted.
 */
export function httpChoices(connections: readonly Connection[], targets: readonly TargetRow[] | undefined): Connection[] {
  const assigned = new Set((targets ?? []).filter((row) => row.assigned).map((row) => row.connection.id));
  return connections.filter((c) => HTTP_KINDS.has(c.kind) && (!c.assignment_required || assigned.has(c.id)));
}

/** The draft's HTTP connection: its first connection of an HTTP kind, or `null`. */
export function boundHttpConnection(bound: readonly string[], connections: readonly Connection[]): string | null {
  const http = new Set(connections.filter((c) => HTTP_KINDS.has(c.kind)).map((c) => c.id));
  return bound.find((id) => http.has(id)) ?? null;
}

/**
 * The draft's `connections` with `chosen` as its HTTP connection (`null`: none). Every connection of
 * an HTTP kind is replaced; every other one, and every id this person cannot read (its kind is not
 * known), is kept where it was; the control does not offer a choice while there is one (`hiddenBound`).
 */
export function withHttpConnection(bound: readonly string[], chosen: string | null, connections: readonly Connection[]): string[] {
  const http = new Set(connections.filter((c) => HTTP_KINDS.has(c.kind)).map((c) => c.id));
  const kept = bound.filter((id) => !http.has(id));
  return chosen === null ? kept : [...kept, chosen];
}

/**
 * The draft's connections this person cannot read. Their kind is unknown, so one may be an HTTP
 * connection someone else bound: the control then chooses nothing, since a second HTTP connection
 * beside it would make the HTTP tools refuse at the call (`broker.destination_not_bound`).
 */
export function hiddenBound(bound: readonly string[], connections: readonly Connection[]): string[] {
  const seen = new Set(connections.map((c) => c.id));
  return bound.filter((id) => !seen.has(id));
}
