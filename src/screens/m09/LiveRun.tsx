// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Run feedback** (proposal v1 sections 4.2 and 4.3): a run never sits silent, from the moment it is
 * asked for to its answer.
 *
 * - `RunStarting` is the card shown **while `POST /v1/runs` is still out**, before there is a run id:
 *   "Starting…" with a clock, announced once ("Run started"), and after `SLOW_START_MS` the line
 *   saying the start is slower than usual, announced once too. The wait is the service's (reports/04);
 *   nothing here pretends a run exists before the service says so, and there is no Cancel yet because
 *   there is nothing to cancel until the id comes back.
 * - `RunActivity` is the one line under a run's status: what it is doing now (the tool it is using,
 *   "Thinking…"), why it is queued, how long it took.
 * - `LiveRunCard` is a run as it happens, read from the event stream with the poll as the fallback
 *   (`useLiveRun`): its status, its activity, why it failed, and its answer. A screen reader hears
 *   status **changes** and "Answer ready", never each event.
 *
 * - When the run **needs you**, what it waits on is answered in the card itself (`RunNeedsYou`, oaf-ui#108;
 *   section 4.3): the approval with Approve / Reject, the form, or the connection to make, so a person
 *   never leaves Chat to answer.
 *
 * The answer is drawn as markdown with the run page's renderer (`ds/patterns/Markdown`, oaf-ui#122), so an
 * answer reads the same in Chat and on its page. The renderer loads lazily; the card asks for it as soon as
 * it mounts (`preloadMarkdown`), long before the answer comes, and until then the answer is its plain text.
 */
import { LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ApiErrorBody } from "../../api/errors";
import { RUN_POLL_MS, useLiveRun } from "../../api/poll";
import { isRunOver, type Run, type RunEvent } from "../../api/runs";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Markdown, preloadMarkdown } from "../../ds/patterns/Markdown";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { StructuredValue } from "../../ds/patterns/StructuredValue";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { answerOf, structuredOf } from "./answer";
import { closedToolStarts, toolRowOf } from "./events";
import { formatDuration } from "./RunDetails";
import { failureOf, STEP_FAILED } from "./runStatus";
import { answeredBeforeOver } from "./runSteps";
import { CauseWords, ShowInTimeline } from "./CauseWords";
import { failureCause } from "./failureCause";
import { addCatalogue } from "../../i18n/lazy";
import liveRunWords from "../../i18n/lazy/liveRun.json";
import { asksAPerson, pendingEventsOf, useWaitOn, WaitAwareBadge, type WaitOn } from "./conversationRun";
import { RunNeedsYou } from "./PendingActionInline";

addCatalogue(liveRunWords);

/**
 * What a run asks of a person, in place, from the first time it waits until the card goes: once answered
 * here, the answer stays in view while the run goes on.
 */
export function NeedsYouInCard({ run, events }: { run: Run | undefined; events: readonly RunEvent[] }) {
  const [asked, setAsked] = useState(false);
  const seen = pendingEventsOf(events);
  // A running run with a card too: a site card never holds its run (OpenAgenticFramework#55).
  if (run && asksAPerson(run.status, seen) && !asked) setAsked(true);
  if (!run || !asked) return null;
  return (
    <RunNeedsYou runId={run.id} status={run.status} seen={seen} />
  );
}

/** How long a start may take before the card says it is slower than usual (section 4.3). */
export const SLOW_START_MS = 5000;

/** Whole seconds since `since` (epoch ms), re-rendered every second while `since` is set. */
function useElapsed(since: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  return since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000));
}

/**
 * Text for a polite live region, given **after** the region is on the page: a region that arrives
 * holding its text is not announced by every screen reader, so it mounts empty and is filled.
 */
function Announce({ text }: { text: string }) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSaid(text), 50);
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <span role="status" aria-live="polite" className="sr-only" data-testid="run-announce">
      {said}
    </span>
  );
}

/** The card while a start is in flight: no id yet, so no status but "Starting…" and a clock. */
export function RunStarting({ slowAfterMs = SLOW_START_MS }: { slowAfterMs?: number }) {
  const t = useT();
  const [since] = useState(() => Date.now());
  const seconds = useElapsed(since);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), slowAfterMs);
    return () => clearTimeout(timer);
  }, [slowAfterMs]);
  return (
    <div data-testid="run-starting" aria-busy="true" className="grid gap-stack-sm rounded-lg border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <StatusBadge state="running" icon={LoaderCircle} label={t("runs.live.starting")} />
        <span className="font-mono text-xs text-fg-muted tabular-nums">{t("runs.live.elapsed", { seconds })}</span>
      </div>
      {slow && (
        <p data-testid="run-slow-start" className="text-sm text-fg-muted">
          {t("runs.live.slow_start")}
        </p>
      )}
      <Announce text={slow ? t("runs.live.slow_start") : t("runs.live.started")} />
    </div>
  );
}

/**
 * When a waiting run began to wait: its latest request to a person (`run.pending_action.created`),
 * else its latest event. Null with no events read yet.
 */
export function waitingSinceOf(events: readonly RunEvent[]): string | null {
  const asked = events.filter((e) => e.type === "run.pending_action.created").at(-1);
  return (asked ?? events.at(-1))?.time ?? null;
}

/** "Waiting since 10:04", with the date as well when it was not today. */
function WaitingSince({ at }: { at: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return null;
  const today = when.toDateString() === new Date().toDateString();
  const format = new Intl.DateTimeFormat(i18n.language, today ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" });
  return (
    <time dateTime={at} data-testid="run-waiting-since" className="text-xs text-fg-muted">
      {t("runs.live.waiting_since", { time: format.format(when) })}
    </time>
  );
}

/** What a running run is doing now: the tool it has open, or thinking, from its latest events. */
function currentActivity(events: readonly RunEvent[]): { kind: "tool"; tool: string } | { kind: "thinking" } | null {
  const closed = closedToolStarts(events);
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    const tool = toolRowOf(event);
    if (tool && tool.state === "running" && !closed.has(event.id)) return { kind: "tool", tool: tool.toolId };
    if (tool) return null;
    if (event.type === "run.llm_call.started") return { kind: "thinking" };
    if (event.type === "run.llm_call.completed") return null;
  }
  return null;
}

/** The line under a run's status (proposal section 2, supporting text). */
export function RunActivity({ run, events, waitOn }: { run: Run; events: readonly RunEvent[]; waitOn?: WaitOn }) {
  const t = useT();
  const { i18n } = useTranslation();
  let text: string;
  if (run.status === "waiting" && waitOn === "step") {
    // Waiting for one of its steps, not for a person (oaf-ui#142, A2).
    text = t("runs.live.supporting.waiting_step");
  } else if (answeredBeforeOver(run, events)) {
    // The answer is in and the badge says "Finishing": no "Thinking…" beside it (oaf-ui#144, A9).
    return null;
  } else if (run.status === "running") {
    const now = currentActivity(events);
    text = now?.kind === "tool" ? t("runs.live.using_tool", { tool: now.tool }) : now?.kind === "thinking" ? t("runs.live.thinking") : t("runs.live.supporting.running");
  } else if (run.status === "succeeded") {
    const took = run.started_at && run.ended_at ? Date.parse(run.ended_at) - Date.parse(run.started_at) : NaN;
    if (Number.isNaN(took)) return null;
    text = t("runs.live.supporting.succeeded", { duration: formatDuration(took, i18n.language) });
  } else if (run.status === "failed") {
    // Why it failed is the alert's to say, once (section 4.6), not this line's.
    return null;
  } else {
    text = t(`runs.live.supporting.${run.status}`);
  }
  return (
    <span data-testid="run-activity" className="text-sm text-fg-muted">
      {text}
    </span>
  );
}

/** A run's answer: its text as markdown (its headings under the card's "Answer" h3), or its structured value. */
export function RunAnswer({
  run,
  events,
  focusOnArrival = false,
  leading,
}: {
  run: Run;
  events: readonly RunEvent[];
  focusOnArrival?: boolean;
  /** Before the "Answer" heading: who answered (the agent's avatar, decorative). */
  leading?: ReactNode;
}) {
  const t = useT();
  const answer = answerOf(run, events);
  const structured = answer === null ? structuredOf(run, events) : undefined;
  const ref = useRef<HTMLElement>(null);
  const shown = answer !== null || structured !== undefined;
  useEffect(() => {
    if (shown && focusOnArrival) ref.current?.focus();
  }, [shown, focusOnArrival]);
  if (!shown) return null;
  return (
    <section ref={ref} tabIndex={-1} aria-label={t("runs.live.answer")} data-testid="run-answer" className="grid gap-stack-sm outline-none">
      {leading ? (
        <div className="flex items-center gap-inline-sm">
          {leading}
          <h3 className="text-sm font-medium text-fg">{t("runs.live.answer")}</h3>
        </div>
      ) : (
        <h3 className="text-sm font-medium text-fg">{t("runs.live.answer")}</h3>
      )}
      {answer !== null ? <Markdown source={answer} headingFrom={4} testId="run-answer-markdown" /> : <StructuredValue value={structured} label={t("runs.live.answer")} />}
    </section>
  );
}

/**
 * What a screen reader hears about a run: each status it reaches, once, then "Answer ready".
 * Events in between are not announced (section 4.2: state changes only).
 */
function RunAnnouncer({ run, answered, waitOn }: { run: Run | undefined; answered: boolean; waitOn: WaitOn | undefined }) {
  const t = useT();
  if (!run) return null;
  const status = run.status === "waiting" && waitOn === "step" ? "running" : run.status;
  const text = answered && run.status === "succeeded" ? t("runs.live.answer_ready") : t("runs.live.status_now", { status: t(`runs.status.${status}`) });
  return <Announce text={text} />;
}

/**
 * A run as it happens (section 4.3): status, what it is doing, the clock while it works, why it
 * failed, the answer when it comes, and the way to the full run page. `onSettled` hears the run once
 * it has ended, or the read that stopped without an ending.
 *
 * For a draft run in the agent page's Chat (slice C3c), `steps` draws the run's steps between its status
 * and its answer, and `onProgress` hears each read of the run (the diagram follows it), from the same one
 * read of the run, never a second stream.
 */
export function LiveRunCard({
  runId,
  pollMs = RUN_POLL_MS,
  onSettled,
  actions,
  steps,
  onProgress,
  answerLeading,
}: {
  runId: string;
  pollMs?: number;
  onSettled?: (run: Run | undefined, error: ApiErrorBody | null) => void;
  actions?: ReactNode;
  steps?: (run: Run, events: readonly RunEvent[]) => ReactNode;
  onProgress?: (run: Run, events: readonly RunEvent[]) => void;
  /** Before the answer's heading: who answered (the agent's avatar, decorative). */
  answerLeading?: ReactNode;
}) {
  const t = useT();
  const { run, events, error, stopped, retrying } = useLiveRun(runId, { intervalMs: pollMs });
  const over = run !== undefined && isRunOver(run);
  // A run that waits on a person says since when, not a clock that counts hours (oaf-ui#108).
  // "Needs you" only when a person has something to answer (oaf-ui#142, A2); a run waiting for a step
  // keeps its clock, as any working run does.
  const waitOn = useWaitOn(run, events);
  const waitingOnStep = run?.status === "waiting" && waitOn === "step";
  const waitingSince = run?.status === "waiting" && !waitingOnStep ? waitingSinceOf(events) : null;
  const startedAt = run?.started_at && !over && (run.status !== "waiting" || waitingOnStep) ? Date.parse(run.started_at) : null;
  const seconds = useElapsed(startedAt !== null && !Number.isNaN(startedAt) ? startedAt : null);
  const failure = run ? failureOf(run, events) : null;
  const answered = run !== undefined && answerOf(run, events) !== null;
  // The answer's renderer, fetched while the run works so the answer arrives already drawn.
  useEffect(preloadMarkdown, []);
  const settled = useRef(false);
  useEffect(() => {
    if (!stopped || settled.current) return;
    settled.current = true;
    onSettled?.(run, error);
  }, [stopped, run, error, onSettled]);
  useEffect(() => {
    if (run) onProgress?.(run, events);
  }, [run, events, onProgress]);
  return (
    <div data-testid="live-run" data-run-id={runId} aria-busy={!over} className="grid gap-2 rounded-lg border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        {run ? <WaitAwareBadge status={run.status} waitOn={waitOn} answered={answeredBeforeOver(run, events)} /> : <StatusBadge state="running" icon={LoaderCircle} label={t("runs.live.starting")} />}
        {run && <RunActivity run={run} events={events} waitOn={waitOn} />}
        {startedAt !== null && <span className="font-mono text-xs text-fg-muted tabular-nums">{t("runs.live.elapsed", { seconds })}</span>}
        {waitingSince !== null && <WaitingSince at={waitingSince} />}
        <Link href={`/runs/${encodeURIComponent(runId)}`} className="ml-auto text-sm font-medium text-accent underline-offset-4 hover:underline">
          {t("runs.live.open_run")}
        </Link>
      </div>
      {retrying && <p className="text-sm text-fg-muted">{t("runs.run.reconnecting")}</p>}
      {error && <ApiErrorMessage error={error} />}
      {failure && <ApiErrorMessage error={failure} />}
      {/* A step that failed with a code: its catalogued words, right under "A step of this run failed." (oaf-ui#142, A3). */}
      {failure?.error.code === STEP_FAILED && <StepCause runId={runId} events={events} />}
      {run && steps?.(run, events)}
      <NeedsYouInCard run={run} events={events} />
      {run && <RunAnswer run={run} events={events} leading={answerLeading} />}
      {actions}
      <RunAnnouncer run={run} answered={answered} waitOn={waitOn} />
    </div>
  );
}

/**
 * The failed step's error code in the catalogue's words (never the event's free text), the exception
 * type when the event carries one, and for a code step a link to its line in the run's timeline.
 */
function StepCause({ runId, events }: { runId: string; events: readonly RunEvent[] }) {
  const cause = failureCause(events);
  if (!cause?.code) return null;
  return (
    <div className="grid justify-items-start gap-1">
      <p data-testid="run-failure-cause" className="text-sm text-fg">
        <CauseWords code={cause.code} exceptionType={cause.exceptionType} />
      </p>
      <ShowInTimeline runId={runId} cause={cause} />
    </div>
  );
}
