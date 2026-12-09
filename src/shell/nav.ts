// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Activity, Bot, Building2, FileStack, Gauge, Home, PlayCircle, Plug, RadioTower, Settings, ShieldCheck, UserPlus, Workflow, Wrench, type LucideIcon } from "lucide-react";

export interface NavItem {
  id: "home" | "agents" | "workflows" | "runs" | "connections" | "templates" | "settings" | "buyers" | "health" | "telemetry" | "maintenance" | "run_limits" | "trust_policy" | "sign_up";
  path: string;
  icon: LucideIcon;
}

/**
 * Design 6.14: the main navigation. Buyers appears only for a publisher workspace, and the operator
 * console's entries (Platform health, Telemetry, Maintenance, Run limits, Trust policy, Sign-up) only for the installation operator (the API refuses everybody else anyway;
 * hiding the entry keeps a link that can only be refused out of everybody else's way).
 */
export function navItems(isPublisher: boolean, isOperator = false): NavItem[] {
  const items: NavItem[] = [
    { id: "home", path: "/", icon: Home },
    { id: "agents", path: "/agents", icon: Bot },
    { id: "workflows", path: "/workflows", icon: Workflow },
    { id: "runs", path: "/runs", icon: PlayCircle },
    { id: "connections", path: "/connections", icon: Plug },
    { id: "templates", path: "/templates", icon: FileStack },
  ];
  if (isPublisher) items.push({ id: "buyers", path: "/buyers", icon: Building2 });
  items.push({ id: "settings", path: "/settings", icon: Settings });
  if (isOperator) {
    items.push(
      { id: "health", path: "/operator/health", icon: Activity },
      { id: "telemetry", path: "/operator/telemetry", icon: RadioTower },
      { id: "maintenance", path: "/operator/maintenance", icon: Wrench },
      { id: "run_limits", path: "/operator/run-limits", icon: Gauge },
      { id: "trust_policy", path: "/operator/trust", icon: ShieldCheck },
      { id: "sign_up", path: "/operator/sign-up", icon: UserPlus },
    );
  }
  return items;
}

export function isActive(item: NavItem, path: string): boolean {
  return item.path === "/" ? path === "/" : path === item.path || path.startsWith(`${item.path}/`);
}
