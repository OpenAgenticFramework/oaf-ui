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
 * - A failed run's last step says "stopped here"; why is the banner's to say, once (section 4.6). A run a
 *   limit stopped draws that step in the warning tone with its own words ("Timed out", "a limit stopped
 *   it here"; approved 7c), not as a failure.
 * - **New steps arrive and are said** (feedback states, working A): a step that appears while the page is
 *   open enters once (`fb-enter`) and a polite status says it ("Now: Thinking"); the steps there when
 *   the page opened are not news and say nothing. The step being worked on has the moving dots after
 *   its gerund, a wait on a person is the solid "Needs you" pill, and a limit that ended the run is a
 *   warning (amber, its icon tilts once), not a failure.
 * - **Drawn with the design system's `ActivityList`** (oaf-ui#129, mockup `oaf-activity`): a state icon,
 *   the step, how long it took. A step that folds calls is a `<details>` inside its label, so the list
 *   keeps one line per step and the calls open under it.
 */
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Hand, Info, ShieldAlert, TimerOff } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useApi } from "../../api/react";
import type { Run, RunEvent } from "../../api/runs";
import { ActivityList, type ActivityItem, type ActivityState } from "../../ds/patterns/ActivityList";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { ThinkingDots } from "../../ds/patterns/ThinkingDots";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { useTools } from "../m06/catalogue";
import { useSubject, type PendingActionWithTool } from "./approvalSubject";
import { ChildRunRow } from "./ChildRunRow";
import { LlmCallRow } from "./LlmCallRow";
import { milestoneDuration, milestonesOf, shortDuration, type Milestone } from "./runSteps";
import { ToolCallRow } from "./ToolCallRow";
import { limitOf, missingTrace, useFreshIds, type Approval, type TraceStep } from "./trace";

/** The limits M06 and M09 name (`max_steps`, `max_run_time`, `max_spend`, `parent_limit`). */
const LIMITS = new Set(["max_steps", "max_run_time", "max_spend", "parent_limit"]);
/** `run.input.marked_untrusted`'s sources (M09 section 4). */
const SOURCES = new Set(["tool_result", "knowledge_file", "knowledge_url", "run_input"]);

/**
 * A step's state on the list. An assistant conversation between messages is not working on anything:
 * its waiting step is `pending` (the next message has not come), never the spinner.
 */
function activityState(step: Milestone, conversationIdle: boolean): ActivityState {
  if (step.kind === "waiting" && conversationIdle) return "pending";
  return step.state;
}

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
  const { i18n } = useTranslation();
  const id = useId();
  const tools = useTools();
  const milestones = milestonesOf(run, events);
  const missing = missingTrace(optionalEvents);
  const limit = limitOf(run, events);
  const toolName = (toolId: string) => tools.data?.find((tool) => tool.tool_id === toolId)?.name;
  const fresh = useFreshIds(milestones.map((m) => m.id));
  const latest = milestones.at(-1);
  const newest = useHeardOnce(latest && fresh.has(latest.id) ? latest : undefined);
  // A timed-out run's page says the limit in its warning at the top (`RunTimedOut`, a status): here it is
  // a line to read, not said a second time. Any other run that a limit ended hears it from this line.
  const limitSpoken = run.status === "timed_out";

  return (
    <section aria-labelledby={`${id}-steps`} className="grid gap-2" data-testid="run-steps">
      <h2 id={`${id}-steps`} className="text-lg font-semibold text-fg">
        {t("runs.trace.title")}
      </h2>
      {limit !== null && (
        <p role={limitSpoken ? undefined : "status"} className="flex items-center gap-2 text-sm" data-testid="trace-limit" data-tone="warning">
          <TimerOff aria-hidden className="fb-tilt-once size-4 shrink-0 text-warning" />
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
        <ActivityList
          aria-label={t("runs.trace.title")}
          items={milestones.map(
            (step): ActivityItem => ({
              id: step.id,
              state: activityState(step, conversationIdle),
              label: <MilestoneRow step={step} pollMs={pollMs} toolName={toolName} conversationIdle={conversationIdle} fresh={fresh.has(step.id)} />,
              time: duration(step, i18n.language),
            }),
          )}
        />
      )}
      {/* One polite line for the step that just arrived; mounted with the list, so it is heard when it fills. */}
      <p role="status" className="sr-only" data-testid="trace-announce">
        {newest && (
          <span key={newest.id}>
            {t(`ds.activity.${newest.state}`)}:{" "}
            <MilestoneLabel step={newest} toolName={toolName} conversationIdle={conversationIdle} />
          </span>
        )}
      </p>
    </section>
  );
}

/**
 * The step as it was when it arrived: the live line says a new step once. Its later counts and comings and
 * goings (the same tool called again, "2 times") are in the list for anyone who reads it, not news to say
 * again. What it became is news: the run's last step that turns from Waiting into Cancelled or Answered
 * (the same "end" step), or a step that failed or ran out of time.
 */
function useHeardOnce(step: Milestone | undefined): Milestone | undefined {
  const [heard, setHeard] = useState<Milestone | undefined>(undefined);
  const news =
    step !== undefined &&
    (step.id !== heard?.id || step.kind !== heard?.kind || (step.state !== heard?.state && (step.state === "failed" || step.state === "timed_out")));
  if (step && news) {
    setHeard({ ...step });
    return step;
  }
  return step && heard;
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
    const working = step.state === "current" && (step.kind === "thinking" || step.kind === "preparing");
    parts.push(
      step.kind === "waiting" && !conversationIdle && step.state === "current" ? (
        <StatusBadge key="what" state="waiting_for_person" label={t("ds.needs_you")} />
      ) : (
        <span key="what">
          {step.kind === "waiting" && conversationIdle ? t("runs.conversation.badge") : t(`run_page.steps.${step.kind}`)}
          {working && <ThinkingDots />}
        </span>
      ),
    );
  }
  if (step.state === "failed" && step.kind !== "cancelled") parts.push(<span key="stopped">{t("run_page.steps.stopped_here")}</span>);
  if (step.state === "timed_out") parts.push(<span key="stopped">{t("run_page.steps.limit_stopped_here")}</span>);
  return (
    <>
      {parts.map((part, n) => (
        <span key={n}>
          {n > 0 && " · "}
          {part}
        </span>
      ))}
    </>
  );
}

/** How long a step took, as the list's time; none for the end of a run or a step still going. */
function duration(step: Milestone, language: string): string | undefined {
  const ms = ["answered", "finished", "cancelled", "waiting"].includes(step.kind) ? null : milestoneDuration(step);
  return ms === null ? undefined : shortDuration(ms, language);
}

/**
 * One step's label in the list. The list draws its state icon, its state in words and its time; this is
 * the step's words (carrying the test hooks `run-step`, `data-kind`, `data-state`), its model and tool
 * calls folded under them, and a child run or an approval as they are, with their links.
 */
function MilestoneRow({
  step,
  pollMs,
  toolName,
  conversationIdle,
  fresh = false,
}: {
  step: Milestone;
  pollMs: number;
  toolName: (toolId: string) => string | undefined;
  conversationIdle: boolean;
  /** It appeared while the page was open: it enters once. */
  fresh?: boolean;
}) {
  const words = <MilestoneLabel step={step} toolName={toolName} conversationIdle={conversationIdle} />;
  // Model and tool calls fold under their step; a child run and an approval are short and carry a link,
  // so they show under it as they are.
  const folded = step.steps.filter((s) => s.kind === "llm" || s.kind === "tool");
  const inline = step.steps.filter((s) => s.kind !== "llm" && s.kind !== "tool");
  return (
    <div data-testid="run-step" data-kind={step.kind} data-state={step.state} data-fresh={fresh || undefined} className={cn("grid min-w-0 gap-stack-xs wrap-anywhere", fresh && "fb-enter")}>
      {folded.length > 0 ? (
        <details className="group/step grid gap-stack-xs">
          {/* As tall as a target (24 px) without moving the line off its icon: padding the margin takes back. */}
          <summary className="-my-0.5 flex w-fit cursor-pointer list-none items-center gap-inline-xs rounded-sm py-0.5 select-none hover:text-fg [&::-webkit-details-marker]:hidden">
            <span>{words}</span>
            <ChevronRight aria-hidden className="size-icon-sm shrink-0 text-fg-muted transition-transform duration-fast ease-out group-open/step:rotate-90" />
          </summary>
          <ul className="grid gap-stack-xs text-fg">
            {folded.map((s) => (
              <li key={s.id} className="rounded-md border border-border p-inset-sm">
                <StepDetail step={s} pollMs={pollMs} toolName={toolName} />
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <span>{words}</span>
      )}
      {inline.map((s) => (
        <div key={s.id} className="text-fg">
          <StepDetail step={s} pollMs={pollMs} toolName={toolName} />
        </div>
      ))}
    </div>
  );
}

function StepDetail({ step, pollMs, toolName }: { step: TraceStep; pollMs: number; toolName: (toolId: string) => string | undefined }) {
  const t = useT();
  if (step.kind === "llm") return <LlmCallRow call={step} />;
  if (step.kind === "tool") return <ToolCallRow call={step} toolName={toolName(step.toolId)} />;
  if (step.kind === "child") return <ChildRunRow child={step} pollMs={pollMs} />;
  if (step.kind === "approval") return <ApprovalRow approval={step} />;
  return (
    <p className="flex items-center gap-2 text-sm text-fg" data-testid="trace-untrusted" data-tone="warning">
      <ShieldAlert aria-hidden className="size-4 shrink-0 text-warning" />
      {step.source !== null && SOURCES.has(step.source) ? t(`runs.trace.untrusted_from.${step.source}`) : t("runs.trace.untrusted_read")}
    </p>
  );
}

function ActionSubject({ action }: { action: PendingActionWithTool }) {
  return <span>{useSubject(action)}</span>;
}

function ApprovalRow({ approval }: { approval: Approval }) {
  const t = useT();
  const client = useApi();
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
      {approval.status === "open" ? (
        <StatusBadge state="waiting_for_person" label={t("ds.needs_you")} />
      ) : (
        <>
          <Hand aria-hidden className="size-4" />
          <span className="font-medium">{t(`runs.trace.approval_${approval.status}`)}</span>
        </>
      )}
      {action.data && <ActionSubject action={action.data} />}
      <Link href={`/runs/pending/${encodeURIComponent(approval.pendingActionId)}`} className="text-accent underline-offset-4 hover:underline">
        {approval.status === "open" ? t("runs.trace.approval_open") : t("runs.trace.approval_view")}
      </Link>
    </div>
  );
}
