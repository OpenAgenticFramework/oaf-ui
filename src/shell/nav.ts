// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Bot, Building2, FileStack, Home, PlayCircle, Plug, Server, Settings, Users, Workflow, type LucideIcon } from "lucide-react";

export interface NavItem {
  id: "home" | "agents" | "workflows" | "runs" | "connections" | "templates" | "settings" | "buyers" | "people" | "invite" | "server";
  path: string;
  icon: LucideIcon;
  /**
   * The addresses the entry stands for, when they are more than `path` and what lies under it:
   * Server opens `/operator/health` and is the current entry on every `/operator/...` section.
   */
  scope?: string;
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
 * - **Operator**, for the installation operator only: one entry, Server (oaf-ui#127), whose page holds
 *   the operator console's sections as links (`OperatorFrame`). Nine entries of their own did not fit
 *   a 900-px screen. The API refuses everybody else anyway; hiding the entry keeps a link that can
 *   only be refused out of everybody else's way.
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
    groups.push({ id: "server", items: [{ id: "server", path: "/operator/health", scope: "/operator", icon: Server }] });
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
  return items.filter((item) => isActive(item, path)).sort((a, b) => (b.scope ?? b.path).length - (a.scope ?? a.path).length)[0];
}

export function isActive(item: NavItem, path: string): boolean {
  const base = item.scope ?? item.path;
  return base === "/" ? path === "/" : path === base || path.startsWith(`${base}/`);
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
