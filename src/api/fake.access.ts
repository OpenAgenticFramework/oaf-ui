// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * FakeApi's sharing routes (M01 section 3, oaf-api#154): `getResourceAccess` and `setResourceAccess`
 * on an agent or a workflow, and `listTeams` so a team share can be named.
 *
 * Held to the contract's rules:
 *
 * - An unknown kind or id is `auth.resource_not_found`.
 * - Only the creator or an admin or owner may change who it is shared with (`auth.forbidden`).
 * - Each share names a team or a person, never both, and at least one action (`request.validation`).
 * - Each action must be one the kind declares shareable (`auth.action_not_shareable`): the lists
 *   below are the `ActionSpec`s with `shareable=True` in M06 and M08.
 * - A team that is not in the workspace (deleted meanwhile) is `auth.team_not_found`.
 * - An empty list keeps it to its creator.
 */
import type { components } from "./schema";

type Schemas = components["schemas"];
export type FakeShare = Schemas["ShareView"];
export type FakeTeam = Schemas["Team"];

/** The actions M06 and M08 declare shareable, by target kind. */
export const SHAREABLE_ACTIONS: Record<string, readonly string[]> = {
  agent: ["agent.read", "agent.edit", "agent.publish", "agent.stop", "agent.delete", "agent.run", "agent.test"],
  workflow: ["workflow.read", "workflow.edit", "workflow.publish", "workflow.delete"],
};

export interface AccessHost {
  userId(): string;
  isAdmin(): boolean;
  /** Who made the agent or workflow, or `null` when there is no such thing. */
  creatorOf(kind: string, id: string): string | null;
  json(body: unknown, status?: number): Response;
  error(status: number, code: string, details?: Record<string, unknown>): Response;
  page<T>(items: T[], prefix: string): Response;
}

export class FakeAccess {
  /** The shares of each target, keyed `kind:id`. A target not here is kept to its creator. */
  readonly shares = new Map<string, FakeShare[]>();
  /** The workspace's teams (`listTeams`). */
  readonly teams: FakeTeam[] = [];
  private readonly host: AccessHost;

  constructor(host: AccessHost) {
    this.host = host;
  }

  route(req: { method: string; body: unknown }, path: string): Response | null {
    if (req.method === "GET" && path === "/v1/teams") return this.host.page(this.teams, "tmcur");
    const match = /^\/v1\/access\/([^/]+)\/([^/]+)$/.exec(path);
    if (!match || (req.method !== "GET" && req.method !== "PUT")) return null;
    const [, kind, id] = match;
    const createdBy = Object.hasOwn(SHAREABLE_ACTIONS, kind) ? this.host.creatorOf(kind, id) : null;
    if (createdBy === null) return this.host.error(404, "auth.resource_not_found");
    const key = `${kind}:${id}`;
    if (req.method === "PUT") {
      if (createdBy !== this.host.userId() && !this.host.isAdmin()) return this.host.error(403, "auth.forbidden");
      const shares = (req.body as { shares?: unknown } | undefined)?.shares;
      if (!Array.isArray(shares)) return this.host.error(422, "request.validation", { field: "shares" });
      const kept: FakeShare[] = [];
      for (const share of shares as (FakeShare | null)[]) {
        if (share === null || typeof share !== "object") return this.host.error(422, "request.validation", { field: "shares" });
        const team = share.team_id ?? null;
        const user = share.user_id ?? null;
        const named = (v: unknown) => v === null || (typeof v === "string" && v !== "");
        if (!named(team) || !named(user) || (team === null) === (user === null) || !Array.isArray(share.actions) || share.actions.length === 0)
          return this.host.error(422, "request.validation", { field: "shares" });
        if (share.actions.some((a) => !SHAREABLE_ACTIONS[kind].includes(a))) return this.host.error(400, "auth.action_not_shareable");
        if (team !== null && !this.teams.some((t) => t.team_id === team)) return this.host.error(404, "auth.team_not_found");
        kept.push(team === null ? { user_id: user, actions: [...share.actions] } : { team_id: team, actions: [...share.actions] });
      }
      this.shares.set(key, kept);
    }
    return this.host.json({ created_by: createdBy, shares: this.shares.get(key) ?? [] });
  }
}
