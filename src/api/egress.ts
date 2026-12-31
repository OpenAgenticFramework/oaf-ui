// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The egress allowlist** (oaf-ui#377): the private-network addresses the server may connect to, what for and from which
 * workspaces. Read by the operator console's Egress section and written by it and by setup step 4.
 *
 * oaf-api forwards `GET` and `PUT /v1/operator/egress-allowlist` to the runner service without typing the body in its
 * OpenAPI document (`unknown` both ways), so the shape is the kernel's `EgressAllowlistEntry` (M10 contract, section
 * "What an entry can be"): `target` a host name, IP address or private range; one `port`; `tenants` a list of workspace
 * ids or `"all"`; at least one route kind; a `reason` of 1 to 200 characters. Both calls are the operator's only, with
 * a recent second factor, which the client's code prompt asks for as it does for every operator call.
 *
 * **`PUT` replaces the whole list**: there is no call per entry. So every change reads the list first and writes it back
 * changed (`changeAllowlist`), and what another operator saved a moment before is kept rather than overwritten by a
 * list this page read minutes ago.
 */
import type { ApiClient } from "./client";

/** The route kinds an entry can name, in the contract's order (oaf-kernel `RouteKind`). */
export const ROUTE_KINDS = ["provider", "key_test", "connection", "mcp", "watcher", "oauth", "webhook_delivery", "chat_delivery", "mail", "credential_free"] as const;
export type RouteKind = (typeof ROUTE_KINDS)[number];
/** The kinds the add form shows at once; the rest wait behind a disclosure. */
export const COMMON_ROUTE_KINDS: readonly RouteKind[] = ["provider", "key_test", "connection", "mcp"];
/** What a provider needs: its live key test and the runs that use it. Setup step 4 adds exactly these. */
export const PROVIDER_ROUTE_KINDS: readonly RouteKind[] = ["provider", "key_test"];

export type EgressEntry = {
  target: string;
  port: number;
  tenants: string[] | "all";
  route_kinds: RouteKind[];
  reason: string;
};

export const EGRESS_KEY = ["operator", "egress-allowlist"] as const;
export const REASON_MAX = 200;

/** Keeps the entries that have the contract's shape; anything else in the answer is not shown as if it were one. */
function entriesOf(body: unknown): EgressEntry[] {
  const list = (body as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (e): e is EgressEntry =>
      typeof e === "object" &&
      e !== null &&
      typeof e.target === "string" &&
      typeof e.port === "number" &&
      (e.tenants === "all" || Array.isArray(e.tenants)) &&
      Array.isArray(e.route_kinds) &&
      typeof e.reason === "string",
  );
}

export async function readAllowlist(client: ApiClient): Promise<EgressEntry[]> {
  const { data, error } = await client.GET("/v1/operator/egress-allowlist");
  if (data === undefined) throw error;
  return entriesOf(data);
}

/**
 * Reads the list, applies `change` and writes the result: the one way this UI writes it. The body is cast because the
 * published document types it as nothing (see the module comment); the shape is `EgressEntry`'s.
 */
export async function changeAllowlist(client: ApiClient, change: (entries: EgressEntry[]) => EgressEntry[]): Promise<EgressEntry[]> {
  const next = change(await readAllowlist(client));
  const { response, error } = await client.PUT("/v1/operator/egress-allowlist", { body: { entries: next } as never });
  if (!response.ok) throw error;
  return next;
}

/** The form an entry's target is compared in: lower case, no trailing dot, no IPv6 brackets. */
export function normalTarget(target: string): string {
  return target.trim().toLowerCase().replace(/^\[(.*)\]$/, "$1").replace(/\.$/, "");
}

export function sameAddress(entry: EgressEntry, target: string, port: number): boolean {
  return normalTarget(entry.target) === normalTarget(target) && entry.port === port;
}

/** Whether `entry` already lets `tenant` reach its address for every kind in `kinds`. */
export function admits(entry: EgressEntry, tenant: string, kinds: readonly RouteKind[]): boolean {
  return (entry.tenants === "all" || entry.tenants.includes(tenant)) && kinds.every((k) => entry.route_kinds.includes(k));
}

function ipv4(host: string): number[] | null {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
  const parts = host.split(".").map(Number);
  return parts.every((n) => n <= 255) ? parts : null;
}

/**
 * Whether no entry can ever let the server reach `target`: loopback (`localhost` and its names, 127.0.0.0/8, `::1`),
 * unspecified, link-local (169.254.0.0/16, fe80::/10), multicast and the cloud-metadata addresses the contract names.
 * The runner refuses these before it reads the list, for every address a name resolves to (M10, "What an entry can
 * lift"), so the screens say so instead of offering an entry that changes nothing. Only the literal forms are known
 * here; a name that resolves to one is the runner's to refuse.
 */
export function neverAllowed(target: string): boolean {
  const host = normalTarget(target).split("/")[0];
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  const v4 = ipv4(host);
  if (v4) {
    const [a, b] = v4;
    return a === 127 || a === 0 || (a === 169 && b === 254) || (a >= 224 && a <= 239) || host === "100.100.100.200";
  }
  if (host.includes(":")) return host === "::1" || host === "::" || /^fe[89ab]/.test(host) || host.startsWith("ff") || host === "fd00:ec2::254";
  return false;
}

/** The host and port a provider's base address reaches, or `null` when it is not an http(s) address. */
export function addressOf(baseUrl: string): { host: string; port: number } | null {
  let url: URL;
  try {
    url = new URL(baseUrl.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const host = normalTarget(url.hostname);
  if (!host) return null;
  return { host, port: url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80 };
}
