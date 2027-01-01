// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * FakeApi's workspace export (M02; oaf-api `m02_tenancy/service.py`, `start_export` and `get_export`):
 * `createTenantExport` and `getTenantExport`.
 *
 * Held to the service's rules:
 *
 * - **The owner only** (`tenancy.export`; `auth.forbidden` for anybody else), from a signed-in session.
 * - **One at a time**: a second start while one is queued or running is `tenant.export_in_progress` (409),
 *   and its answer carries no id. There is no list and no cancel.
 * - A read of an unknown id is `tenant.export_not_found`. A finished export answers a fresh download link on
 *   every read (each lasts 15 minutes); a failed one its `error_key`.
 *
 * The work itself is not modelled: an export moves from `queued` to `running` at its first read and ends at the
 * read after, as `outcome` says (`done` unless a test sets `failed`).
 */
import type { components } from "./schema";

export type FakeExport = components["schemas"]["TenantExport"];

export interface ExportHost {
  isOwner(): boolean;
  /** The API's own origin, so a download link is on it as the service's are. */
  origin(): string;
  json(body: unknown, status?: number): Response;
  error(status: number, code: string, details?: Record<string, unknown>): Response;
}

export class FakeExports {
  readonly exports: FakeExport[] = [];
  /** How the next export that finishes ends. */
  outcome: { state: "done" } | { state: "failed"; error_key: string } = { state: "done" };
  /** When false, an export stays `running` at every read until a test lets it finish. */
  finishes = true;
  private readonly host: ExportHost;
  private links = 0;

  constructor(host: ExportHost) {
    this.host = host;
  }

  /** An export started somewhere this page never saw (another tab, another device). */
  plant(state: FakeExport["state"] = "running"): FakeExport {
    const row: FakeExport = { id: `exp_${this.exports.length + 1}`, state, download_url: null, error_key: null };
    this.exports.push(row);
    return row;
  }

  route(req: { method: string }, path: string): Response | null {
    if (req.method === "POST" && path === "/v1/tenant/exports") {
      if (!this.host.isOwner()) return this.host.error(403, "auth.forbidden");
      if (this.exports.some((e) => e.state === "queued" || e.state === "running")) return this.host.error(409, "tenant.export_in_progress");
      return this.host.json(this.plant("queued"));
    }
    const one = /^\/v1\/tenant\/exports\/([^/]+)$/.exec(path);
    if (!one || req.method !== "GET") return null;
    if (!this.host.isOwner()) return this.host.error(403, "auth.forbidden");
    const row = this.exports.find((e) => e.id === one[1]);
    if (!row) return this.host.error(404, "tenant.export_not_found");
    if (row.state === "queued") row.state = "running";
    else if (row.state === "running" && this.finishes) Object.assign(row, this.outcome);
    const link = row.state === "done" ? `${this.host.origin()}/v1/files/download/${row.id}.jsonl?sig=${++this.links}` : null;
    return this.host.json({ ...row, download_url: link, error_key: row.state === "failed" ? row.error_key : null });
  }
}
