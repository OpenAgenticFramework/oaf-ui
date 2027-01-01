// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * FakeApi's team writes (M01; oaf-api `m01_identity/service.py`, the team operations): `getTeam`, `createTeam`,
 * `updateTeam`, `deleteTeam`, `addTeamMember` and `removeTeamMember`. `listTeams` stays with the sharing routes
 * (`fake.access.ts`), which read the same list; who is in each team is what `listMembers?team_id=` answers.
 *
 * Held to the service's rules:
 *
 * - **Admins and owners only** for every write (`auth.forbidden` below admin); any member reads.
 * - A name is trimmed and must be 1 to 200 characters (`request.validation`), and unique in the workspace
 *   (`auth.team_name_taken`, 409), on create and on rename alike.
 * - An unknown team is `auth.team_not_found`; a person not in the workspace is `auth.membership_not_found`.
 * - Adding somebody twice changes nothing (the PUT is idempotent); removing somebody who is not in it is a 204 too.
 * - Deleting a team takes its members and every share to it with it (ON DELETE CASCADE), and no other check.
 */
import type { FakeShare, FakeTeam } from "./fake.access";

export interface TeamHost {
  isAdmin(): boolean;
  /** The membership ids of everybody in the workspace, the caller included. */
  memberships(): string[];
  json(body: unknown, status?: number): Response;
  error(status: number, code: string, details?: Record<string, unknown>): Response;
}

const NAME_MAX = 200;

export class FakeTeams {
  /** Who is in each team, by team id: membership ids, in the order they were added. */
  readonly members = new Map<string, string[]>();
  private readonly teams: FakeTeam[];
  private readonly shares: Map<string, FakeShare[]>;
  private readonly host: TeamHost;
  private made = 0;

  constructor(teams: FakeTeam[], shares: Map<string, FakeShare[]>, host: TeamHost) {
    this.teams = teams;
    this.shares = shares;
    this.host = host;
  }

  /** A team made outside the screen under test, with these people in it. */
  plant(name: string, memberships: string[] = []): FakeTeam {
    const team = { team_id: `team_${++this.made}`, name };
    this.teams.push(team);
    this.members.set(team.team_id, [...memberships]);
    return team;
  }

  /** The membership ids in `teamId`, for `listMembers?team_id=`. */
  membersOf(teamId: string): string[] {
    return this.members.get(teamId) ?? [];
  }

  /** A person who left the workspace leaves every team too. */
  forget(membershipId: string): void {
    for (const [id, list] of this.members) this.members.set(id, list.filter((m) => m !== membershipId));
  }

  route(req: { method: string; body: unknown }, path: string): Response | null {
    if (req.method === "POST" && path === "/v1/teams") return this.create(req.body);
    const member = /^\/v1\/teams\/([^/]+)\/members\/([^/]+)$/.exec(path);
    if (member && (req.method === "PUT" || req.method === "DELETE")) return this.membership(req.method, member[1], member[2]);
    const one = /^\/v1\/teams\/([^/]+)$/.exec(path);
    if (!one) return null;
    const team = this.teams.find((t) => t.team_id === one[1]);
    if (req.method === "GET") return team ? this.host.json(team) : this.host.error(404, "auth.team_not_found");
    if (req.method !== "PATCH" && req.method !== "DELETE") return null;
    if (req.method === "PATCH") {
      const name = this.nameOf(req.body);
      if (name === null) return this.host.error(422, "request.validation", { field: "name" });
      if (!this.host.isAdmin()) return this.host.error(403, "auth.forbidden");
      if (!team) return this.host.error(404, "auth.team_not_found");
      if (this.teams.some((t) => t !== team && t.name === name)) return this.host.error(409, "auth.team_name_taken");
      team.name = name;
      return this.host.json(team);
    }
    if (!this.host.isAdmin()) return this.host.error(403, "auth.forbidden");
    if (!team) return this.host.error(404, "auth.team_not_found");
    this.teams.splice(this.teams.indexOf(team), 1);
    this.members.delete(team.team_id);
    for (const [key, list] of this.shares) this.shares.set(key, list.filter((s) => s.team_id !== team.team_id));
    return new Response(null, { status: 204 });
  }

  private create(body: unknown): Response {
    const name = this.nameOf(body);
    if (name === null) return this.host.error(422, "request.validation", { field: "name" });
    if (!this.host.isAdmin()) return this.host.error(403, "auth.forbidden");
    if (this.teams.some((t) => t.name === name)) return this.host.error(409, "auth.team_name_taken");
    return this.host.json(this.plant(name), 201);
  }

  private membership(method: string, teamId: string, membershipId: string): Response {
    if (!this.host.isAdmin()) return this.host.error(403, "auth.forbidden");
    if (!this.teams.some((t) => t.team_id === teamId)) return this.host.error(404, "auth.team_not_found");
    if (!this.host.memberships().includes(membershipId)) return this.host.error(404, "auth.membership_not_found");
    const list = this.membersOf(teamId);
    if (method === "PUT") this.members.set(teamId, list.includes(membershipId) ? list : [...list, membershipId]);
    else this.members.set(teamId, list.filter((m) => m !== membershipId));
    return new Response(null, { status: 204 });
  }

  private nameOf(body: unknown): string | null {
    const raw = (body as { name?: unknown } | undefined)?.name;
    if (typeof raw !== "string") return null;
    const name = raw.trim();
    return name === "" || name.length > NAME_MAX ? null : name;
  }
}
