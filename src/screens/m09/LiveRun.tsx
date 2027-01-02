// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Run feedback** (proposal v1 sections 4.2 and 4.3): a run never sits silent, from the moment it is
 * asked for to its answer.
 *
 * - `RunStarting` is the card shown **while `POST /v1/runs` is still out**, before there is a run id:
 *   "Starting…" with a clock, announced once ("Run started"), and after `SLOW_START_MS` the line
 *   saying the start is slower than usual, announced once too. The wait is the service's (reports/04);
 *   nothing here pretends a run exists before the service says so. Given `cancel` (`useStartCancel`,
 *   oaf-ui#99 option B), the slow line brings **Cancel run**: one press, no question, because nothing of the
 *   run is on screen yet and nothing is lost. The card then says Cancelling and that the run stops as soon
 *   as it starts; the cancel itself goes when the id comes back. With no answer it says so plainly, and
 *   offers Check again (the same request, the same key) and the way to Runs.
 * - `CancelNote` is the line a run's card adds once a cancel was asked for before it had an id: it stops as
 *   soon as it starts, it stopped, or it finished before the cancel landed.
 * - `RunActivity` is the one line under a run's status: what it is doing now (the tool it is using,
 *   "Thinking…"), why it is queued, how long it took.
 * - `LiveRunCard` is a run as it happens, read from the event stream with the poll as the fallback
 *   (`useLiveRun`): its status, its activity, why it failed, and its answer. A screen reader hears its
 *   one status line (`runLine.tsx`): status **changes**, each new step once, Reconnecting, and "Answer
 *   ready", never each event. The card is never `aria-busy`.
 *
 * - When the run **needs you**, what it waits on is answered in the card itself (`RunNeedsYou`, oaf-ui#108;
 *   section 4.3): the approval with Approve / Reject, the form, or the connection to make, so a person
 *   never leaves Chat to answer.
 *
 * The answer is drawn as markdown with the run page's renderer (`ds/patterns/Markdown`, oaf-ui#122), so an
 * answer reads the same in Chat and on its page. The renderer loads lazily; the card asks for it as soon as
 * it mounts (`preloadMarkdown`), long before the answer comes, and until then the answer is its plain text.
 */
import { CircleAlert, CircleHelp, CirclePause, CircleStop, Hourglass, Info, RefreshCw, RotateCcw, TimerOff, WifiOff } from "lucide-react";
import { useEffect, useRef, useState, type ComponentProps, type FocusEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ApiErrorBody } from "../../api/errors";
import { RUN_POLL_MS, useLiveRun, type RunTransport } from "../../api/poll";
import { isRunOver, type Run, type RunEvent, type RunStatus } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { cn } from "../../ds/cn";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Banner } from "../../ds/patterns/Banner";
import { Markdown, preloadMarkdown } from "../../ds/patterns/Markdown";
import { StructuredValue } from "../../ds/patterns/StructuredValue";
import { ThinkingDots } from "../../ds/patterns/ThinkingDots";
import { useT, type Translate } from "../../i18n";
import { Link } from "../../shell/router";
import { answerOf, structuredOf } from "./answer";
import { closedToolStarts, toolRowOf } from "./events";
import { formatDuration } from "./RunDetails";
import { failureOf, RunStatusBadge, STEP_FAILED } from "./runStatus";
import { ActivitySpinner } from "../m06/ActivityLine";
import { answeredBeforeOver } from "./runSteps";
import { CauseWords, ShowInTimeline } from "./CauseWords";
import { failureCause } from "./failureCause";
import { addCatalogue } from "../../i18n/lazy";
import liveRunWords from "../../i18n/lazy/liveRun.json";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { asksAPerson, isConversationRun, pendingEventsOf, useWaitOn, WaitAwareBadge, type WaitOn } from "./conversationRun";
import { RunNeedsYou } from "./PendingActionInline";
import { RunCardFiles } from "./RunArtifacts";
import { runStateWords, timedOutWords, useRunLine, type LineNews } from "./runLine";
import type { StartView } from "./startCancel";
import { runsListHref } from "./runsFilters";

addCatalogue(liveRunWords);
addCatalogue(runsScreenWords);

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
    <RunNeedsYou runId={run.id} status={run.status} seen={seen} steps={!isConversationRun(run)} />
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
 * A card's one polite live region, its words given **after** the region is on the page: a region
 * that arrives holding its text is not announced by every screen reader, so it mounts empty and is filled
 * 50 ms later. Each piece of news is its own node (`news.key`), so news is said when it comes and a
 * re-render that brings none changes nothing.
 */
function Announce({ news }: { news: LineNews | null }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 50);
    return () => clearTimeout(timer);
  }, []);
  return (
    <span role="status" aria-live="polite" className="sr-only" data-testid="run-announce">
      {ready && news && <span key={news.key}>{news.words}</span>}
    </span>
  );
}

/** The card while a start is in flight: no id yet, so no status but "Starting…" and a clock. */
export function RunStarting({ slowAfterMs = SLOW_START_MS, cancel }: { slowAfterMs?: number; cancel?: StartView }) {
  const t = useT();
  const [since] = useState(() => Date.now());
  const seconds = useElapsed(since);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), slowAfterMs);
    return () => clearTimeout(timer);
  }, [slowAfterMs]);
  const phase = cancel?.phase ?? "starting";
  // Cancel run goes away once pressed: focus moves to the line that replaces it, never to the page. The same
  // when that line is replaced in turn (Cancelling to No answer) while it held the focus.
  const line = useRef<HTMLParagraphElement>(null);
  const keepFocus = useRef(false);
  const lineFocus = {
    onFocus: () => (keepFocus.current = true),
    onBlur: (e: FocusEvent<HTMLParagraphElement>) => {
      // Removed from the page is not a move away: only focus that went to something still there lets go.
      if (e.relatedTarget !== null) keepFocus.current = false;
    },
  };
  useEffect(() => {
    if (!keepFocus.current || phase === "starting") return;
    if (document.activeElement === line.current) return;
    if (document.activeElement === null || document.activeElement === document.body || !document.activeElement.isConnected) line.current?.focus();
  }, [phase]);
  const unclear = phase === "unknown" || phase === "checking";
  const news: LineNews =
    phase === "cancelling"
      ? { key: "cancelling", words: t("runs.live.start_cancel.cancelling_said") }
      : unclear
        ? { key: "unknown", words: t("runs.live.start_cancel.unknown_said") }
        : slow
          ? { key: "slow", words: cancel ? t("runs.live.start_cancel.slow_said") : t("runs.live.slow_start") }
          : { key: "started", words: t("runs.live.started") };
  return (
    // Never busy: a busy card would let a screen reader hold back its own announcement.
    <RunCardFrame look={unclear ? "idle" : "working"} data-testid="run-starting" data-phase={phase} inner="gap-stack-sm">
      {unclear ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge icon={CircleHelp}>{t("runs.live.start_cancel.unknown")}</Badge>
          </div>
          <p key="unknown-line" ref={line} tabIndex={-1} {...lineFocus} data-testid="run-start-unknown" className="text-sm text-fg focus:outline-none">
            {cancel?.reason === "failed" ? t("runs.live.start_cancel.unknown_failed_line") : t("runs.live.start_cancel.unknown_line")}
          </p>
          <p className="text-sm text-fg-muted">
            {cancel?.onCheckAgain ? t("runs.live.start_cancel.check_again_help") : t("runs.live.start_cancel.no_replay_help")}
          </p>
          <div className="flex flex-wrap items-center gap-inline-md">
            {cancel?.onCheckAgain && (
              <Button
                variant="secondary"
                size="sm"
                data-testid="run-start-check-again"
                busy={phase === "checking"}
                busyLabel={t("ds.busy.checking")}
                onClick={cancel.onCheckAgain}
              >
                {t("runs.live.start_cancel.check_again")}
              </Button>
            )}
            <Link href={runsListHref()} className="text-sm font-medium text-accent underline-offset-4 hover:underline">
              {t("runs.live.start_cancel.open_runs")}
            </Link>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <RunWorking status="starting" label={phase === "cancelling" ? t("ds.busy.cancelling") : t("runs.live.starting")} />
            <span className="font-mono text-xs text-fg-muted tabular-nums">{t("runs.live.elapsed", { seconds })}</span>
          </div>
          {phase === "cancelling" ? (
            <p key="cancelling-line" ref={line} tabIndex={-1} {...lineFocus} data-testid="run-start-cancelling" data-tone="info" className="flex items-start gap-inline-xs text-sm text-fg focus:outline-none">
              <Info aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-info" />
              {t("runs.live.start_cancel.cancelling_line")}
            </p>
          ) : (
            // Slow is news, not a problem: the info look (icon + words), the card keeps working.
            slow && (
              <>
                <p data-testid="run-slow-start" data-tone="info" className="fb-enter flex items-start gap-inline-xs text-sm text-fg">
                  <Info aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-info" />
                  {t("runs.live.slow_start")}
                </p>
                {cancel && (
                  // One press, no question: nothing of the run is on screen yet, so nothing is lost (HIG,
                  // progress indicators: let people halt processing; confirm only when halting loses something).
                  <Button
                    variant="secondary"
                    size="sm"
                    className="fb-enter w-fit"
                    data-testid="run-start-cancel"
                    onClick={() => {
                      keepFocus.current = true;
                      cancel.onCancel();
                    }}
                  >
                    <CircleStop aria-hidden />
                    {t("runs.cancel.button")}
                  </Button>
                )}
              </>
            )
          )}
        </>
      )}
      <Announce news={news} />
    </RunCardFrame>
  );
}

/**
 * What became of a cancel asked for while the run was starting (oaf-ui#99), on the run's own card: while it
 * goes on, that it stops as soon as it starts; once over, that it stopped, or that it finished first (a run that
 * failed or timed out says so by its own status and error). A cancel the service did not take says so, and that
 * the run can be cancelled from its page. A card that replaced the starting card takes the focus the starting
 * card held, so it is not left on the page.
 */
export function CancelNote({ run, failed = false }: { run: Run | undefined; failed?: boolean }) {
  const t = useT();
  const words = cancelNoteLine(run, failed, t);
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (document.activeElement === null || document.activeElement === document.body) line.current?.focus();
  }, []);
  if (words === null) return null;
  const stopped = run?.status === "cancelled" && !failed;
  return (
    <p ref={line} tabIndex={-1} data-testid="run-cancel-note" data-tone={failed ? "warning" : "info"} className="flex items-start gap-inline-xs text-sm text-fg focus:outline-none">
      {failed ? <CircleAlert aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-warning" /> : !stopped && <Info aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-info" />}
      {words}
    </p>
  );
}

function cancelNoteLine(run: Run | undefined, failed: boolean, t: Translate): string | null {
  if (failed) return t("runs.live.start_cancel.not_taken");
  if (!run || !isRunOver(run)) return t("runs.live.start_cancel.sent");
  if (run.status === "cancelled") return t("runs.live.start_cancel.stopped");
  if (run.status === "succeeded") return t("runs.live.start_cancel.finished_first");
  return null;
}

/** What a run's one status line says when a cancel was asked for before it had an id. */
export function cancelNoteWords(run: Run, t: Translate, failed = false): string {
  if (failed) return `${runStateWordsPlain(run, t)}. ${t("runs.live.start_cancel.not_taken")}`;
  if (!isRunOver(run)) return t("runs.live.start_cancel.cancelling_said");
  const line = cancelNoteLine(run, false, t);
  return line === null ? runStateWordsPlain(run, t) : `${runStateWordsPlain(run, t)}. ${line}`;
}

function runStateWordsPlain(run: Run, t: Translate): string {
  return t(`runs.status.${run.status}`);
}

/**
 * How a run card looks (feedback states, d-activity working A and d-outcome B), on its outer box:
 * - `working` (starting, queued, running, waiting on a step): the 2 px neutral ring with a darker head sweeping
 *   round it every 2.4 s (`fb-sweep-ring`); under reduced motion a dashed ring, a shape no other state has.
 * - `needs_you`, `done`, `failed`, `timed_out`, `idle`: the plain card with its neutral border. The state is the
 *   badge's icon and word (the solid Needs you pill and its slow ring; the check or X drawn in once), never a
 *   coloured border (TOKENS.md "No coloured borders").
 * The outer box keeps the card's test id and attributes; the inner one holds the content on the surface, so
 * nothing under it remounts when the look changes.
 */
export type RunCardLook = "working" | "needs_you" | "done" | "failed" | "timed_out" | "idle";

function RunCardFrame({
  look,
  inner,
  children,
  className,
  ...rest
}: { look: RunCardLook; inner?: string; children: ReactNode; className?: string } & Omit<ComponentProps<"div">, "children">) {
  return (
    <div {...rest} data-look={look} className={cn(look === "working" ? "fb-sweep-ring" : "rounded-lg border border-border bg-surface", className)}>
      <div className={cn("grid gap-2 p-3", inner)}>{children}</div>
    </div>
  );
}

/** The look of a run's card for its status (`RunCardLook`); `undefined` before the first read. */
export function runCardLook(run: Run | undefined, waitOn: WaitOn | undefined): RunCardLook {
  if (!run) return "working";
  switch (run.status) {
    case "queued":
    case "starting":
    case "running":
      return "working";
    case "waiting":
      // A run waiting on one of its steps is still at work; an idle conversation is no one's turn.
      return waitOn === "step" ? "working" : waitOn === "conversation" ? "idle" : "needs_you";
    case "succeeded":
      return "done";
    case "failed":
      return "failed";
    case "timed_out":
      return "timed_out";
    default:
      return "idle";
  }
}

/**
 * A working run's state in its card (d-activity working A): a 20 px spinner (an hourglass that turns
 * slowly for Queued) and the word, in the activity tone. Under reduced motion the spinner is a still
 * dashed circle and the hourglass stands still; the word says it either way.
 */
export function RunWorking({ status, label, waitingOnStep = false }: { status: RunStatus; label?: string; waitingOnStep?: boolean }) {
  const t = useT();
  const queued = status === "queued";
  return (
    <span
      data-run-status={status}
      data-waiting-on={waitingOnStep ? "step" : undefined}
      data-testid="run-working"
      className="inline-flex items-center gap-inline-xs text-ui font-medium text-activity"
    >
      {queued ? <Hourglass aria-hidden data-icon className="size-icon-md shrink-0 fb-spin-slow" /> : <ActivitySpinner className="size-icon-md shrink-0" />}
      {/* The word carries `data-state` as a status badge does, so a reader of `[data-run-status] [data-state]`
          (a test watching the states go by) reads the card the same way at every state. */}
      <span data-state={waitingOnStep ? "running" : status}>{label ?? t(`runs.status.${waitingOnStep ? "running" : status}`)}</span>
    </span>
  );
}

/**
 * A run a limit stopped (approved 7c, d-outcome warning B): a warning, not a failure. Its icon tilts once
 * as it arrives (the Banner's cue), it names the limit, and Try again is its one action when there is a way
 * to try again (`onTryAgain`; it may return a promise, and the button is busy until it settles). `note`
 * where a status line has said the limit already (a run card's): words to read, not said a second time.
 */
export function RunTimedOut({
  run,
  events,
  onTryAgain,
  note,
  children,
}: {
  run: Run;
  events: readonly RunEvent[];
  onTryAgain?: () => unknown;
  note?: boolean;
  children?: ReactNode;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const again = async () => {
    if (!onTryAgain || busy) return;
    setBusy(true);
    try {
      await onTryAgain();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Banner
      tone="warning"
      icon={TimerOff}
      note={note}
      data-testid="run-timed-out"
      title={timedOutWords(run, events, t)}
      actions={
        onTryAgain && (
          <Button size="sm" variant="secondary" busy={busy} busyLabel={t("ds.busy.starting")} onClick={() => void again()} data-testid="run-timed-out-again">
            <RotateCcw aria-hidden />
            {t("runs.live.try_again")}
          </Button>
        )
      }
    >
      {children ?? <p>{t("runs.live.timed_out_next")}</p>}
    </Banner>
  );
}

/**
 * How a live read is going, when it is not going well (B-shell offline A):
 * - `Reconnecting` while reads fail and are tried again: in the offline look (amber, a refresh icon
 *   turning every 2.4 s, a still WifiOff under reduced motion) when the last read reached nobody, else
 *   muted. A polite status.
 * - `Live updates paused` once the event stream dropped and the view fell back to the poll for good: the
 *   run still moves on, a read every `pollMs`. Not said when the stream was simply never served (an
 *   install that does not route it): nothing was paused there.
 *
 * `speak={false}` inside a run card, whose one status line says it (`useReadTrouble`).
 */
export function LiveReadState({
  retrying,
  offline,
  transport,
  over,
  pollMs,
  speak = true,
  onPage = false,
}: {
  retrying: boolean;
  offline: boolean;
  transport: RunTransport;
  over: boolean;
  pollMs: number;
  speak?: boolean;
  /** Drawn straight on the page (the run page), so on a plate (TOKENS.md "Page ground"); in a card it is not. */
  onPage?: boolean;
}) {
  const t = useT();
  const trouble = useReadTrouble(retrying, transport, over);
  const role = speak ? "status" : undefined;
  const plate = onPage && "oaf-plate w-fit";
  if (trouble === "reconnecting") {
    return (
      <p role={role} data-testid="run-reconnecting" data-tone={offline ? "offline" : undefined} className={cn("m-0 flex items-center gap-inline-xs text-sm", plate, offline ? "text-offline" : "text-fg-muted")}>
        <RefreshCw aria-hidden data-reconnecting className="size-icon-sm shrink-0 fb-spin-slow motion-reduce:hidden" />
        <WifiOff aria-hidden data-static-twin className="hidden size-icon-sm shrink-0 motion-reduce:inline" />
        <span>
          {t("ds.offline.reconnecting")}
          <ThinkingDots />
        </span>
      </p>
    );
  }
  if (trouble === "paused") {
    return (
      <p role={role} data-testid="run-live-paused" className={cn("m-0 flex items-center gap-inline-xs text-sm text-fg-muted", plate)}>
        <CirclePause aria-hidden className="size-icon-sm shrink-0" />
        {t("ds.offline.live_paused", { seconds: Math.max(1, Math.round(pollMs / 1000)) })}
      </p>
    );
  }
  return null;
}

/** True once the event stream was in use and failed (retrying on it): a fall back to the poll after that is a pause. */
function useStreamDropped(retrying: boolean, transport: RunTransport): boolean {
  const [dropped, setDropped] = useState(false);
  if (!dropped && retrying && transport === "stream") setDropped(true);
  return dropped;
}

/** How a live read is going when it is not going well (`LiveReadState`): reconnecting, paused, or null. */
export function useReadTrouble(retrying: boolean, transport: RunTransport, over: boolean): "reconnecting" | "paused" | null {
  const dropped = useStreamDropped(retrying, transport);
  if (retrying) return "reconnecting";
  if (!over && dropped && transport === "poll") return "paused";
  return null;
}

/** A read in trouble in words, for a status line: "Reconnecting", "Live updates paused. …". */
export function readTroubleWords(trouble: "reconnecting" | "paused" | null, pollMs: number, t: Translate): string | null {
  if (trouble === "reconnecting") return t("ds.offline.reconnecting");
  if (trouble === "paused") return t("ds.offline.live_paused", { seconds: Math.max(1, Math.round(pollMs / 1000)) });
  return null;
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
  // A gerund that goes on ("Thinking", "Using web_search", "Working on it") is followed by moving dots.
  let gerund = false;
  if (run.status === "waiting" && waitOn === "step") {
    // Waiting for one of its steps, not for a person (oaf-ui#142, A2).
    text = t("runs.live.supporting.waiting_step");
  } else if (answeredBeforeOver(run, events)) {
    // The answer is in and the badge says "Finishing": no "Thinking…" beside it (oaf-ui#144, A9).
    return null;
  } else if (run.status === "running") {
    const now = currentActivity(events);
    text = now?.kind === "tool" ? t("runs.live.using_tool", { tool: now.tool }) : now?.kind === "thinking" ? t("runs.live.thinking") : t("runs.live.supporting.running");
    gerund = true;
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
      {gerund && <ThinkingDots />}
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
 * What a screen reader hears about a run: the card's one status line (`useRunLine`). Each status
 * it reaches, once, then "Answer ready"; each new step as it arrives; Reconnecting while the reads fail.
 * Nothing else in the card is a live region, and the card is never busy.
 */
function RunLine({
  run,
  events,
  answered,
  waitOn,
  trouble,
  cancelRequested = false,
  cancelFailed = false,
}: {
  run: Run | undefined;
  events: readonly RunEvent[];
  answered: boolean;
  waitOn: WaitOn | undefined;
  trouble: string | null;
  cancelRequested?: boolean;
  cancelFailed?: boolean;
}) {
  const t = useT();
  const state = !run ? null : cancelRequested || cancelFailed ? cancelNoteWords(run, t, cancelFailed) : runStateWords(run, events, answered, waitOn, t);
  const news = useRunLine({ run, events, waitOn, trouble, state });
  return <Announce news={news} />;
}

/**
 * A run as it happens (section 4.3): status, what it is doing, the clock while it works, why it
 * failed, the answer when it comes, and the way to the full run page. `onSettled` hears the run once
 * it has ended, or the read that stopped without an ending.
 *
 * For a draft run in the agent page's Chat (slice C3c), `steps` draws the run's steps between its status
 * and its answer, and `onProgress` hears each read of the run (the diagram follows it), from the same one
 * read of the run, never a second stream.
 *
 * Feedback states: the card is the one place of the run card's look (`RunCardFrame`): the sweeping ring
 * while it works, the 20 px spinner and the word (`RunWorking`), the gerund and its dots (`RunActivity`);
 * Needs you's solid pill; Done and Failed drawn in with one ring as they arrive while the card is watching;
 * Timed out as a warning with Try again (`onTryAgain`, left out where there is no way to try again);
 * Reconnecting and Live updates paused (`LiveReadState`). Nothing else may wrap it in a ring.
 */
export function LiveRunCard({
  runId,
  pollMs = RUN_POLL_MS,
  onSettled,
  actions,
  steps,
  onProgress,
  answerLeading,
  onTryAgain,
  cancelRequested = false,
  cancelFailed = false,
}: {
  runId: string;
  pollMs?: number;
  onSettled?: (run: Run | undefined, error: ApiErrorBody | null) => void;
  actions?: ReactNode;
  steps?: (run: Run, events: readonly RunEvent[]) => ReactNode;
  onProgress?: (run: Run, events: readonly RunEvent[]) => void;
  /** Before the answer's heading: who answered (the agent's avatar, decorative). */
  answerLeading?: ReactNode;
  /** A timed-out run's Try again (the same message again, in Chat); without it the warning offers none. */
  onTryAgain?: () => unknown;
  /** Cancel run was pressed while it started (oaf-ui#99): it says Cancelling until it is over, then how it ended. */
  cancelRequested?: boolean;
  /** Cancel run was pressed but the service did not take the cancel: one line says so. */
  cancelFailed?: boolean;
}) {
  const t = useT();
  const { run, events, error, stopped, retrying, offline, transport } = useLiveRun(runId, { intervalMs: pollMs });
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
  const finishing = run !== undefined && answeredBeforeOver(run, events);
  const look = runCardLook(run, waitOn);
  const trouble = readTroubleWords(useReadTrouble(retrying, transport, over), pollMs, t);
  // An ending is drawn in (check or X, one ring) only when this card saw the run before it ended: a card
  // that opens on a run long over stays still.
  const [sawWorking, setSawWorking] = useState(false);
  if (!sawWorking && run !== undefined && !over) setSawWorking(true);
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
  const state = !run ? (
    <RunWorking status="starting" label={cancelRequested ? t("ds.busy.cancelling") : t("runs.live.starting")} />
  ) : over ? (
    <RunStatusBadge status={run.status} arrived={sawWorking} />
  ) : cancelRequested ? (
    <RunWorking status={run.status} label={t("ds.busy.cancelling")} />
  ) : look === "working" && !finishing ? (
    <RunWorking status={run.status} waitingOnStep={waitingOnStep} />
  ) : (
    <WaitAwareBadge status={run.status} waitOn={waitOn} answered={finishing} />
  );
  return (
    // Never busy: its one status line (`RunLine`) is heard as the run moves, not held to the end.
    <RunCardFrame look={look} data-testid="live-run" data-run-id={runId}>
      <div className="flex flex-wrap items-center gap-2">
        {state}
        {/* A timed-out run's warning names the limit, and a cancel asked while it started has its own line: either would be said twice. */}
        {run && run.status !== "timed_out" && !(cancelRequested && over) && <RunActivity run={run} events={events} waitOn={waitOn} />}
        {startedAt !== null && <span className="font-mono text-xs text-fg-muted tabular-nums">{t("runs.live.elapsed", { seconds })}</span>}
        {waitingSince !== null && <WaitingSince at={waitingSince} />}
        <Link href={`/runs/${encodeURIComponent(runId)}`} className="ml-auto text-sm font-medium text-accent underline-offset-4 hover:underline">
          {t("runs.live.open_run")}
        </Link>
      </div>
      {(cancelRequested || cancelFailed) && <CancelNote run={run} failed={cancelFailed} />}
      <LiveReadState retrying={retrying} offline={offline} transport={transport} over={over} pollMs={pollMs} speak={false} />
      {error && <ApiErrorMessage error={error} />}
      {run?.status === "timed_out" ? <RunTimedOut run={run} events={events} onTryAgain={onTryAgain} note /> : failure && <ApiErrorMessage error={failure} />}
      {/* A step that failed with a code: its catalogued words, right under "A step of this run failed." (oaf-ui#142, A3). */}
      {failure?.error.code === STEP_FAILED && <StepCause runId={runId} events={events} />}
      {run && steps?.(run, events)}
      <NeedsYouInCard run={run} events={events} />
      {run && <RunAnswer run={run} events={events} leading={answerLeading} />}
      {/* What the run produced, under its answer once it has ended (oaf-ui#174): the first question after a run. */}
      <RunCardFiles runId={runId} over={over} status={run?.status} pollMs={pollMs} />
      {actions}
      <RunLine run={run} events={events} answered={answered} waitOn={waitOn} trouble={trouble} cancelRequested={cancelRequested} cancelFailed={cancelFailed} />
    </RunCardFrame>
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
