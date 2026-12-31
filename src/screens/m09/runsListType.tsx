// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What kind of run a row is, and the way back to what ran** (the runs list as a DevOps view).
 *
 * The type is read from `definition.kind`: an agent (a quick agent, a step's inline agent, is an agent
 * too), a workflow, the Assistant (the assistant's conversation runs), or a system run (the built-in
 * diagnostic and platform tasks). The way back is the agent's page or the workflow's canvas; the
 * Assistant and system runs have none, and the cell is left empty.
 */
import { Bot, Cog, Hammer, Workflow, type LucideIcon } from "lucide-react";
import type { RunSummary } from "../../api/runs";
import { useT } from "../../i18n";

export type RunType = "agent" | "workflow" | "builder" | "system";

const TYPE_OF: Record<string, RunType> = { agent: "agent", quick_agent: "agent", workflow: "workflow", assistant: "builder" };

/** The row's type; any definition kind this build does not know is a system run. */
export function runTypeOf(run: Pick<RunSummary, "definition">): RunType {
  return TYPE_OF[run.definition.kind] ?? "system";
}

const ICON: Record<RunType, LucideIcon> = { agent: Bot, workflow: Workflow, builder: Hammer, system: Cog };

/** Where the agent or the workflow a run is of lives, or `null` for a run that is of neither. */
export function definitionHref(run: Pick<RunSummary, "definition">): string | null {
  const { kind, id } = run.definition;
  if (kind === "agent") return `/agents/${encodeURIComponent(id)}`;
  if (kind === "workflow") return `/workflows/${encodeURIComponent(id)}`;
  return null;
}

/** The type's icon and word. */
export function RunTypeLabel({ type }: { type: RunType }) {
  const t = useT();
  const Icon = ICON[type];
  return (
    <span data-testid="run-type" data-type={type} className="inline-flex items-center gap-inline-xs @min-[600px]:whitespace-nowrap text-fg">
      <Icon aria-hidden className="size-icon-sm shrink-0 text-fg-muted" />
      {t(`runs.list_v1.type.${type}`)}
    </span>
  );
}
