// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Activity, Bot, Building2, FileStack, Gauge, Home, Mail, PlayCircle, Plug, RadioTower, Settings, ShieldCheck, UserPlus, Users, Workflow, Wrench, type LucideIcon } from "lucide-react";

export interface NavItem {
  id: "home" | "agents" | "workflows" | "runs" | "connections" | "templates" | "settings" | "buyers" | "health" | "telemetry" | "maintenance" | "run_limits" | "trust_policy" | "sign_up" | "email" | "people" | "invite" | "all_workspaces" | "all_users";
  path: string;
  icon: LucideIcon;
}

/** The side menu's groups, each under its own heading. */
export interface NavGroup {
  id: "workspace" | "admin" | "server";
  items: NavItem[];
}

/**
 * Design 6.14: the main navigation, in three groups so what only some people can use is set apart
 * from the everyday pages.
 *
 * - **Workspace:** the everyday pages, for everyone.
 * - **Admin**, for a workspace's admins and owners: People, Invite people (sharing the workspace), Buyers on a publisher
 *   workspace, and Settings. Somebody who is not an admin keeps Settings (and Buyers) at the end of
 *   Workspace instead, with no Admin heading over pages that are mostly not theirs.
 * - **Server**, for the installation operator only: the operator console (the API refuses everybody
 *   else anyway; hiding the entries keeps a link that can only be refused out of everybody else's way).
 *
 * A group with nothing in it is left out, heading and all.
 */
export function navGroups(isPublisher: boolean, isOperator = false, isAdmin = false): NavGroup[] {
  const workspace: NavItem[] = [
    { id: "home", path: "/", icon: Home },
    { id: "agents", path: "/agents", icon: Bot },
    { id: "workflows", path: "/workflows", icon: Workflow },
    { id: "runs", path: "/runs", icon: PlayCircle },
    { id: "connections", path: "/connections", icon: Plug },
    { id: "templates", path: "/templates", icon: FileStack },
  ];
  const manage: NavItem[] = [];
  if (isAdmin) {
    // People holds the invite form too, so there is no separate Invite people entry: two entries
    // that open the same screen read as two places.
    manage.push({ id: "people", path: "/settings/people", icon: Users });
  }
  if (isPublisher) manage.push({ id: "buyers", path: "/buyers", icon: Building2 });
  manage.push({ id: "settings", path: "/settings", icon: Settings });
  const groups: NavGroup[] = isAdmin ? [{ id: "workspace", items: workspace }, { id: "admin", items: manage }] : [{ id: "workspace", items: [...workspace, ...manage] }];
  if (isOperator) {
    groups.push({
      id: "server",
      items: [
        { id: "all_workspaces", path: "/operator/workspaces", icon: Building2 },
        { id: "all_users", path: "/operator/users", icon: Users },
        { id: "health", path: "/operator/health", icon: Activity },
        { id: "telemetry", path: "/operator/telemetry", icon: RadioTower },
        { id: "maintenance", path: "/operator/maintenance", icon: Wrench },
        { id: "run_limits", path: "/operator/run-limits", icon: Gauge },
        { id: "trust_policy", path: "/operator/trust", icon: ShieldCheck },
        { id: "sign_up", path: "/operator/sign-up", icon: UserPlus },
        { id: "email", path: "/operator/email", icon: Mail },
      ],
    });
  }
  return groups;
}

/** Every entry, in menu order, for whoever needs the list rather than the groups. */
export function navItems(isPublisher: boolean, isOperator = false, isAdmin = false): NavItem[] {
  return navGroups(isPublisher, isOperator, isAdmin).flatMap((g) => g.items);
}

/**
 * The one entry `path` belongs to: the longest matching path wins, so /settings/people lights
 * People and not Settings as well.
 */
export function activeItem(items: readonly NavItem[], path: string): NavItem | undefined {
  return items.filter((item) => isActive(item, path)).sort((a, b) => b.path.length - a.path.length)[0];
}

export function isActive(item: NavItem, path: string): boolean {
  return item.path === "/" ? path === "/" : path === item.path || path.startsWith(`${item.path}/`);
}

/** Second segments under `/workflows` that are pages of their own, not a workflow's id. */
const WORKFLOW_PAGES = new Set(["build", "export", "import"]);
/** Second segments under `/agents` that are pages of their own, not an agent's id. */
const AGENT_PAGES = new Set(["build", "export", "import", "new"]);

/**
 * The routes where one component is the whole view (COMPONENTS.md "App shell", mode `immersive`): the
 * workflow editor's canvas, the agent page's diagram (slice C3a) and the two builders' split views. There
 * the drawer is never docked; the left "Menu" ribbon opens it over the page.
 */
export function isImmersive(path: string): boolean {
  if (/^\/(agents|workflows)\/build\/[^/]+$/.test(path)) return true;
  const agent = /^\/agents\/([^/]+)$/.exec(path);
  if (agent !== null) return !AGENT_PAGES.has(agent[1]);
  const workflow = /^\/workflows\/([^/]+)$/.exec(path);
  return workflow !== null && !WORKFLOW_PAGES.has(workflow[1]);
}
