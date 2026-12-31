// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A run's steps as a person would tell them** (oaf-ui#116, proposal v1 section 4.4): Preparing ·
 * Thinking · Used *files.list* · Answered. One list, built from the same events the raw timeline shows,
 * with the internal ones (the run's box, the runner starting and finishing, log lines, cursors) left to
 * that timeline in Details.
 *
 * - **Consecutive calls fold into one step**: three model calls in a row are one "Thinking", six calls of
 *   one tool are "Used web_search · 6 times". The calls themselves stay one click away on the step.
 * - **Each step has a state**: done; current while the run is still on it; failed on the step a failed
 *   run stopped at ("stopped here"), so the failure is told once, by the alert, and the list only says
 *   where; timed out on the step a limit stopped the run at (approved 7c: a warning, not a failure); stopped on
 *   the Cancelled step of a run the person cancelled (neutral: it is what they asked for, oaf-ui#168).
 * - **Durations** are from a step's first event to the next step's (or the run's end), only when both are
 *   known; a step still going has none.
 */
import { isRunOver, type Run, type RunEvent } from "../../api/runs";
import { answerOf } from "./answer";
import { traceOf, type TraceStep } from "./trace";

export type MilestoneKind = "preparing" | "thinking" | "tool" | "child" | "approval" | "untrusted" | "answered" | "finished" | "cancelled" | "waiting";
export type MilestoneState = "done" | "current" | "failed" | "timed_out" | "stopped";

export interface Milestone {
  id: string;
  kind: MilestoneKind;
  state: MilestoneState;
  /** The tool, for a `tool` step. */
  toolId: string | null;
  /** How many calls this step folds (model calls, tool calls). */
  count: number;
  /** Of those, how many failed (tool calls). */
  failures: number;
  /** The trace rows behind the step, for its detail. */
  steps: TraceStep[];
  startedAt: string | null;
  endedAt: string | null;
}

function milestone(kind: MilestoneKind, id: string, at: string | null, extra: Partial<Milestone> = {}): Milestone {
  return { id, kind, state: "done", toolId: null, count: 1, failures: 0, steps: [], startedAt: at, endedAt: null, ...extra };
}

/** The open model call: the last `run.llm_call.started` with no `run.llm_call.completed` after it. */
function openModelCall(events: readonly RunEvent[]): number {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    if (events[i].type === "run.llm_call.completed") return -1;
    if (events[i].type === "run.llm_call.started") return i;
  }
  return -1;
}

/**
 * When the model call that `completed` (an index into `events`) began: its own `run.llm_call.started`,
 * the last one before it with no completion in between. A step that began when its call ended would
 * hand the call's whole wait to the step before it ("Preparing 8 s" over a 8.4 s run whose model call
 * took 2.3 s, "Used node_kinds.list 2.8 min" over a model call; oaf-ui test pass, AGT-1).
 */
function callStartedAt(events: readonly RunEvent[], completed: number): string | null {
  for (let i = completed - 1; i >= 0; i -= 1) {
    if (events[i].type === "run.llm_call.completed") return null;
    if (events[i].type === "run.llm_call.started") return events[i].time;
  }
  return null;
}

/**
 * The answer is in while the run's own status has not caught up yet (oaf-ui#142 and #144, A9): it has
 * answered and is finishing, for about a second, and nothing before the answer is still going.
 */
export function answeredBeforeOver(run: Run | undefined, events: readonly RunEvent[]): boolean {
  return run !== undefined && !isRunOver(run) && run.status !== "waiting" && answerOf(undefined, events) !== null;
}

/**
 * The run page says "Finishing": the answer is in and the run is still `running` or `starting`. The status badge
 * and the Cancel button both read this one rule, so they cannot disagree about whether the run can still be stopped
 * (oaf-ui#144, A9).
 */
export function finishingOf(run: Run | undefined, events: readonly RunEvent[]): boolean {
  return run !== undefined && (run.status === "running" || run.status === "starting") && answeredBeforeOver(run, events);
}

/** The steps of `run` as milestones, oldest first. Empty before anything has been read. */
export function milestonesOf(run: Run | undefined, events: readonly RunEvent[]): Milestone[] {
  if (!run) return [];
  const at = new Map<string, { time: string; index: number }>();
  events.forEach((event, index) => at.set(event.id, { time: event.time, index }));
  const out: Milestone[] = [];
  const first = events[0];
  // Preparing starts when the run did (`started_at`, where the header's total starts too), not at its
  // first event: `run.run.queued` comes before it, and counting the queue made Preparing longer than
  // the whole run (oaf-ui#142, A9: "Preparing 7.3 s" of a 6.7 s run).
  out.push(milestone("preparing", "preparing", run.started_at ?? first?.time ?? null));

  let lastIndex = -1;
  for (const step of traceOf(events)) {
    const where = at.get(step.id);
    const time = where?.time ?? null;
    lastIndex = Math.max(lastIndex, where?.index ?? -1);
    const previous = out.at(-1)!;
    if (step.kind === "llm") {
      if (previous.kind === "thinking") {
        previous.count += 1;
        previous.steps.push(step);
      } else out.push(milestone("thinking", step.id, (where ? callStartedAt(events, where.index) : null) ?? time, { steps: [step] }));
      continue;
    }
    if (step.kind === "tool") {
      const failed = step.state === "failed" ? 1 : 0;
      if (previous.kind === "tool" && previous.toolId === step.toolId) {
        previous.count += 1;
        previous.failures += failed;
        previous.steps.push(step);
        if (step.state === "running") previous.state = "current";
      } else out.push(milestone("tool", step.id, time, { toolId: step.toolId, failures: failed, steps: [step], state: step.state === "running" ? "current" : "done" }));
      continue;
    }
    out.push(milestone(step.kind, step.id, time, { steps: [step] }));
  }

  // A model call still out, after everything traced so far: the run is thinking now.
  const open = openModelCall(events);
  if (open > lastIndex && open >= 0) {
    const previous = out.at(-1)!;
    if (previous.kind === "thinking") previous.state = "current";
    else out.push(milestone("thinking", events[open].id, events[open].time, { state: "current" }));
  }

  const over = isRunOver(run);
  const outputAt = [...events].reverse().find((e) => e.type === "run.output.produced")?.time ?? null;
  if (run.status === "succeeded") out.push(milestone(outputAt !== null ? "answered" : "finished", "end", outputAt ?? run.ended_at));
  else if (answeredBeforeOver(run, events)) {
    for (const step of out) if (step.state === "current") step.state = "done";
    out.push(milestone("answered", "end", outputAt));
  } else if (run.status === "cancelled") out.push(milestone("cancelled", "end", run.ended_at, { state: "stopped" }));
  else if (run.status === "waiting") {
    const previous = out.at(-1)!;
    const openApproval = previous.kind === "approval" && previous.steps.some((s) => s.kind === "approval" && s.status === "open");
    if (openApproval) previous.state = "current";
    else out.push(milestone("waiting", "end", events.at(-1)?.time ?? null, { state: "current" }));
  } else if (!over) {
    // Still going: it is on its latest step, whatever that is.
    const last = out.at(-1)!;
    if (last.state === "done") last.state = "current";
  }
  // A run that is over is not on any step: a cancelled one leaves its last step as it was, with no
  // spinner (AGT-2: "Thinking" kept turning on a Cancelled run).
  if (over) for (const step of out) if (step.state === "current") step.state = "done";
  if (run.status === "failed") out.at(-1)!.state = "failed";
  else if (run.status === "timed_out") out.at(-1)!.state = "timed_out";
  // Preparing is done as soon as anything follows it, or the run is over.
  if (out.length > 1 && out[0].state === "current") out[0].state = "done";

  // Each step ends where the next begins; the last where the run ended.
  for (let i = 0; i < out.length; i += 1) {
    const next = out[i + 1];
    out[i].endedAt = next ? next.startedAt : over ? run.ended_at : null;
  }
  return out;
}

/** A step's length in ms, when it has a start and an end both known. */
export function milestoneDuration(step: Milestone): number | null {
  if (step.startedAt === null || step.endedAt === null || step.state === "current") return null;
  const ms = Date.parse(step.endedAt) - Date.parse(step.startedAt);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

/**
 * A duration as the steps and the header's meta line say it, short and to a tenth under ten seconds:
 * "1.2 s", "18 s", "3.5 min", "2 h", in the reader's language through `Intl`.
 */
export function shortDuration(ms: number, language: string): string {
  const seconds = Math.max(0, ms) / 1000;
  const unit = (value: number, name: "second" | "minute" | "hour", digits: number) =>
    new Intl.NumberFormat(language, { style: "unit", unit: name, unitDisplay: "short", maximumFractionDigits: digits }).format(value);
  if (seconds < 10) return unit(Math.round(seconds * 10) / 10, "second", 1);
  if (seconds < 60) return unit(Math.round(seconds), "second", 0);
  if (seconds < 3600) return unit(seconds / 60, "minute", 1);
  return unit(seconds / 3600, "hour", 1);
}
