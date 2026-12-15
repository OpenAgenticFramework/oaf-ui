// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A run's steps** (oaf-ui#116, proposal v1 section 4.4; phase 3 Task 5f): one list of what a person
 * would call steps — Preparing · Thinking · Used *files.list* · Answered (`runSteps.ts`) — each with its
 * state and how long it took. It replaces the separate "Steps" and "What happened" lists: the internal
 * events stay in the full timeline in Details.
 *
 * - **The calls stay one click away**: a step that folds model or tool calls opens to them (each model
 *   call with the model asked for and the one that answered, each tool call with its input and output),
 *   a child run is linked inline, and a waiting approval links to its page.
 * - **What the agent cannot report is said plainly** (M07: an optional event is sent only when the
 *   runner's descriptor declares it). `optionalEvents` is that list; oaf-api does not serve descriptors
 *   yet, so the run page passes `null` and no note is shown until it does.
 * - **The limit that ended the run is named** (`limit_hit`, or the last `run.limit.reached`).
 * - A failed run's last step says "stopped here"; why is the alert's to say, once (section 4.6).
 */
import { useQuery } from "@tanstack/react-query";
import { Check, CircleX, Hand, Info, LoaderCircle, MessageCircle, ShieldAlert, TimerOff } from "lucide-react";
import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useApi } from "../../api/react";
import type { Run, RunEvent } from "../../api/runs";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { useTools } from "../m06/catalogue";
import { useActionSubject, type PendingActionWithTool } from "./approvalSubject";
import { ChildRunRow } from "./ChildRunRow";
import { LlmCallRow } from "./LlmCallRow";
import { formatDuration } from "./RunDetails";
import { milestoneDuration, milestonesOf, type Milestone } from "./runSteps";
import { ToolCallRow } from "./ToolCallRow";
import { limitOf, missingTrace, type Approval, type TraceStep } from "./trace";

/** The limits M06 and M09 name (`max_steps`, `max_run_time`, `max_spend`, `parent_limit`). */
const LIMITS = new Set(["max_steps", "max_run_time", "max_spend", "parent_limit"]);
/** `run.input.marked_untrusted`'s sources (M09 section 4). */
const SOURCES = new Set(["tool_result", "knowledge_file", "knowledge_url", "run_input"]);

const STATE_ICON = { done: Check, current: LoaderCircle, failed: CircleX } as const;
const STATE_CLASS = { done: "text-status-done", current: "text-status-running motion-safe:animate-spin", failed: "text-status-failed" } as const;

export function AgentTrace({
  run,
  events,
  pollMs,
  optionalEvents = null,
  conversationIdle = false,
}: {
  run: Run;
  events: readonly RunEvent[];
  pollMs: number;
  optionalEvents?: readonly string[] | null;
  /** An assistant conversation between messages: its waiting step waits for a message, not for a person. */
  conversationIdle?: boolean;
}) {
  const t = useT();
  const id = useId();
  const tools = useTools();
  const milestones = milestonesOf(run, events);
  const missing = missingTrace(optionalEvents);
  const limit = limitOf(run, events);
  const toolName = (toolId: string) => tools.data?.find((tool) => tool.tool_id === toolId)?.name;

  return (
    <section aria-labelledby={`${id}-steps`} className="grid gap-2" data-testid="run-steps">
      <h2 id={`${id}-steps`} className="text-lg font-semibold text-fg">
        {t("runs.trace.title")}
      </h2>
      {limit !== null && (
        <p role="status" className="flex items-center gap-2 text-sm" data-testid="trace-limit">
          <TimerOff aria-hidden className="size-4" />
          {t("runs.trace.limit_ended", { limit: LIMITS.has(limit) ? t(`runs.trace.limit.${limit}`) : limit })}
        </p>
      )}
      {missing && (missing.toolCalls || missing.modelCalls) && (
        <p className="flex items-center gap-2 text-sm text-fg-muted" data-testid="trace-engine-note">
          <Info aria-hidden className="size-4" />
          {missing.toolCalls && missing.modelCalls
            ? t("runs.trace.engine_no_steps")
            : missing.toolCalls
              ? t("runs.trace.engine_no_tool_events")
              : t("runs.trace.engine_no_model_events")}
        </p>
      )}
      {milestones.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("run_page.steps.none")}</p>
      ) : (
        <ol aria-label={t("runs.trace.title")} className="grid">
          {milestones.map((step) => (
            <MilestoneRow key={step.id} step={step} pollMs={pollMs} toolName={toolName} conversationIdle={conversationIdle} />
          ))}
        </ol>
      )}
    </section>
  );
}

function MilestoneLabel({ step, toolName, conversationIdle }: { step: Milestone; toolName: (toolId: string) => string | undefined; conversationIdle: boolean }) {
  const t = useT();
  const parts: ReactNode[] = [];
  if (step.kind === "tool" && step.toolId !== null) {
    // "Used {tool}" with the tool as code: the sentence is split on its placeholder, so the word order
    // stays each language's.
    const [before, after] = t("run_page.steps.used", { tool: "\u0000" }).split("\u0000");
    const name = toolName(step.toolId);
    parts.push(
      <span key="used">
        {before}
        <code className="rounded-sm bg-surface-muted px-1 py-0.5 font-mono text-xs" title={name}>
          {step.toolId}
        </code>
        {after}
      </span>,
    );
    if (step.count > 1) parts.push(<span key="times">{t("run_page.steps.times", { count: step.count })}</span>);
    if (step.failures > 0) parts.push(<span key="failed">{t("run_page.steps.failed", { count: step.failures })}</span>);
  } else {
    parts.push(<span key="what">{step.kind === "waiting" && conversationIdle ? t("runs.conversation.badge") : t(`run_page.steps.${step.kind}`)}</span>);
  }
  if (step.state === "failed" && step.kind !== "cancelled") parts.push(<span key="stopped">{t("run_page.steps.stopped_here")}</span>);
  return (
    <span className="min-w-0 flex-1 text-sm text-fg">
      {parts.map((part, n) => (
        <span key={n}>
          {n > 0 && " · "}
          {part}
        </span>
      ))}
    </span>
  );
}

function MilestoneRow({ step, pollMs, toolName, conversationIdle }: { step: Milestone; pollMs: number; toolName: (toolId: string) => string | undefined; conversationIdle: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const Icon = conversationIdle && step.kind === "waiting" ? MessageCircle : step.kind === "waiting" || (step.kind === "approval" && step.state === "current") ? Hand : STATE_ICON[step.state];
  const iconClass = Icon === Hand ? "text-status-waiting_for_person" : Icon === MessageCircle ? "text-fg-muted" : STATE_CLASS[step.state];
  const ms = ["answered", "finished", "cancelled", "waiting"].includes(step.kind) ? null : milestoneDuration(step);
  const head = (
    <>
      <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${iconClass}`} />
      <span className="sr-only">{t(`run_page.steps.state.${step.state}`)}: </span>
      <MilestoneLabel step={step} toolName={toolName} conversationIdle={conversationIdle} />
      {ms !== null && <span className="shrink-0 font-mono text-xs text-fg-muted tabular-nums">{formatDuration(ms, i18n.language)}</span>}
    </>
  );
  // Model and tool calls fold under their step; a child run and an approval are short and carry a link,
  // so they show under it as they are.
  const folded = step.steps.filter((s) => s.kind === "llm" || s.kind === "tool");
  const inline = step.steps.filter((s) => s.kind !== "llm" && s.kind !== "tool");
  return (
    <li data-testid="run-step" data-kind={step.kind} data-state={step.state} className="grid gap-1.5 border-b border-border py-2 last:border-0">
      {folded.length > 0 ? (
        <details className="group/step grid gap-2">
          <summary className="flex min-h-target cursor-pointer list-none items-start gap-2 rounded-md select-none hover:bg-surface-muted [&::-webkit-details-marker]:hidden">{head}</summary>
          <ul className="grid gap-2 pl-6">
            {folded.map((s) => (
              <li key={s.id} className="rounded-md border border-border p-3">
                <StepDetail step={s} pollMs={pollMs} toolName={toolName} />
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <div className="flex min-h-target items-start gap-2">{head}</div>
      )}
      {inline.map((s) => (
        <div key={s.id} className="pl-6">
          <StepDetail step={s} pollMs={pollMs} toolName={toolName} />
        </div>
      ))}
    </li>
  );
}

function StepDetail({ step, pollMs, toolName }: { step: TraceStep; pollMs: number; toolName: (toolId: string) => string | undefined }) {
  const t = useT();
  if (step.kind === "llm") return <LlmCallRow call={step} />;
  if (step.kind === "tool") return <ToolCallRow call={step} toolName={toolName(step.toolId)} />;
  if (step.kind === "child") return <ChildRunRow child={step} pollMs={pollMs} />;
  if (step.kind === "approval") return <ApprovalRow approval={step} />;
  return (
    <p className="flex items-center gap-2 text-sm text-fg-muted" data-testid="trace-untrusted">
      <ShieldAlert aria-hidden className="size-4" />
      {step.source !== null && SOURCES.has(step.source) ? t(`runs.trace.untrusted_from.${step.source}`) : t("runs.trace.untrusted_read")}
    </p>
  );
}

function ApprovalRow({ approval }: { approval: Approval }) {
  const t = useT();
  const client = useApi();
  const subjectOf = useActionSubject();
  const action = useQuery({
    queryKey: ["pending-actions", "one", approval.pendingActionId],
    retry: false,
    queryFn: async (): Promise<PendingActionWithTool> => {
      const { data, error } = await client.GET("/v1/pending-actions/{action_id}", { params: { path: { action_id: approval.pendingActionId } } });
      if (!data) throw error;
      return data;
    },
  });
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="trace-approval">
      <Hand aria-hidden className="size-4" />
      <span className="font-medium">{approval.status === "open" ? t("runs.trace.approval_waiting") : t(`runs.trace.approval_${approval.status}`)}</span>
      {action.data && <span>{subjectOf(action.data)}</span>}
      <Link href={`/runs/pending/${encodeURIComponent(approval.pendingActionId)}`} className="text-accent underline-offset-4 hover:underline">
        {approval.status === "open" ? t("runs.trace.approval_open") : t("runs.trace.approval_view")}
      </Link>
    </div>
  );
}
