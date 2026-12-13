// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What a connection may be used for (`limits`, M05 and M10 section 3; OpenAgenticFramework#671): the
 * exact requests an HTTP connection's route admits. With none it has **no route**, so a workflow step
 * and an agent's tool cannot use it, whatever its key test says.
 *
 * The rules of an entry are the service's (`NewConnectionLimit`'s schema and `_check_limit_path`),
 * repeated here because it answers every broken one with the same `request.validation`. The service
 * decides; this only says which rule, before the call.
 */
import type { components } from "../../api/schema";
import type { Connection } from "./data";

export type ConnectionLimit = components["schemas"]["ConnectionLimit"];

/** The kinds whose route is the connection's own `limits`. */
const ROUTED_BY_LIMITS: ReadonlySet<string> = new Set(["http_api_key", "http_bearer"]);

export const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] as const;
export const MAX_LIMITS = 50;
const MAX_QUERY_KEYS = 20;
const MAX_PATH = 500;
const PATH = /^(\/|(\/[A-Za-z0-9._~!$&'()*+,;=:@-]+)+)$/;
const QUERY_KEY = /^[A-Za-z0-9_.-]+$/;

export function takesLimits(kind: string): boolean {
  return ROUTED_BY_LIMITS.has(kind);
}

/** `http_basic` has no route and takes no limits: no step and no agent's tool can use it. */
export function hasNoRoute(kind: string): boolean {
  return kind === "http_basic";
}

/** Where a person gets their key, for a service with one place to get it. */
const KEY_PAGES: Readonly<Record<string, string>> = {
  serpapi: "https://serpapi.com/manage-api-key",
  yt2txt: "https://yt2txt.com",
};

export function keyPage(kind: string): string | undefined {
  return Object.hasOwn(KEY_PAGES, kind) ? KEY_PAGES[kind] : undefined;
}

/** A mailbox or mail relay: there is no request that tests it, so its first message is its test. */
export function cannotBeTested(kind: string): boolean {
  return kind === "imap_smtp";
}

/** A route that admits no request. `false` when the answer does not say what the limits are. */
export function admitsNothing(connection: Pick<Connection, "kind" | "limits">): boolean {
  return takesLimits(connection.kind) && connection.limits !== undefined && connection.limits.length === 0;
}

/** Said on the list. An imported API reaches the service by its own operations, so it is in use without any. */
export function waitsForRequests(connection: Connection): boolean {
  return admitsNothing(connection) && !connection.allows_imported_operations;
}

export function pathProblem(path: string): "path_start" | "path_form" | null {
  if (!path.startsWith("/")) return "path_start";
  if (path.length > MAX_PATH || !PATH.test(path) || path.split("/").some((s) => s === "." || s === "..")) return "path_form";
  return null;
}

/** The names typed in one line, split on commas and spaces, once each and in the service's order. */
export function queryKeysOf(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).filter(Boolean))].sort();
}

export function queryKeysProblem(keys: readonly string[]): "query_form" | "query_many" | null {
  if (keys.length > MAX_QUERY_KEYS) return "query_many";
  return keys.every((k) => QUERY_KEY.test(k)) ? null : "query_form";
}

export const limitKey = (limit: ConnectionLimit) => `${limit.method} ${limit.path}`;

export function sameLimits(a: readonly ConnectionLimit[], b: readonly ConnectionLimit[]): boolean {
  const plain = (list: readonly ConnectionLimit[]) => JSON.stringify(list.map((l) => [l.method, l.path, [...l.query_keys].sort()]));
  return plain(a) === plain(b);
}
