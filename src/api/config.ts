// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

export interface AppConfig {
  apiBaseUrl: string;
}

/**
 * `/config.json`'s `apiBaseUrl` names a cleartext origin the UI will not send a session to
 * (oaf-ui#188). The message names the reason; `main.tsx` shows the operator what to change.
 */
export class InsecureApiOrigin extends Error {
  constructor(
    readonly origin: string,
    reason = "is http:// on a public address: use https://",
  ) {
    super(`/config.json apiBaseUrl ${origin} ${reason}`);
    this.name = "InsecureApiOrigin";
  }
}

/**
 * The rule for the API's address (oaf-ui#188; the decision is written down in `docs/SPEC.md`,
 * *Security headers and the API address*):
 *
 * - `https:` is always accepted;
 * - `http:` is accepted for a **loopback** host (`localhost`, `*.localhost`, `127.0.0.0/8`, `::1`),
 *   which never leaves the machine;
 * - `http:` is accepted, **with a console warning**, for a **private-network literal address**
 *   (`10/8`, `172.16/12`, `192.168/16`, IPv6 `fc00::/7`): a LAN development or test install reached
 *   by its address, such as a test install reached at `http://192.168.1.10`. Only a literal address
 *   qualifies, never a name: what a name resolves to is not something the browser can check here;
 * - any other `http:` origin is **refused** with `InsecureApiOrigin`: the session token would cross
 *   a network nobody controls in clear;
 * - anything else that is not a URL (a relative path resolves against the page, so the page's own
 *   scheme and host are judged), or another scheme, is refused as not an API address.
 */
export function checkApiBaseUrl(raw: string, pageUrl: string): string {
  let url: URL;
  try {
    url = new URL(raw, pageUrl);
  } catch {
    throw new Error("/config.json apiBaseUrl is not a URL");
  }
  // A user name or password in the address: refused outright, as an address the session must not
  // be sent to. The CSP's origin is written without userinfo (scripts/runtime-config.sh writes none
  // at all for such a value), so accepting it would only fail later as an opaque CSP block.
  if (url.username !== "" || url.password !== "") {
    throw new InsecureApiOrigin(url.origin, "carries a user name or password: remove it");
  }
  if (url.protocol === "https:") return raw;
  if (url.protocol !== "http:") throw new Error(`/config.json apiBaseUrl has scheme ${url.protocol}: use https://`);
  const host = url.hostname.toLowerCase();
  if (isLoopback(host)) return raw;
  if (isPrivateLiteral(host)) {
    console.warn(`/config.json apiBaseUrl ${url.origin} is http:// on a private network address: development or test only`);
    return raw;
  }
  throw new InsecureApiOrigin(url.origin);
}

function isLoopback(host: string): boolean {
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host === "[::1]") return true;
  const v4 = ipv4(host);
  return v4 !== null && v4[0] === 127;
}

function isPrivateLiteral(host: string): boolean {
  const v4 = ipv4(host);
  if (v4 !== null) {
    const [a, b] = v4;
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  // `URL` gives an IPv6 host in brackets, already normalised; fc00::/7 is fc.. and fd.. .
  return /^\[f[cd][0-9a-f]{2}:/.test(host);
}

/** The four octets of a dotted-quad host as `URL` normalises it, or `null` for anything else. */
function ipv4(host: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const octets = m.slice(1).map(Number);
  return octets.every((o) => o <= 255) ? octets : null;
}

let cached: Promise<AppConfig> | null = null;

async function fetchConfig(): Promise<AppConfig> {
  const res = await fetch("/config.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`/config.json returned ${res.status}`);
  const body = (await res.json()) as Partial<AppConfig>;
  if (typeof body.apiBaseUrl !== "string" || body.apiBaseUrl === "") {
    throw new Error("/config.json has no apiBaseUrl");
  }
  const apiBaseUrl = checkApiBaseUrl(body.apiBaseUrl, window.location.href);
  return { apiBaseUrl: apiBaseUrl.replace(/\/+$/, "") };
}

/** Fetches /config.json once and caches it. A failed load is not cached, so the next call retries. */
export function loadConfig(): Promise<AppConfig> {
  if (!cached) {
    cached = fetchConfig().catch((err) => {
      cached = null;
      throw err;
    });
  }
  return cached;
}

export function resetConfigCache(): void {
  cached = null;
}
