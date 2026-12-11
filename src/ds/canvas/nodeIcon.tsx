// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The icon of a node kind** (oaf-ui#51): one picture per kind, so a canvas and the lists beside it
 * can be scanned without reading every name.
 *
 * A kind the table names gets its own icon; any other kind gets its group's, so a kind the release
 * adds later still shows what family it belongs to rather than nothing. A node whose kind is not
 * known gets a question mark, the same answer the text beside it gives.
 *
 * The icon is decoration: the kind's name is always written next to it, so it is hidden from
 * assistive technology rather than given a second label to keep in step.
 */
import {
  ArrowUpDown,
  Bot,
  Braces,
  CircleHelp,
  ClipboardList,
  Clock,
  Code,
  Eye,
  FileOutput,
  Filter,
  GitBranch,
  Hourglass,
  Mail,
  Merge,
  MessageSquare,
  MousePointerClick,
  OctagonX,
  Package,
  Plug,
  Repeat,
  Reply,
  Send,
  Sigma,
  Sparkles,
  Split,
  SquarePen,
  UserCheck,
  Webhook,
  Workflow,
  Wrench,
  Zap,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";
import { createElement } from "react";
import type { NodeKindGroup } from "./nodeKinds";

/** Each group's icon, used for any kind the slug table does not name. */
export const GROUP_ICONS: Record<NodeKindGroup, LucideIcon> = {
  trigger: Zap,
  agent: Bot,
  logic: GitBranch,
  data: Braces,
  tool: Wrench,
  human: UserCheck,
  output: Send,
};

/**
 * Every kind the API serves, by slug. Some repeat their group's icon; they are listed anyway so the
 * table names every served kind and a test can hold it to the catalogue.
 */
export const SLUG_ICONS: Readonly<Record<string, LucideIcon>> = {
  "trigger.api": Plug,
  "trigger.email": Mail,
  "trigger.manual": MousePointerClick,
  "trigger.schedule": Clock,
  "trigger.watcher": Eye,
  "trigger.webhook": Webhook,
  "trigger.workflow": Workflow,
  "agent.published": Bot,
  "agent.quick": Sparkles,
  "logic.if": GitBranch,
  "logic.switch": Split,
  "logic.merge": Merge,
  "logic.loop": Repeat,
  "logic.wait": Hourglass,
  "logic.stop_error": OctagonX,
  "logic.subworkflow": Workflow,
  "data.aggregate": Sigma,
  "data.code": Code,
  "data.filter": Filter,
  "data.map": Braces,
  "data.set": SquarePen,
  "data.sort": ArrowUpDown,
  "tool.call": Wrench,
  "human.approval": UserCheck,
  "human.form": ClipboardList,
  "output.artifact": Package,
  "output.message": MessageSquare,
  "output.respond_webhook": Reply,
  "output.webhook": Webhook,
  "output.write_file": FileOutput,
};

/** The icon for a kind, by slug, then by group; a question mark when the kind is not known. */
export function nodeIconFor(kind: { slug: string; group: NodeKindGroup } | undefined): LucideIcon {
  if (!kind) return CircleHelp;
  // `Object.hasOwn`, so a slug like `constructor` cannot resolve to something on the prototype.
  const own = Object.hasOwn(SLUG_ICONS, kind.slug) ? SLUG_ICONS[kind.slug] : undefined;
  const group = Object.hasOwn(GROUP_ICONS, kind.group) ? GROUP_ICONS[kind.group] : undefined;
  return own ?? group ?? CircleHelp;
}

export function NodeKindIcon({ kind, className = "size-4" }: { kind: { slug: string; group: NodeKindGroup } | undefined; className?: string }) {
  // Every icon is a module-level component; `createElement` picks one without declaring a new one.
  const props = { "aria-hidden": true, "data-node-icon": kind?.slug ?? "unknown", className: `shrink-0 ${className}` } as LucideProps;
  return createElement(nodeIconFor(kind), props);
}
