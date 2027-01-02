// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * FakeApi's M05 connections half (M05 section 3, Phase 3 Tasks 2, 2a and 2b; oaf-api#42, #43, #44):
 * connection kinds, connections with their write-only secrets, the OAuth start and its completion,
 * the workspace's own OAuth apps, MCP servers with their imported tools, the extension packages
 * list, and the operator's pinned trust roots.
 *
 * Held to the contract's rules, in the order it states them:
 *
 * - **A secret is never in a response.** `createConnection` and `replaceConnectionSecret` keep the
 *   value in `storedSecrets` (a test reads it there to prove it was sent once); no read carries it,
 *   and neither does an OAuth app's `client_secret`.
 * - A new connection is `untested`. `testConnection` answers `{ok, reason_code}` and moves the
 *   status to `ok` or `needs_attention` (`failingTests` scripts a refusal, as `set_test_outcome`
 *   does in the kernel's fake).
 * - A generic Web API connection (`http_api_key`, `http_bearer`, `http_basic`) is tested on the first
 *   `GET` among its limits, else on its address's root, as the service does (OpenAgenticFramework#757).
 *   An address whose host starts with `public.` answers its root without any key, so that test is
 *   `{ok: false, reason_code: "key_not_checked"}`, an `ok` status becomes `untested`; any other path
 *   there needs the key, and a stored secret containing `wrong` is refused there
 *   (`connection.test_failed`, reason `rejected`).
 * - `listConnections` returns what the caller may **read** (`connection.read`): their own, every
 *   one for an admin, and those shared with them for reading. A connection shared for use only is
 *   never listed (M01's `filter_authorized`), and its `getConnection` is `connection.not_found`.
 * - `updateConnection`: `enters_box` is a tenant admin's (`connection.enters_box_admin_only`) and
 *   only for a kind that can (`connection.kind_cannot_enter_box`); `secret_hosts` and `limits` are the
 *   creator's or an admin's (`connection.hosts_admin_only`, R29). `limits` are an HTTP key or bearer
 *   connection's only, each one literal path (`request.validation` otherwise), and replaced whole.
 * - `startConnectionOAuth` answers `connection.not_oauth` for a key kind, and `oauth_app.not_found`
 *   for `platform` or while the workspace has no app for the kind's provider (P3S-2). The flow
 *   completes only when a test calls `completeOAuth`, which is the fake provider's consent.
 * - `registerMcpServer` answers `mcp_server.url_invalid` for anything but `https`, and
 *   `connection.host_not_allowed` for a named connection whose `secret_hosts` lacks the URL's host,
 *   before anything is fetched. Imported tools are `write_act` unless named in `read_tools`.
 * - **Secret assignments** (OpenAgenticFramework#671 slice 1c, M05 item 7 and the amendment of
 *   2026-12-02): an `http_api_key` or `http_bearer` connection is created **restricted**
 *   (`assignment_required`); `plant` makes one restricted only when told, as a connection of an
 *   earlier release is not. `assignConnection` / `unassignConnection` answer, in this order:
 *   `connection.not_found` for who may not read it, `connection.assign_forbidden` for who is neither
 *   its creator nor an admin (a connection made with an API key has the key for creator, so only an
 *   admin), `connection.not_restricted`, then for assigning only the target as the viewer may read it
 *   (`connection.assign_target_not_found`) and edit it (`connection.assign_forbidden`). Both are
 *   idempotent. `may_assign` is true for a restricted connection's creator or an admin.
 *   `listConnectionAssignments` lists the targets the viewer may read; `listTargetConnections` the
 *   connections assigned to a target or named by it, that the viewer may read.
 */
import type { components } from "./schema";

type Schemas = components["schemas"];
export type FakeConnection = Schemas["Connection"];
export type FakeConnectionKind = Schemas["ConnectionKind"];
export type FakeOAuthApp = Schemas["OAuthApp"];
export type FakeMcpServer = Schemas["McpServer"];
export type FakeExtensionPackage = Schemas["ExtensionPackage"];
export type FakeTrustRoot = Schemas["TrustRootView"];
type ToolSummary = Schemas["ToolSummary"];

/** An agent or workflow as the viewer may see it, for the assignment operations. */
export interface FakeTarget {
  name: string;
  /** Whether the viewer may edit it (`agent.edit` / `workflow.edit`). */
  editable: boolean;
  /** The connections its draft or live version names. */
  named: string[];
}

export interface ConnectionsHost {
  userId(): string;
  /** The agent or workflow, or `null` when the viewer may not read it (or there is none). */
  target(kind: "agent" | "workflow", id: string): FakeTarget | null;
  /**
   * Every agent and workflow of the workspace, oldest first, whether the viewer may read it or not
   * (`target` says that), for `getConnection`'s `used_by` (oaf-ui#138).
   */
  targetIds(kind: "agent" | "workflow"): string[];
  /** The connections an agent's or workflow's draft names, whoever may read it. */
  namedBy(kind: "agent" | "workflow", id: string): string[];
  may(action: string): boolean;
  isAdmin(): boolean;
  isOperator(): boolean;
  clock(): string;
  json(body: unknown, status?: number): Response;
  error(status: number, code: string, details?: Record<string, unknown>): Response;
  page<T>(items: T[], prefix: string): Response;
  addTool(tool: ToolSummary): void;
}

export interface ConnectionsRequest {
  method: string;
  body: unknown;
  query?: URLSearchParams;
}

export type FakeAssignment = Schemas["ConnectionAssignment"];

/** The kinds created restricted from release 2 (the kernel's `RESTRICTED_CONNECTION_KINDS`). */
export const RESTRICTED_KINDS: ReadonlySet<string> = new Set(["http_api_key", "http_bearer"]);

/** The kinds oaf-api seeds (`0011_connections_phase3`), with what each needs. */
export const FAKE_CONNECTION_KINDS: FakeConnectionKind[] = [
  { kind: "github_token", auth_method: "api_key", secret_fields: ["token"], settings: ["repository"], secret_hosts: ["api.github.com", "github.com"], hosts_from: [], delivery: "brokered", mintable: false, can_enter_box: false },
  { kind: "http_api_key", auth_method: "api_key", secret_fields: ["api_key"], settings: ["base_url", "header_name"], optional_settings: ["header_name"], secret_hosts: [], hosts_from: ["base_url"], delivery: "brokered", mintable: false, can_enter_box: false },
  { kind: "http_bearer", auth_method: "api_key", secret_fields: ["token"], settings: ["base_url"], secret_hosts: [], hosts_from: ["base_url"], delivery: "brokered", mintable: false, can_enter_box: false },
  { kind: "http_basic", auth_method: "basic", secret_fields: ["username", "password"], settings: ["base_url"], secret_hosts: [], hosts_from: ["base_url"], delivery: "brokered", mintable: false, can_enter_box: false },
  { kind: "gmail", auth_method: "oauth", secret_fields: ["access_token", "refresh_token"], settings: [], secret_hosts: ["gmail.googleapis.com"], hosts_from: [], delivery: "brokered", mintable: true, can_enter_box: false },
  { kind: "google_calendar", auth_method: "oauth", secret_fields: ["access_token", "refresh_token"], settings: [], secret_hosts: ["www.googleapis.com"], hosts_from: [], delivery: "brokered", mintable: true, can_enter_box: false },
  { kind: "github_oauth", auth_method: "oauth", secret_fields: ["access_token", "refresh_token"], settings: [], secret_hosts: ["api.github.com", "github.com"], hosts_from: [], delivery: "brokered", mintable: true, can_enter_box: false },
  { kind: "imap_smtp", auth_method: "basic", secret_fields: ["username", "password"], settings: ["imap_host", "smtp_host", "sender"], optional_settings: ["imap_host", "sender"], secret_hosts: [], hosts_from: ["imap_host", "smtp_host"], delivery: "injected", mintable: false, can_enter_box: true },
  { kind: "serpapi", auth_method: "api_key", secret_fields: ["api_key"], settings: [], secret_hosts: ["serpapi.com"], hosts_from: [], delivery: "brokered", mintable: false, can_enter_box: false },
  { kind: "yt2txt", auth_method: "api_key", secret_fields: ["api_key"], settings: [], secret_hosts: ["yt2txt.com"], hosts_from: [], delivery: "brokered", mintable: false, can_enter_box: false },
];

/** The OAuth provider whose app an OAuth kind signs in through. */
export function oauthProviderOf(kind: string): "google" | "github" | null {
  if (kind === "gmail" || kind === "google_calendar") return "google";
  if (kind === "github_oauth") return "github";
  return null;
}

const OAUTH_PROVIDERS = new Set(["google", "github"]);
const MCP_PREFIX = /^\/v1\/mcp-servers\/([^/]+)(\/refresh)?$/;
/** `LIMIT_PATH_PATTERN` (oaf-api m05_tools/types.py): the root, or literal segments. */
const LIMIT_PATH = /^(\/|(\/[A-Za-z0-9._~!$&'()*+,;=:@-]+)+)$/;
const CONNECTION_PATH = /^\/v1\/connections\/([^/]+)(\/test|\/secret|\/oauth\/start)?$/;
const ASSIGNMENTS_PATH = /^\/v1\/connections\/([^/]+)\/assignments(?:\/(agent|workflow)\/([^/]+))?$/;

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

interface Stored extends Omit<FakeConnection, "may_assign"> {
  /** Who else may see its settings (`read`) or only use it (`use`). */
  shares: Map<string, "read" | "use">;
}

export class FakeConnections {
  readonly kinds: FakeConnectionKind[] = [...FAKE_CONNECTION_KINDS];
  /** `setup_needed` by kind: what this install still needs before that kind can be connected (#667). */
  readonly kindSetup: Record<string, NonNullable<FakeConnectionKind["setup_needed"]>> = {};
  readonly connections: Stored[] = [];
  readonly oauthApps: FakeOAuthApp[] = [];
  readonly mcpServers: FakeMcpServer[] = [];
  /**
   * The platform packages a release with a pinned platform root installs on first start. They are
   * here by default because that is what an installation looks like: `oaf/assistant` is what an
   * assistant run pins its tools from, and an installation missing it refuses every run with
   * `platform.unavailable` (OpenAgenticFramework#725). A test of THAT installation empties this
   * (`fake.connections.packages.length = 0`), so the broken case is the one spelled out.
   */
  readonly packages: FakeExtensionPackage[] = [
    {
      id: "pkg_platform_assistant",
      package: "oaf/assistant",
      publisher: "oaf",
      version: "1.0.0",
      identity_digest: `sha256:${"a".repeat(64)}`,
      scope: "installation",
      manifest: {},
      tools: [],
      signer: { publisher: "oaf", key_id: "oaf-key-1", root_fingerprint: "SHA256:platform-publisher-root-9a8b" },
      installed_by: "usr_operator",
      installed_at: "2026-01-01T00:00:00Z",
    },
  ];
  readonly trustRoots: FakeTrustRoot[] = [
    { fingerprint: "SHA256:own-installation-root-1f2e", name: "This installation", own: true, platform: false, pinned_by: null, pinned_at: null },
    { fingerprint: "SHA256:platform-publisher-root-9a8b", name: "Platform publisher", own: false, platform: true, pinned_by: null, pinned_at: null },
  ];
  /** Every secret value as it was sent, by connection id (or `oapp_…` for an app's client secret). */
  readonly storedSecrets = new Map<string, unknown>();
  /** Connections whose next tests the provider refuses, with the plain reason. */
  readonly failingTests = new Map<string, string>();
  /** The MCP servers' `tools/list` answers by URL; a URL not here is unreachable. */
  readonly mcpTools = new Map<string, string[]>();
  /**
   * Where the fake provider's consent page is: a popup opened at it waits for `completeOAuth`. An
   * https address, as a real provider's is: the screen opens nothing else (oaf-ui#188). The `.test`
   * name resolves nowhere, and the browser specs answer it themselves.
   */
  authorizeBase = "https://consent.example.test/authorize";
  /** Open OAuth flows, oldest first: the connection each will complete. */
  readonly oauthFlows: { state: string; connectionId: string; redirectAfter: string }[] = [];
  /** Each restricted connection's assignments, in the order they were made. */
  readonly assignments = new Map<string, FakeAssignment[]>();
  private seq = 0;

  constructor(private readonly host: ConnectionsHost) {}

  /** Plants a connection; `createdBy` another user and `share` model one shared with the viewer. */
  plant(opts: Partial<FakeConnection> & { name: string; kind: string; share?: "read" | "use" }): FakeConnection {
    const kind = this.kinds.find((k) => k.kind === opts.kind)!;
    const row: Stored = {
      id: `conn_${(++this.seq).toString().padStart(4, "0")}`,
      status: "untested",
      allows_imported_operations: false,
      settings: { repository: null, base_url: null, header_name: null, imap_host: null, smtp_host: null, sender: null },
      secret_hosts: [...kind.secret_hosts],
      enters_box: false,
      last_tested_at: null,
      last_used_at: null,
      limits: [],
      created_by: this.host.userId(),
      created_at: this.host.clock(),
      assignment_required: false,
      ...opts,
      shares: new Map(opts.share ? [[this.host.userId(), opts.share]] : []),
    };
    delete (row as { share?: unknown }).share;
    delete (row as { may_assign?: unknown }).may_assign;
    this.connections.push(row);
    this.storedSecrets.set(row.id, "planted");
    return this.view(row);
  }

  plantOAuthApp(provider: "google" | "github", clientId = `${provider}-client-id.example`): FakeOAuthApp {
    const app = { id: `oapp_${(++this.seq).toString().padStart(4, "0")}`, provider, client_id: clientId, created_by: this.host.userId(), created_at: this.host.clock() };
    this.oauthApps.push(app);
    this.storedSecrets.set(app.id, "planted");
    return app;
  }

  plantPackage(pkg: Partial<FakeExtensionPackage> & { package: string; publisher: string }): FakeExtensionPackage {
    const row: FakeExtensionPackage = {
      id: `pkg_${(++this.seq).toString().padStart(4, "0")}`,
      version: "1.0.0",
      identity_digest: `sha256:${"c".repeat(64)}`,
      scope: "installation",
      manifest: {},
      tools: [],
      signer: { publisher: pkg.publisher, key_id: `${pkg.publisher}-key-1`, root_fingerprint: "SHA256:platform-publisher-root-9a8b" },
      installed_by: "usr_operator",
      installed_at: this.host.clock(),
      ...pkg,
    };
    this.packages.push(row);
    return row;
  }

  /** A registered MCP server with the tools its `tools/list` answers (set in `mcpTools` first), `reads` among them read-only. */
  plantMcpServer(name: string, url: string, reads: string[] = []): FakeMcpServer {
    return this.addServer(name, url, null, reads, this.mcpTools.get(url) ?? []);
  }

  /** The fake provider's consent: completes the oldest open flow (or `connectionId`'s) as `ok`. */
  completeOAuth(connectionId?: string): string | null {
    const i = this.oauthFlows.findIndex((f) => connectionId === undefined || f.connectionId === connectionId);
    if (i < 0) return null;
    const [flow] = this.oauthFlows.splice(i, 1);
    const row = this.connections.find((c) => c.id === flow.connectionId);
    if (!row) return null;
    row.status = "ok";
    row.last_tested_at = this.host.clock();
    this.storedSecrets.set(row.id, { access_token: "fake-access", refresh_token: "fake-refresh" });
    return row.id;
  }

  /** What the refresh job does when the provider revokes the grant (`report_needs_attention`). */
  markNeedsAttention(connectionId: string): void {
    const row = this.connections.find((c) => c.id === connectionId);
    if (row) row.status = "needs_attention";
  }

  route(req: ConnectionsRequest, path: string): Response | null {
    if (path === "/v1/connection-kinds" && req.method === "GET") return this.host.page(this.kinds.map((k) => ({ ...k, setup_needed: this.kindSetup[k.kind] ?? [] })), "ckcur");
    if (path === "/v1/connections") {
      if (req.method === "GET") return this.host.page(this.readable().map((c) => this.view(c)), "conncur");
      if (req.method === "POST") return this.create(req.body as Schemas["CreateConnectionRequest"]);
      return null;
    }
    if (path === "/v1/connection-assignments" && req.method === "GET") return this.targetConnections(req.query);
    const assigned = ASSIGNMENTS_PATH.exec(path);
    if (assigned) return this.routeAssignments(req, assigned[1], assigned[2] as "agent" | "workflow" | undefined, assigned[3]);
    const conn = CONNECTION_PATH.exec(path);
    if (conn) return this.routeConnection(req, conn[1], conn[2] ?? "");
    if (path === "/v1/oauth-apps") return this.routeOAuthApps(req);
    const app = /^\/v1\/oauth-apps\/([^/]+)$/.exec(path);
    if (app && req.method === "DELETE") {
      if (!this.host.may("oauth_app.manage")) return this.host.error(403, "auth.forbidden");
      const i = this.oauthApps.findIndex((a) => a.id === app[1]);
      if (i < 0) return this.host.error(404, "oauth_app.not_found");
      this.oauthApps.splice(i, 1);
      return new Response(null, { status: 204 });
    }
    if (path === "/v1/mcp-servers") {
      if (req.method === "GET") return this.host.page(this.mcpServers, "mcpcur");
      if (req.method === "POST") return this.register(req.body as Schemas["RegisterMcpServerRequest"]);
      return null;
    }
    const mcp = MCP_PREFIX.exec(path);
    if (mcp) return this.routeMcp(req, mcp[1], mcp[2] ?? "");
    if (path === "/v1/extension-packages" && req.method === "GET") return this.host.page(this.packages, "pkgcur");
    const pkg = /^\/v1\/extension-packages\/([^/]+)$/.exec(path);
    if (pkg && req.method === "GET") {
      const row = this.packages.find((p) => p.id === pkg[1]);
      return row ? this.host.json(row) : this.host.error(404, "package.not_found");
    }
    if (path.startsWith("/v1/operator/trust-roots")) return this.routeTrust(req, path);
    return null;
  }

  // ---- connections -----------------------------------------------------------------------------

  private readable(): Stored[] {
    const me = this.host.userId();
    return this.connections.filter((c) => this.host.isAdmin() || c.created_by === me || c.shares.get(me) === "read");
  }

  /**
   * The test of a generic Web API connection on a `public.` host (OpenAgenticFramework#757): `null`
   * for any other connection, `key_not_checked` when the path asked is the public root, else whether
   * the key was refused there.
   */
  private publicTest(row: Stored): "key_not_checked" | "rejected" | "ok" | null {
    if (!["http_api_key", "http_bearer", "http_basic"].includes(row.kind)) return null;
    const base = (row.settings as { base_url?: string | null }).base_url;
    if (!base || !new URL(base).hostname.startsWith("public.")) return null;
    const path = (row.limits ?? []).find((l) => l.method === "GET")?.path ?? "/";
    if (path === "/") return "key_not_checked";
    return JSON.stringify(this.storedSecrets.get(row.id) ?? {}).includes("wrong") ? "rejected" : "ok";
  }

  private view(row: Stored | FakeConnection): FakeConnection {
    const { shares: _shares, ...rest } = row as Stored;
    void _shares;
    const restricted = rest.assignment_required === true;
    return {
      ...rest,
      assignment_required: restricted,
      may_assign: restricted && this.mayChangeHosts(row as Stored),
      secret_hosts: [...rest.secret_hosts],
      settings: { ...rest.settings },
      limits: (rest.limits ?? []).map((l) => ({ ...l, query_keys: [...l.query_keys] })),
    };
  }

  private mayChangeHosts(row: Stored): boolean {
    return this.host.isAdmin() || row.created_by === this.host.userId();
  }

  private create(body: Schemas["CreateConnectionRequest"]): Response {
    if (!this.host.may("connection.manage")) return this.host.error(403, "auth.forbidden");
    const kind = this.kinds.find((k) => k.kind === body?.kind);
    if (!kind) return this.host.error(400, "connection.kind_not_found");
    if (!body.name?.trim()) return this.host.error(422, "request.validation", { field: "name" });
    const secret = body.secret ?? null;
    if (kind.auth_method !== "oauth") {
      const missing = kind.secret_fields.some((f) => !(secret as Record<string, unknown> | null)?.[f]);
      if (missing) return this.host.error(400, "connection.secret_required");
    }
    const settings = { repository: null, base_url: null, header_name: null, imap_host: null, smtp_host: null, sender: null, ...(body.settings ?? {}) };
    if (kind.kind === "github_token" && !/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(settings.repository ?? "")) {
      return this.host.error(400, "connection.repository_invalid");
    }
    if (kind.settings.some((s) => !settings[s as keyof typeof settings] && s !== "repository" && !kind.optional_settings?.includes(s))) return this.host.error(400, "request.validation");
    const hosts = [...kind.secret_hosts];
    for (const name of kind.hosts_from) {
      const value = settings[name as keyof typeof settings];
      if (value) hosts.push(name === "base_url" ? (hostOf(value) ?? value) : value);
    }
    const row: Stored = {
      id: `conn_${(++this.seq).toString().padStart(4, "0")}`,
      name: body.name.trim(),
      kind: kind.kind,
      status: "untested",
      allows_imported_operations: false,
      settings,
      secret_hosts: [...new Set(hosts)],
      enters_box: false,
      last_tested_at: null,
      last_used_at: null,
      limits: [],
      created_by: this.host.userId(),
      created_at: this.host.clock(),
      assignment_required: RESTRICTED_KINDS.has(kind.kind),
      shares: new Map(),
    };
    this.connections.push(row);
    if (secret) this.storedSecrets.set(row.id, secret);
    return this.host.json(this.view(row), 201);
  }

  private routeConnection(req: ConnectionsRequest, id: string, sub: string): Response | null {
    const row = this.readable().find((c) => c.id === id);
    if (!row) return this.host.error(404, "connection.not_found");
    if (sub === "" && req.method === "GET") return this.host.json({ ...this.view(row), used_by: this.usedBy(row.id) });
    if (!this.host.may("connection.manage")) return this.host.error(403, "auth.forbidden");
    if (sub === "" && req.method === "PATCH") return this.update(row, req.body as Schemas["UpdateConnectionRequest"]);
    if (sub === "" && req.method === "DELETE") {
      this.connections.splice(this.connections.indexOf(row), 1);
      this.storedSecrets.delete(row.id);
      this.assignments.delete(row.id);
      return new Response(null, { status: 204 });
    }
    if (sub === "/test" && req.method === "POST") {
      const unchecked = this.publicTest(row);
      if (unchecked !== null) {
        row.last_tested_at = this.host.clock();
        if (unchecked === "key_not_checked") {
          // An earlier `ok` does not stand beside a test that did not check the key.
          if (row.status === "ok") row.status = "untested";
          return this.host.json({ ok: false, reason_code: unchecked });
        }
        row.status = unchecked === "rejected" ? "needs_attention" : "ok";
        return unchecked === "rejected" ? this.host.error(422, "connection.test_failed", { reason: "rejected" }) : this.host.json({ ok: true, reason_code: null });
      }
      const reason = this.failingTests.get(row.id);
      row.last_tested_at = this.host.clock();
      row.status = reason ? "needs_attention" : "ok";
      return this.host.json({ ok: !reason, reason_code: reason ?? null });
    }
    if (sub === "/secret" && req.method === "PUT") {
      const secret = (req.body as Schemas["ReplaceConnectionSecretRequest"] | undefined)?.secret;
      const kind = this.kinds.find((k) => k.kind === row.kind)!;
      if (!secret || kind.secret_fields.some((f) => !(secret as Record<string, unknown>)[f])) return this.host.error(400, "connection.secret_required");
      this.storedSecrets.set(row.id, secret);
      this.failingTests.delete(row.id);
      row.status = "untested";
      return this.host.json(this.view(row));
    }
    if (sub === "/oauth/start" && req.method === "POST") {
      const body = req.body as Schemas["StartConnectionOAuthRequest"];
      const provider = oauthProviderOf(row.kind);
      if (!provider) return this.host.error(400, "connection.not_oauth");
      if (body?.oauth_app !== "tenant" || !this.oauthApps.some((a) => a.provider === provider)) return this.host.error(404, "oauth_app.not_found");
      const state = `st_${(++this.seq).toString(36)}`;
      this.oauthFlows.push({ state, connectionId: row.id, redirectAfter: body.redirect_after });
      return this.host.json({ authorize_url: `${this.authorizeBase}?state=${state}` });
    }
    return null;
  }

  private update(row: Stored, body: Schemas["UpdateConnectionRequest"]): Response {
    if (body.enters_box !== undefined && body.enters_box !== null) {
      if (!this.host.isAdmin()) return this.host.error(403, "connection.enters_box_admin_only");
      if (!this.kinds.find((k) => k.kind === row.kind)!.can_enter_box) return this.host.error(400, "connection.kind_cannot_enter_box");
    }
    if ((body.secret_hosts !== undefined && body.secret_hosts !== null) || (body.limits !== undefined && body.limits !== null)) {
      if (!this.mayChangeHosts(row)) return this.host.error(403, "connection.hosts_admin_only");
    }
    if (body.name) row.name = body.name;
    if (typeof body.enters_box === "boolean") row.enters_box = body.enters_box;
    if (Array.isArray(body.secret_hosts)) {
      const hosts = (body.secret_hosts as string[]).map((h) => h.trim().toLowerCase());
      if (hosts.some((h) => !/^[a-z0-9.-]+$/.test(h))) return this.host.error(422, "request.validation", { field: "secret_hosts" });
      row.secret_hosts = [...new Set(hosts)];
    }
    if (Array.isArray(body.limits)) {
      const bad = body.limits.some(
        (l) =>
          typeof l?.method !== "string" || typeof l.path !== "string" || !Array.isArray(l.query_keys ?? []) ||
          !/^(GET|HEAD|POST|PUT|PATCH|DELETE)$/.test(l.method) ||
          l.path.length > 500 ||
          !LIMIT_PATH.test(l.path) ||
          l.path.split("/").some((s) => s === "." || s === "..") ||
          (l.query_keys ?? []).length > 20 ||
          (l.query_keys ?? []).some((k) => !/^[A-Za-z0-9_.-]+$/.test(k)),
      );
      if (bad || body.limits.length > 50 || !["http_api_key", "http_bearer"].includes(row.kind)) return this.host.error(400, "request.validation");
      row.limits = body.limits.map((l) => ({ method: l.method, path: l.path, query_keys: [...(l.query_keys ?? [])].sort() }));
    }
    return this.host.json(this.view(row));
  }

  // ---- secret assignments (OpenAgenticFramework#671 slice 1c) ------------------------------------

  /** Plants an assignment as a stored row, without asking anything (a test's starting state). */
  plantAssignment(connectionId: string, target: { target_kind: "agent" | "workflow"; target_id: string }, by = this.host.userId()): void {
    const rows = this.assignments.get(connectionId) ?? [];
    if (!rows.some((a) => a.target_kind === target.target_kind && a.target_id === target.target_id)) {
      rows.push({ ...target, assigned_by: by, assigned_at: this.host.clock(), first_used_at: null });
    }
    this.assignments.set(connectionId, rows);
  }

  private routeAssignments(req: ConnectionsRequest, id: string, kind: "agent" | "workflow" | undefined, targetId: string | undefined): Response | null {
    const row = this.readable().find((c) => c.id === id);
    if (kind === undefined) {
      if (req.method !== "GET") return null;
      if (!row) return this.host.error(404, "connection.not_found");
      return this.host.page((this.assignments.get(id) ?? []).filter((a) => this.host.target(a.target_kind, a.target_id) !== null).map((a) => ({ ...a })), "asgcur");
    }
    if (req.method !== "PUT" && req.method !== "DELETE") return null;
    const decoded = decodeURIComponent(targetId ?? "");
    if (!row) return this.host.error(404, "connection.not_found");
    if (!this.mayChangeHosts(row)) return this.host.error(403, "connection.assign_forbidden");
    if (!row.assignment_required) return this.host.error(409, "connection.not_restricted");
    const rows = this.assignments.get(id) ?? [];
    const at = rows.findIndex((a) => a.target_kind === kind && a.target_id === decoded);
    if (req.method === "DELETE") {
      if (at >= 0) rows.splice(at, 1);
      return new Response(null, { status: 204 });
    }
    const target = this.host.target(kind, decoded);
    if (!target) return this.host.error(404, "connection.assign_target_not_found");
    if (!target.editable) return this.host.error(403, "connection.assign_forbidden");
    if (at < 0) this.plantAssignment(id, { target_kind: kind, target_id: decoded });
    const found = (this.assignments.get(id) ?? []).find((a) => a.target_kind === kind && a.target_id === decoded)!;
    return this.host.json({ ...found });
  }

  /**
   * `getConnection`'s `used_by` (oaf-ui#138): the agents and workflows whose draft names the
   * connection, oldest first. The ones the viewer may not read are only counted in `hidden`, with no
   * id and no name. Every other answer carries `used_by: null`, as the service's does.
   */
  private usedBy(connectionId: string): Schemas["ConnectionUsage"] {
    const usage: Schemas["ConnectionUsage"] = { agents: [], workflows: [], hidden: 0 };
    for (const kind of ["agent", "workflow"] as const) {
      for (const id of this.host.targetIds(kind)) {
        const named = this.host.namedBy(kind, id);
        if (!named.includes(connectionId)) continue;
        const target = this.host.target(kind, id);
        if (target) usage[kind === "agent" ? "agents" : "workflows"].push({ id, name: target.name });
        else usage.hidden += 1;
      }
    }
    return usage;
  }

  private targetConnections(query: URLSearchParams | undefined): Response {
    const kind = query?.get("target_kind");
    const id = query?.get("target_id") ?? "";
    if (kind !== "agent" && kind !== "workflow") return this.host.error(422, "request.validation", { field: "target_kind" });
    const target = this.host.target(kind, id);
    if (!target) return this.host.error(404, "connection.assign_target_not_found");
    const assigned = (c: Stored) => (this.assignments.get(c.id) ?? []).some((a) => a.target_kind === kind && a.target_id === id);
    const items = this.readable()
      .filter((c) => assigned(c) || target.named.includes(c.id))
      .map((c) => ({ connection: this.view(c), assigned: assigned(c), restricted: c.assignment_required === true }));
    return this.host.page(items, "tgtcur");
  }

  // ---- OAuth apps ------------------------------------------------------------------------------

  private routeOAuthApps(req: ConnectionsRequest): Response | null {
    if (!this.host.may("oauth_app.manage")) return this.host.error(403, "auth.forbidden");
    if (req.method === "GET") return this.host.page(this.oauthApps, "oappcur");
    if (req.method !== "POST") return null;
    const body = req.body as Schemas["CreateOAuthAppRequest"];
    if (!OAUTH_PROVIDERS.has(body?.provider)) return this.host.error(400, "oauth_app.provider_unknown");
    if (!body.client_id?.trim() || !body.client_secret) return this.host.error(422, "request.validation", { field: !body.client_id?.trim() ? "client_id" : "client_secret" });
    const app = { id: `oapp_${(++this.seq).toString().padStart(4, "0")}`, provider: body.provider, client_id: body.client_id.trim(), created_by: this.host.userId(), created_at: this.host.clock() };
    this.oauthApps.push(app);
    this.storedSecrets.set(app.id, body.client_secret);
    return this.host.json(app, 201);
  }

  // ---- MCP servers -----------------------------------------------------------------------------

  private register(body: Schemas["RegisterMcpServerRequest"]): Response {
    if (!this.host.may("mcp_server.manage")) return this.host.error(403, "auth.forbidden");
    if (!body?.name?.trim()) return this.host.error(422, "request.validation", { field: "name" });
    const url = body.url ?? "";
    const host = hostOf(url);
    if (!url.startsWith("https://") || !host) return this.host.error(400, "mcp_server.url_invalid");
    if (body.connection_id) {
      const conn = this.connections.find((c) => c.id === body.connection_id);
      if (!conn) return this.host.error(404, "connection.not_found");
      if (!conn.secret_hosts.includes(host)) return this.host.error(403, "connection.host_not_allowed");
    }
    const names = this.mcpTools.get(url);
    if (!names) return this.host.error(502, "mcp_server.unreachable");
    const reads = body.read_tools ?? [];
    if (new Set(reads).size !== reads.length) return this.host.error(400, "request.validation", { field: "read_tools" });
    return this.host.json(this.addServer(body.name.trim(), url, body.connection_id ?? null, reads, names), 201);
  }

  private addServer(name: string, url: string, connectionId: string | null, reads: string[], names: string[]): FakeMcpServer {
    const id = `mcps_${(++this.seq).toString().padStart(4, "0")}`;
    const now = this.host.clock();
    const server: FakeMcpServer = {
      id,
      name,
      url,
      connection_id: connectionId,
      status: "ok",
      read_tools: [...reads],
      current_snapshot_id: `snap_${this.seq}`,
      tool_count: names.length,
      created_by: this.host.userId(),
      created_at: now,
      updated_at: now,
    };
    this.mcpServers.push(server);
    for (const tool of names) this.importTool(server, tool, 1);
    return server;
  }

  private importTool(server: FakeMcpServer, name: string, version: number): Schemas["McpSnapshotTool"] {
    const effect = server.read_tools.includes(name) ? "read" : "write_act";
    this.host.addTool({ tool_id: `${server.id}.${name}`, name, description: "", effect, source: "mcp", schema_version: version, connection_kind: null, general: false });
    return { tool_id: `${server.id}.${name}`, name, schema_version: version, effect };
  }

  private routeMcp(req: ConnectionsRequest, id: string, sub: string): Response | null {
    const server = this.mcpServers.find((s) => s.id === id);
    if (!server) return this.host.error(404, "mcp_server.not_found");
    if (sub === "" && req.method === "GET") {
      return this.host.json({ ...server, snapshots: [{ id: server.current_snapshot_id, taken_at: server.updated_at, tool_count: server.tool_count }] });
    }
    if (!this.host.may("mcp_server.manage")) return this.host.error(403, "auth.forbidden");
    if (sub === "" && req.method === "DELETE") {
      this.mcpServers.splice(this.mcpServers.indexOf(server), 1);
      return new Response(null, { status: 204 });
    }
    if (sub === "/refresh" && req.method === "POST") {
      const names = this.mcpTools.get(server.url);
      if (!names) return this.host.error(502, "mcp_server.unreachable");
      const tools = names.map((n) => ({ tool_id: `${server.id}.${n}`, name: n, schema_version: 1, effect: server.read_tools.includes(n) ? "read" : "write_act" }) as Schemas["McpSnapshotTool"]);
      const before = server.tool_count;
      const added = names.slice(before).map((n) => this.importTool(server, n, 1));
      server.tool_count = names.length;
      server.current_snapshot_id = `snap_${++this.seq}`;
      server.updated_at = this.host.clock();
      return this.host.json({
        id: server.current_snapshot_id,
        mcp_server_id: server.id,
        taken_at: server.updated_at,
        tool_count: names.length,
        tools,
        new_versions: added.map((t) => ({ tool_id: t.tool_id, schema_version: t.schema_version })),
      });
    }
    return null;
  }

  // ---- trust policy (operator) -----------------------------------------------------------------

  private routeTrust(req: ConnectionsRequest, path: string): Response | null {
    if (!this.host.isOperator()) return this.host.error(403, "auth.forbidden");
    if (path === "/v1/operator/trust-roots") {
      if (req.method === "GET") return this.host.page(this.trustRoots, "trcur");
      if (req.method !== "POST") return null;
      const body = req.body as Schemas["PinTrustRootRequest"];
      if (!body?.fingerprint?.trim() || !body.name?.trim()) return this.host.error(422, "request.validation", { field: !body?.fingerprint?.trim() ? "fingerprint" : "name" });
      if (this.trustRoots.some((r) => r.fingerprint === body.fingerprint.trim())) return this.host.error(409, "trust.root_already_pinned");
      const root = { fingerprint: body.fingerprint.trim(), name: body.name.trim(), own: false, platform: false, pinned_by: this.host.userId(), pinned_at: this.host.clock() };
      this.trustRoots.push(root);
      return this.host.json(root, 201);
    }
    const m = /^\/v1\/operator\/trust-roots\/([^/]+)$/.exec(path);
    if (m && req.method === "DELETE") {
      const i = this.trustRoots.findIndex((r) => r.fingerprint === decodeURIComponent(m[1]));
      if (i < 0) return this.host.error(404, "trust.root_not_found");
      this.trustRoots.splice(i, 1);
      return new Response(null, { status: 204 });
    }
    return null;
  }
}
