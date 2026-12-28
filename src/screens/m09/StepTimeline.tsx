// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow run's timeline** (runs step 2, ph3; wave 2 C4b: the right panel's "Timeline" tab): one row per step,
 * in the diagram's order, with a bar for when it ran within the run and its state and time ("Done · 1.4 s"). It is where the time went at a
 * glance, and a keyboard path to every step: each row is a button that chooses its step, and the chosen one is
 * marked (`aria-current`).
 *
 * Its words and bars come from the canvas's clock (`RunStepsProvider`): while the run goes on, this list and the
 * steps that work are what is drawn again each second, nothing around them.
 */
import { useTranslation } from "react-i18next";
import { AgentStepAvatar } from "../../ds/avatar/AgentStep";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { formatDuration } from "./recentRuns";
import { useStepMs, useStepsNow, useStepWords } from "./runStepWords";
import type { WorkflowRunModel } from "./workflowRun";

function startOf(model: WorkflowRunModel, nodeId: string): number | null {
  const attempts = model.nodes.get(nodeId)?.attempts ?? [];
  if (attempts.length === 0) return null;
  const start = Math.min(...attempts.map((a) => Date.parse(a.startedAt)));
  return Number.isFinite(start) ? start : null;
}

function Row({ nodeId, agentId, model, runStart, span, current, onSelect }: { nodeId: string; agentId?: string; model: WorkflowRunModel; runStart: number | null; span: number; current: boolean; onSelect(id: string): void }) {
  const words = useStepWords(nodeId);
  const ms = useStepMs(nodeId);
  const start = startOf(model, nodeId);
  const left = runStart !== null && start !== null && span > 0 ? Math.max(0, Math.min(1, (start - runStart) / span)) : null;
  const width = left !== null && ms !== null && span > 0 ? Math.max(0.004, Math.min(1 - left, ms / span)) : null;
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(nodeId)}
        aria-current={current ? "true" : undefined}
        data-testid="timeline-row"
        data-node={nodeId}
        className="oaf-current grid w-full grid-cols-[minmax(6rem,1fr)_minmax(4rem,1.4fr)_auto] items-center gap-3 px-inset-md py-1.5 text-start text-sm text-fg hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {/* An agent step: its agent's avatar before the step's name, as on the diagram. */}
          {agentId && <AgentStepAvatar agentId={agentId} size={16} className="flex-none" />}
          <span className="truncate font-medium">{nodeId}</span>
        </span>
        <span aria-hidden className="relative h-1.5 rounded-full bg-[var(--oaf-activity-track,var(--oaf-color-bg-inset))]">
          {left !== null && width !== null && (
            <span
              className={cn("absolute inset-y-0 rounded-full", words?.state === "failed" ? "bg-danger" : words?.state === "running" ? "bg-[var(--oaf-color-activity)]" : "bg-success")}
              style={{ left: `${left * 100}%`, width: `${width * 100}%` }}
            />
          )}
        </span>
        <span className="justify-self-end">{words && <StatusBadge state={words.state} label={words.label} />}</span>
      </button>
    </li>
  );
}

export function StepTimeline({ nodeIds, agents, model, runStartedAt, runEndedAt, selected, onSelect }: { nodeIds: readonly string[]; agents?: ReadonlyMap<string, string>; model: WorkflowRunModel; runStartedAt: string | null; runEndedAt: string | null; selected: string | null; onSelect(id: string): void }) {
  const t = useT();
  const { i18n } = useTranslation();
  const now = useStepsNow();
  const runStart = runStartedAt ? Date.parse(runStartedAt) : null;
  const end = runEndedAt ? Date.parse(runEndedAt) : now;
  const span = runStart !== null ? Math.max(1, end - runStart) : 0;
  return (
    <div className="grid gap-1 py-1">
      {runStart !== null && <p className="px-inset-md text-caption text-fg-muted">{t("run_page.timeline.span", { time: formatDuration(span, i18n.language) })}</p>}
      <ol aria-label={t("run_page.timeline.title")} data-testid="step-timeline" className="grid">
        {nodeIds.map((id) => (
          <Row key={id} nodeId={id} agentId={agents?.get(id)} model={model} runStart={runStart} span={span} current={selected === id} onSelect={onSelect} />
        ))}
      </ol>
    </div>
  );
}
