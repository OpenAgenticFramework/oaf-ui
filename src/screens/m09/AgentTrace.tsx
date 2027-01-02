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
 * - **On the run page each step is a button** (runs step 2, ph3) that chooses it (`onSelect`): its calls, input and
 *   output are then shown once, in the right panel, so the list no longer folds them; the chosen step is marked
 *   (`aria-current`). Up and Down move between the steps.
 */
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Hand, Info, ShieldAlert, TimerOff } from "lucide-react";
import { useId, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { useApi } from "../../api/react";
import type { Run, RunEvent } from "../../api/runs";
import { ActivityList, type ActivityItem, type ActivityState } from "../../ds/patterns/ActivityList";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { Link } from "../../shell/router";
import { useTools } from "../m06/catalogue";
import { useSubject, type PendingActionWithTool } from "./approvalSubject";
import { ChildRunRow } from "./ChildRunRow";
import { LlmCallRow } from "./LlmCallRow";
import { MilestoneLabel, StepNews, useHeardOnce } from "./runLine";
import { milestoneDuration, milestonesOf, shortDuration, type Milestone } from "./runSteps";
import { ToolCallRow } from "./ToolCallRow";
import { limitOf, missingTrace, useFreshIds, type Approval, type TraceStep } from "./trace";

addCatalogue(runsScreenWords);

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
  selected = null,
  onSelect,
}: {
  run: Run;
  events: readonly RunEvent[];
  pollMs: number;
  optionalEvents?: readonly string[] | null;
  /** An assistant conversation between messages: its waiting step waits for a message, not for a person. */
  conversationIdle?: boolean;
  /** The chosen step (run page): marked. */
  selected?: string | null;
  /** Chooses a step: each step is a button, and its calls move to the page's right panel. */
  onSelect?(id: string): void;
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
      <h2 id={`${id}-steps`} tabIndex={onSelect ? -1 : undefined} className="text-lg font-semibold text-fg">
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
              label: <MilestoneRow step={step} pollMs={pollMs} toolName={toolName} conversationIdle={conversationIdle} fresh={fresh.has(step.id)} current={selected === step.id} onSelect={onSelect} />,
              time: duration(step, i18n.language),
            }),
          )}
        />
      )}
      {/* One polite line for the step that just arrived; mounted with the list, so it is heard when it fills. */}
      <p role="status" className="sr-only" data-testid="trace-announce">
        {newest && (
          <span key={newest.id}>
            <StepNews step={newest} toolName={toolName} conversationIdle={conversationIdle} />
          </span>
        )}
      </p>
    </section>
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
  current = false,
  onSelect,
}: {
  step: Milestone;
  pollMs: number;
  toolName: (toolId: string) => string | undefined;
  conversationIdle: boolean;
  /** It appeared while the page was open: it enters once. */
  fresh?: boolean;
  current?: boolean;
  onSelect?(id: string): void;
}) {
  const words = <MilestoneLabel step={step} toolName={toolName} conversationIdle={conversationIdle} />;
  if (onSelect) {
    // Its calls show in the right panel when chosen; here the step stays one line, with a child run or an approval
    // (they carry a link) until it is chosen: then they show only in the right panel, so each lives in one place.
    const inline = current ? [] : step.steps.filter((s) => s.kind === "child" || s.kind === "approval");
    return (
      <div data-testid="run-step" data-kind={step.kind} data-state={step.state} data-fresh={fresh || undefined} className={cn("grid min-w-0 gap-stack-xs wrap-anywhere", fresh && "fb-enter")}>
        <button
          type="button"
          onClick={() => onSelect(step.id)}
          onKeyDown={moveBetweenSteps}
          aria-current={current ? "true" : undefined}
          data-trace-step={step.id}
          className="oaf-current -mx-1 w-fit rounded-sm px-1 text-start hover:underline focus-visible:outline-2 focus-visible:outline-accent"
        >
          {words}
        </button>
        {inline.map((s) => (
          <div key={s.id} className="text-fg">
            <StepDetail step={s} pollMs={pollMs} toolName={toolName} />
          </div>
        ))}
      </div>
    );
  }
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

/** Up and Down move between the trace's step buttons. */
function moveBetweenSteps(e: ReactKeyboardEvent<HTMLButtonElement>) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const list = e.currentTarget.closest("ol, ul");
  const all = list ? [...list.querySelectorAll<HTMLButtonElement>("button[data-trace-step]")] : [];
  const at = all.indexOf(e.currentTarget);
  const next = all[at + (e.key === "ArrowDown" ? 1 : -1)];
  if (!next) return;
  e.preventDefault();
  next.focus();
}

export function StepDetail({ step, pollMs, toolName }: { step: TraceStep; pollMs: number; toolName: (toolId: string) => string | undefined }) {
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
