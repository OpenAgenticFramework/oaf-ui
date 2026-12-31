// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * FakeApi's M01 API keys (M01 section 3; oaf-api `m01_identity/routes_api_keys.py`): `listApiKeys`,
 * `createApiKey`, `updateApiKey` and `revokeApiKey`, as a signed-in session calls them.
 *
 * Held to the service's rules, in the order it answers them:
 *
 * - **Admins and owners only** (`auth.forbidden` below admin): every operation here.
 * - `createApiKey`: no expiry is `auth.expiry_required`; a role above the caller's is
 *   `auth.role_too_high`; an expiry outside `(now, now + 1 year]` or a name outside 1 to 200 characters is
 *   `request.validation` (422). The answer is the only one that carries the key's **value**; no read returns it.
 * - `revokeApiKey`: one `auth.api_key_not_found` for an unknown or an already revoked key; 204 otherwise.
 * - `rotateCurrentApiKey` is a key's own operation (only an API key that is `self_rotating` may call it),
 *   so a session gets `auth.credential_kind_not_accepted`, as from the service.
 */
import type { components } from "./schema";

type Schemas = components["schemas"];
export type FakeApiKey = Schemas["ApiKeyView"];
type Role = FakeApiKey["role"];

export interface ApiKeyHost {
  role(): Role;
  /** Milliseconds now; a test moves it. */
  now(): number;
  json(body: unknown, status?: number): Response;
  error(status: number, code: string, details?: Record<string, unknown>): Response;
}

export interface ApiKeyRequest {
  method: string;
  body: unknown;
}

/** Highest first, as M01 orders them. */
export const API_KEY_ROLES: readonly Role[] = ["owner", "admin", "builder", "operator", "viewer"];
const NAME_MAX = 200;
/** The service's ceiling is `interval '1 year'`; 365 days is the shorter of its two lengths. */
const YEAR_MS = 365 * 24 * 60 * 60_000;

function atLeast(held: Role, wanted: Role): boolean {
  return API_KEY_ROLES.indexOf(held) <= API_KEY_ROLES.indexOf(wanted);
}

export class FakeApiKeys {
  /** The workspace's keys, revoked ones included, oldest first. */
  readonly keys: FakeApiKey[] = [];
  /** Every value handed out, by key id: kept for a test to prove no read returns one. */
  readonly issuedValues = new Map<string, string>();
  private seq = 0;

  constructor(private readonly host: ApiKeyHost) {}

  /** A key that exists before the test starts (no value is issued for it). */
  plant(key: Partial<FakeApiKey> & { name: string }): FakeApiKey {
    const now = this.host.now();
    const row: FakeApiKey = {
      api_key_id: `key_${++this.seq}`,
      role: "viewer",
      created_at: new Date(now - 30 * 24 * 60 * 60_000).toISOString(),
      expires_at: new Date(now + 90 * 24 * 60 * 60_000).toISOString(),
      last_used_at: null,
      revoked: false,
      ...key,
    };
    this.keys.push(row);
    return row;
  }

  route(req: ApiKeyRequest, path: string): Response | null {
    if (path === "/v1/api-keys/current/rotation" && req.method === "POST") return this.host.error(403, "auth.credential_kind_not_accepted");
    const one = /^\/v1\/api-keys\/([^/]+)(\/revocation)?$/.exec(path);
    if (path !== "/v1/api-keys" && !one) return null;
    if (!atLeast(this.host.role(), "admin")) return this.host.error(403, "auth.forbidden");
    if (path === "/v1/api-keys" && req.method === "GET") return this.host.json({ items: this.keys });
    if (path === "/v1/api-keys" && req.method === "POST") return this.create(req.body);
    if (one && one[2] && req.method === "POST") return this.revoke(one[1]);
    if (one && !one[2] && req.method === "PATCH") return this.changeRole(one[1], req.body);
    return null;
  }

  private create(raw: unknown): Response {
    const body = (raw ?? {}) as { name?: unknown; role?: unknown; expires_at?: unknown };
    if (body.expires_at === undefined || body.expires_at === null) return this.host.error(400, "auth.expiry_required");
    const role = body.role as Role;
    if (!API_KEY_ROLES.includes(role)) return this.host.error(422, "request.validation");
    if (!atLeast(this.host.role(), role)) return this.host.error(403, "auth.role_too_high");
    const name = typeof body.name === "string" ? body.name : "";
    const expires = typeof body.expires_at === "string" ? Date.parse(body.expires_at) : NaN;
    const now = this.host.now();
    if (name.length < 1 || name.length > NAME_MAX || Number.isNaN(expires) || expires <= now || expires > now + YEAR_MS) {
      return this.host.error(422, "request.validation");
    }
    const row: FakeApiKey = {
      api_key_id: `key_${++this.seq}`,
      name,
      role,
      created_at: new Date(now).toISOString(),
      expires_at: new Date(expires).toISOString(),
      last_used_at: null,
      revoked: false,
    };
    const value = `oaf_ak_ten1_${row.api_key_id}_${Math.random().toString(36).slice(2, 14)}`;
    this.keys.push(row);
    this.issuedValues.set(row.api_key_id, value);
    return this.host.json({ api_key_id: row.api_key_id, name, role, expires_at: row.expires_at, value }, 201);
  }

  private revoke(id: string): Response {
    const row = this.keys.find((k) => k.api_key_id === id);
    if (!row || row.revoked) return this.host.error(404, "auth.api_key_not_found");
    row.revoked = true;
    return new Response(null, { status: 204 });
  }

  private changeRole(id: string, raw: unknown): Response {
    const role = (raw as { role?: Role } | null)?.role;
    const row = this.keys.find((k) => k.api_key_id === id);
    if (!row || row.revoked) return this.host.error(404, "auth.api_key_not_found");
    if (!role || !API_KEY_ROLES.includes(role)) return this.host.error(422, "request.validation");
    if (!atLeast(this.host.role(), role)) return this.host.error(403, "auth.role_too_high");
    row.role = role;
    return this.host.json(row);
  }
}
