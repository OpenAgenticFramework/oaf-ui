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

/** The route kinds an entry can name, in oaf-kernel's `RouteKind` order. An entry read back may carry any of them. */
export const ROUTE_KINDS = ["provider", "connection", "credential_free", "key_test", "watcher", "mcp", "oauth", "webhook_delivery", "chat_delivery", "mail"] as const;
export type RouteKind = (typeof ROUTE_KINDS)[number];
/**
 * The kinds a new entry may name. `mail` is in the kernel's type but the runner refuses an entry that names it until its
 * mail migration lands (oaf-runner `allowlist.py`), and the refusal (`egress.allowlist_entry_invalid`, "not a valid host,
 * address range or port") would name the wrong cause, so it is not offered. Add it back the day the runner accepts it.
 */
export const OFFERED_ROUTE_KINDS: readonly RouteKind[] = ROUTE_KINDS.filter((k) => k !== "mail");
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
 * unspecified, link-local (169.254.0.0/16, fe80::/10), site-local (fec0::/10), multicast, reserved (240.0.0.0/4),
 * the benchmark and IETF ranges (198.18.0.0/15, 192.0.0.0/24), IPv4-compatible IPv6 (::/96) and the cloud-metadata
 * addresses (169.254.169.254, 100.100.100.200, 168.63.129.16, fd00:ec2::254, fd20:ce::254). The runner refuses these
 * before it reads the list, for every address a name resolves to (M10, "What an entry can lift"; oaf-runner
 * `address_check.py`), so the screens say so instead of offering an entry that changes nothing.
 *
 * Only literal forms are known here: a name that resolves to one is the runner's to refuse. IPv6 forms that embed an
 * IPv4 address (mapped, NAT64, 6to4, Teredo) are refused by the runner at write time too; they fall to its refusal.
 */
export function neverAllowed(target: string): boolean {
  const host = normalTarget(target).split("/")[0];
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  const v4 = ipv4(host);
  if (v4) {
    const [a, b, c] = v4;
    return (
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      a >= 224 ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 192 && b === 0 && c === 0) ||
      host === "100.100.100.200" ||
      host === "168.63.129.16"
    );
  }
  if (host.includes(":")) {
    const words = ipv6Words(host);
    if (!words) return false;
    const [w0, w1] = words;
    const unspecifiedOrLoopback = words.slice(0, 7).every((w) => w === 0) && words[7] <= 1;
    const v4Compatible = words.slice(0, 6).every((w) => w === 0);
    return unspecifiedOrLoopback || v4Compatible || (w0 & 0xffc0) === 0xfe80 || (w0 & 0xffc0) === 0xfec0 || w0 >> 8 === 0xff || host === "fd00:ec2::254" || (w0 === 0xfd20 && w1 === 0xce && words.slice(2).join() === "0,0,0,0,0,596");
  }
  return false;
}

/** The eight 16-bit words of an IPv6 literal, or `null` when it is not one. */
function ipv6Words(host: string): number[] | null {
  if (!/^[0-9a-f:]+$/.test(host) || host.split("::").length > 2) return null;
  const [head, tail] = host.includes("::") ? host.split("::") : [host, null];
  const part = (x: string) => (x === "" ? [] : x.split(":"));
  const left = part(head);
  const right = tail === null ? [] : part(tail);
  const missing = 8 - left.length - right.length;
  if (missing < 0 || (tail === null && missing !== 0)) return null;
  const all = [...left, ...Array(tail === null ? 0 : missing).fill("0"), ...right];
  if (all.some((w) => w.length === 0 || w.length > 4)) return null;
  return all.map((w) => parseInt(w, 16));
}

/**
 * Whether `target` is an IP address or range that is not private, so no entry may name it: the kernel takes an IP
 * target only wholly inside RFC 1918 (10/8, 172.16/12, 192.168/16), carrier-grade NAT (100.64/10) or fc00::/7, and a
 * public address needs no entry anyway (M10, "What an entry can be"). A host name is never public here: what it
 * resolves to is the runner's to check. An address `neverAllowed` covers is not counted again.
 */
export function publicAddress(target: string): boolean {
  const [host, bits] = normalTarget(target).split("/");
  if (neverAllowed(host)) return false;
  const prefix = bits === undefined ? null : Number(bits);
  const v4 = ipv4(host);
  if (v4) {
    const [a, b] = v4;
    const n = prefix ?? 32;
    const inside = (a === 10 && n >= 8) || (a === 172 && b >= 16 && b <= 31 && n >= 12) || (a === 192 && b === 168 && n >= 16) || (a === 100 && b >= 64 && b <= 127 && n >= 10);
    return !inside;
  }
  const words = host.includes(":") ? ipv6Words(host) : null;
  if (words) return !((words[0] & 0xfe00) === 0xfc00 && (prefix ?? 128) >= 7);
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
