// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What a run says aloud** (item 7a, approved 2026-12-22): a run card is never `aria-busy` (some screen
 * readers hold back what changes inside a busy region until it stops being busy), and it has **one** polite
 * status line that says each change once:
 *
 * - the run's state as it reaches it (Queued, Working, Needs you, the answer, how it ended);
 * - each new step as it arrives (`Now: Thinking`, `Now: Used files.list`), the way the run page's trace
 *   says it (`AgentTrace`), with the step's words as they were when it arrived (`useHeardOnce`);
 * - a read that comes into trouble (Reconnecting, Live updates paused, still checking), once; what the
 *   run does meanwhile (the poll still reads it while live updates are paused) is said as it comes.
 *
 * The latest change wins. A step said once is not said again: when the trouble clears, the line says the
 * run's state, not the step it was on before. A re-render that changes nothing (each poll, each second of
 * the clock) leaves the line's text as it is, so nothing is said.
 */
import { useState, type ReactNode } from "react";
import type { Run, RunEvent } from "../../api/runs";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { ThinkingDots } from "../../ds/patterns/ThinkingDots";
import { useT, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import liveRunWords from "../../i18n/lazy/liveRun.json";
import runPageWords from "../../i18n/lazy/runPage.json";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { useTools } from "../m06/catalogue";
import type { WaitOn } from "./conversationRun";
import { milestonesOf, type Milestone } from "./runSteps";
import { limitOf } from "./trace";

// The words the line says come with it, wherever a run card is drawn: the step words are the run page's
// (`run_page.steps.*`), the state words the live card's (`runs.live.*`). Both load lazily, so a card outside
// the run page (the agent's chat, the input form's run) would otherwise say their keys.
addCatalogue(runPageWords);
addCatalogue(liveRunWords);
addCatalogue(runsScreenWords);

/** One thing the line says: `key` tells one piece of news from another, `words` are what is said. */
export interface LineNews {
  key: string;
  words: ReactNode;
}

/**
 * The step as it was when it arrived: the live line says a new step once. Its later counts and comings and
 * goings (the same tool called again, "2 times") are in the list for anyone who reads it, not news to say
 * again. What it became is news: the run's last step that turns from Waiting into Cancelled or Answered
 * (the same "end" step), or a step that failed or ran out of time.
 */
export function useHeardOnce(step: Milestone | undefined): Milestone | undefined {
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

/**
 * The newest of `milestones` to say, once: only one that arrived while it was watched; the steps there at the
 * first read are not news. Told in the same render the step arrives in (not an effect later, as the trace's
 * entering rows are), so a run that moves on at once still has each step it was seen on said.
 */
function useNewestStep(milestones: readonly Milestone[]): Milestone | undefined {
  const [first, setFirst] = useState<ReadonlySet<string> | null>(null);
  if (first === null && milestones.length > 0) setFirst(new Set(milestones.map((m) => m.id)));
  const latest = milestones.at(-1);
  return useHeardOnce(latest && first !== null && !first.has(latest.id) ? latest : undefined);
}

/** A step's words: "Used files.list · 2 times", "Thinking", the Needs you pill for a wait on a person. */
export function MilestoneLabel({ step, toolName, conversationIdle }: { step: Milestone; toolName: (toolId: string) => string | undefined; conversationIdle: boolean }) {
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
  if (step.state === "failed") parts.push(<span key="stopped">{t("run_page.steps.stopped_here")}</span>);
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

/** A step said on a live line: its state and its words ("Now: Thinking"). */
export function StepNews({ step, toolName, conversationIdle }: { step: Milestone; toolName: (toolId: string) => string | undefined; conversationIdle: boolean }) {
  const t = useT();
  return (
    <>
      {t(`ds.activity.${step.state}`)}: <MilestoneLabel step={step} toolName={toolName} conversationIdle={conversationIdle} />
    </>
  );
}

/** The words of a limit that stopped a run (`limit_hit`): "longest run time"; the code for one not catalogued. */
const LIMITS = new Set(["max_steps", "max_run_time", "max_spend", "parent_limit"]);

/** "This run was stopped by a limit: longest run time.", or the plain sentence when no limit is named. */
export function timedOutWords(run: Run, events: readonly RunEvent[], t: Translate): string {
  const limit = limitOf(run, events);
  if (limit === null) return t("runs.live.supporting.timed_out");
  return t("runs.trace.limit_ended", { limit: LIMITS.has(limit) ? t(`runs.trace.limit.${limit}`) : limit });
}

/**
 * The run's state in words, for the line: each status it reaches, then "Answer ready". A run that comes to
 * need a person says what it needs (F-035), one that waits on its own step says so, rather than "Working",
 * and one a limit stopped names the limit.
 */
export function runStateWords(run: Run, events: readonly RunEvent[], answered: boolean, waitOn: WaitOn | undefined, t: Translate): string {
  if (answered && run.status === "succeeded") return t("runs.live.answer_ready");
  if (run.status === "waiting" && waitOn === "step") return t("runs.live.supporting.waiting_step");
  // Not known yet is M09's word, Needs you (`useWaitOn`), in the same words as a wait on a person: the read
  // that then finds the person changes nothing, so it is not said a second time.
  if (run.status === "waiting" && (waitOn === "person" || waitOn === undefined)) return t("runs.live.needs_you_now");
  if (run.status === "timed_out") return timedOutWords(run, events, t);
  return t("runs.live.status_now", { status: t(`runs.status.${run.status}`) });
}

/**
 * What a run card's one status line says now. `trouble` is a read going badly (its words, or null when the
 * reads are fine); `state` the run's state in words (null before the first read). The newest step comes
 * from the run's milestones, leaving out its end (the state says that: Needs you, Answer ready, Cancelled).
 */
export function useRunLine({
  run,
  events,
  waitOn,
  state,
  trouble,
}: {
  run: Run | undefined;
  events: readonly RunEvent[];
  waitOn: WaitOn | undefined;
  state: string | null;
  trouble: string | null;
}): LineNews | null {
  const tools = useTools();
  const toolName = (toolId: string) => tools.data?.find((tool) => tool.tool_id === toolId)?.name;
  const step = useNewestStep(milestonesOf(run, events).filter((m) => m.id !== "end"));
  return useLatestNews({
    trouble: trouble === null ? null : { key: `trouble:${trouble}`, words: trouble },
    state: state === null ? null : { key: `state:${state}`, words: state },
    step: step ? { key: `step:${step.id}:${step.kind}:${step.state}`, words: <StepNews step={step} toolName={toolName} conversationIdle={waitOn === "conversation"} /> } : null,
  });
}

interface Said {
  shown: LineNews | null;
  /** The read in trouble last seen (its key), null when the reads were fine. */
  trouble: string | null;
  state: string | null;
  step: string | null;
}

/**
 * The latest change wins: a read that comes into trouble (or whose trouble changes); else the state once
 * the trouble clears; else a state that changed; else a step not said yet. A trouble that only lasts is no
 * news: a run that moves on meanwhile (Live updates paused, the poll still reading it) has its state and
 * steps said. A state and a step that change together are said as the state. The words of the news shown
 * are kept as they were when it was said.
 */
function useLatestNews({ trouble, state, step }: { trouble: LineNews | null; state: LineNews | null; step: LineNews | null }): LineNews | null {
  const [said, setSaid] = useState<Said>(() => ({ shown: trouble ?? state, trouble: trouble?.key ?? null, state: state?.key ?? null, step: step?.key ?? null }));
  const troubleKey = trouble?.key ?? null;
  const stateKey = state?.key ?? null;
  const stepKey = step?.key ?? null;
  let next = said.shown;
  if (trouble && troubleKey !== said.trouble) next = trouble;
  else if ((!trouble && said.trouble !== null) || stateKey !== said.state) next = state ?? said.shown;
  else if (step && stepKey !== said.step) next = step;
  const changed = next?.key !== said.shown?.key;
  if (changed || troubleKey !== said.trouble || stateKey !== said.state || stepKey !== said.step) {
    setSaid({ shown: changed ? next : said.shown, trouble: troubleKey, state: stateKey, step: stepKey });
  }
  return changed ? next : said.shown;
}
