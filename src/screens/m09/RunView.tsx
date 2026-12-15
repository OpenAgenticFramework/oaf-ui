// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The run page's body** (`/runs/:id`; oaf-ui#116, proposal v1 section 4.4, mockup `run.html`): what ran
 * and what came out first, the rest folded. Loaded lazily by `RunPage`, so the first load carries none of
 * it (the bundle budget, `check:bundle-size`), and its words come with it (`i18n/lazy/runPage.json`).
 *
 * 1. **Header.** The h1 is what ran: the input's text when the run was given one ("“give me today’s
 *    news”"), else the runs list's title ("Triage bot · Chat", `runTitle.tsx`). The status sits beside it.
 *    One meta line: the agent or workflow (the one link to it) · its version · who started it · when ·
 *    how long it took. Never "Run run_…": the id is in Details.
 * 2. **Actions in the header**: Continue in conversation (the primary once it is done), Try again with
 *    the same input (the primary once it failed, timed out or was cancelled), Cancel while it is active.
 * 3. **A failure once**, in the alert with its cause and Explain (oaf-ui#102: beside the run, never a
 *    modal; decision 20). What a waiting run waits on is answered here, in place (oaf-ui#108).
 * 4. **The answer**, as markdown, with Copy; the pull request it opened; and the files it kept, under the
 *    answer with a download each (oaf-ui#122; Details keeps the full list).
 * 5. **Steps**: one list of what a person would call steps (`AgentTrace`, `runSteps.ts`). A workflow run
 *    keeps its canvas there instead (`WorkflowRunView`).
 * 6. **Details**, folded: what the run is, its usage, its files and the full timeline. Open by default
 *    only for a technical reader (M15 rule 3).
 *
 * Live like Chat's run card: one `useLiveRun` read follows the run's event stream (ADR 0015), falling
 * back to polling from the same position when the stream is refused or stays down.
 */
import { ArrowLeft, ChevronRight, CircleSlash, Copy, ExternalLink, GitPullRequest, MessageCircle, MessageSquare, RotateCcw } from "lucide-react";
import { Suspense, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { newId } from "../../api/ids";
import { RUN_POLL_MS, useLiveRun } from "../../api/poll";
import { useApi } from "../../api/react";
import { isRunOver, topLevelRun, type Run, type RunEvent } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Markdown } from "../../ds/patterns/Markdown";
import { useCopy } from "../../ds/patterns/copy";
import { Page, usePageTitle } from "../../ds/patterns/Page";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { StructuredValue } from "../../ds/patterns/StructuredValue";
import { useTechnicalLevel } from "../../ds/technicalLevel";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runPageWords from "../../i18n/lazy/runPage.json";
import { lazyRoute } from "../../lazyRoute";
import { Link, navigate } from "../../shell/router";
import { useAgent } from "../m06/agents";
import { RUN_INPUT_FIELD } from "../m06/runInput";
import { ExplainButton, ExplainSidePanel, useExplainSession } from "../m15/ExplainPanel";
import { AgentTrace } from "./AgentTrace";
import { answerOf, structuredOf } from "./answer";
import { CancelRun } from "./CancelRun";
import { conversationPath, isConversationRun, pendingEventsOf, useConversationOf, useOpenAction } from "./conversationRun";
import { ranEmpty } from "./emptyOutput";
import { pullRequestOf } from "./events";
import { RunNeedsYou } from "./PendingActionInline";
import { RawTimeline } from "./RawTimeline";
import { RunAnswerFiles, RunArtifacts } from "./RunArtifacts";
import { DataNotKept, RunDetails, useStarterLabel, useWorkflowName } from "./RunDetails";
import { failureOf, RunStatusBadge } from "./runStatus";
import { relativeTime, runSourceOf } from "./runTitle";
import { shortDuration } from "./runSteps";
import { UsageTotals } from "./UsageTotals";

addCatalogue(runPageWords);

const WorkflowRunView = lazyRoute(() => import("./WorkflowRunView"));
// Where a failed run failed and why (OpenAgenticFramework#652), lazily: only a failed run needs it.
const RunFailureCause = lazyRoute(() => import("./RunFailureCause"));

/** How long the h1's excerpt of an input may be before it is cut. */
export const EXCERPT_CHARS = 120;

/** Where "Continue in conversation" goes: the agent's chat, opened on this run's thread when it has one. */
export function askAgainPath(run: Run | undefined): string {
  if (run?.definition.kind !== "agent") return "/agents";
  const agent = `/agents/${encodeURIComponent(run.definition.id)}`;
  return run.thread_id ? `${agent}?thread=${encodeURIComponent(run.thread_id)}` : agent;
}

/**
 * The text a person gave the run, on one line and cut to `EXCERPT_CHARS`: the message, or the input's one
 * text field. Null when there is none to show (no input, a form of several fields, data not kept).
 */
export function inputExcerpt(run: Pick<Run, "input"> | undefined): string | null {
  const input = run?.input;
  if (!input || typeof input !== "object") return null;
  const message = input[RUN_INPUT_FIELD];
  const texts = Object.values(input).filter((v): v is string => typeof v === "string");
  const text = typeof message === "string" ? message : Object.keys(input).length === 1 && texts.length === 1 ? texts[0] : null;
  const line = text?.replace(/\s+/g, " ").trim();
  if (!line) return null;
  return line.length > EXCERPT_CHARS ? `${line.slice(0, EXCERPT_CHARS - 1).trimEnd()}…` : line;
}

/**
 * Whether "Try again with the same input" can start the same run again: an agent's or a workflow's
 * published version, started at the top (no parent), with its input kept, and for a workflow not fired
 * by a trigger (a trigger's run is tried again from the trigger). A test of a draft is tried again from
 * the draft.
 */
export function canTryAgain(run: Run): boolean {
  const { kind, version } = run.definition;
  if (kind !== "agent" && kind !== "workflow") return false;
  if (typeof version !== "number" || run.test || run.parent_run_id || run.summary_only) return false;
  return kind === "agent" || run.trigger === null;
}

/** Starts the run again with the same definition and input, then opens the new run. */
function useTryAgain(run: Run | undefined) {
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  // One key per page: a double click starts one run.
  const key = useRef(newId());
  const start = async () => {
    if (!run) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/runs", {
        headers: { "Idempotency-Key": key.current },
        body: topLevelRun({
          definition: { kind: run.definition.kind, id: run.definition.id, version: run.definition.version },
          ...(run.input ? { input: run.input } : {}),
          test: false,
        }),
      });
      if (!data) throw refused;
      key.current = newId();
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      navigate(`/runs/${encodeURIComponent(data.id)}`);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, start };
}

/** What ran, by name: the agent's or workflow's, or the neutral words for its kind. */
function useRanName(run: Run | undefined): string | undefined {
  const t = useT();
  const kind = run?.definition.kind;
  const agent = useAgent(kind === "agent" ? run!.definition.id : null).data?.name;
  const workflow = useWorkflowName(kind === "workflow" ? run!.definition.id : null);
  if (!run || !kind) return undefined;
  if (kind === "agent") return agent ?? t("runs.list.untitled.agent");
  if (kind === "workflow") return workflow ?? t("runs.list.untitled.workflow");
  return t(`runs.details.kind.${kind}`);
}

/** The h1's words: the input's text in quotes, else "<what ran> · <how it started>". */
function useHeading(run: Run | undefined, name: string | undefined): string | undefined {
  const t = useT();
  if (!run) return undefined;
  const excerpt = inputExcerpt(run);
  if (excerpt !== null) return t("run_page.quoted", { text: excerpt });
  return t("run_page.untitled", { name, source: t(`runs.list.source.${runSourceOf({ ...run, trigger_id: run.trigger?.id ?? null })}`) });
}

function MetaLine({ run, name }: { run: Run; name: string | undefined }) {
  const t = useT();
  const { i18n } = useTranslation();
  const starter = useStarterLabel(run);
  const { kind, id, version } = run.definition;
  const href = kind === "agent" ? `/agents/${encodeURIComponent(id)}` : kind === "workflow" ? `/workflows/${encodeURIComponent(id)}` : null;
  const full = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "medium" });
  const items: ReactNode[] = [];
  items.push(
    href ? (
      <Link key="what" href={href} data-testid={kind === "agent" ? "run-agent-link" : "run-workflow-link"} className="font-medium text-fg underline-offset-4 hover:text-accent hover:underline">
        {name}
      </Link>
    ) : (
      <span key="what">{name}</span>
    ),
  );
  if (kind === "agent" || kind === "workflow") {
    items.push(
      <span key="version" data-testid="run-version">
        {run.test ? t("run_page.meta.test") : typeof version === "number" ? t("run_page.meta.version", { version }) : t("run_page.meta.draft")}
      </span>,
    );
  }
  if (starter) items.push(<span key="who" data-testid="run-starter">{starter}</span>);
  if (run.started_at)
    items.push(
      <time key="when" dateTime={run.started_at} title={full.format(new Date(run.started_at))}>
        {relativeTime(run.started_at, i18n.language)}
      </time>,
    );
  if (run.started_at && run.ended_at)
    items.push(
      <span key="took" data-testid="run-took" className="tabular-nums">
        {shortDuration(Date.parse(run.ended_at) - Date.parse(run.started_at), i18n.language)}
      </span>,
    );
  return (
    <p aria-label={t("run_page.meta.label")} data-testid="run-meta" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-muted">
      {items.map((item, n) => (
        <span key={n} className="inline-flex items-center gap-2">
          {n > 0 && <span aria-hidden>·</span>}
          {item}
        </span>
      ))}
    </p>
  );
}

function HeaderActions({ run, tryAgain }: { run: Run; tryAgain: ReturnType<typeof useTryAgain> }) {
  const t = useT();
  // Cancel stays mounted after the run ends: an open confirmation then says the run has ended instead of
  // vanishing under the person's cursor (`CancelRun` hides its own button once the run is over).
  if (!isRunOver(run)) return <CancelRun run={run} />;
  const done = run.status === "succeeded";
  const again = canTryAgain(run);
  const conversation = run.definition.kind === "agent";
  const tryButton = again && (
    <Button key="again" variant={done ? "secondary" : "primary"} data-variant={done ? "secondary" : "primary"} disabled={tryAgain.busy} onClick={() => void tryAgain.start()} data-testid="run-try-again">
      <RotateCcw aria-hidden />
      {tryAgain.busy ? t("run_page.actions.starting") : done ? t("run_page.actions.try_again") : t("run_page.actions.try_again_same")}
    </Button>
  );
  const continueButton = conversation && (
    <Button key="continue" asChild variant={done ? "primary" : "secondary"} data-variant={done ? "primary" : "secondary"}>
      <Link href={askAgainPath(run)} data-testid="run-continue">
        <MessageSquare aria-hidden />
        {t("run_page.actions.continue")}
      </Link>
    </Button>
  );
  // The primary goes last, at the end of the row, as in the mockup.
  return (
    <>
      <CancelRun run={run} />
      {done ? [tryButton, continueButton] : [continueButton, tryButton]}
    </>
  );
}

/**
 * What a waiting run waits on (OpenAgenticFramework#594): an open pending action, **answered here**
 * (oaf-ui#108: Approve / Reject, the form, or the connection, as in Chat's run card); or, for an assistant
 * run with none, the conversation waiting for the person's next message, linked to where it is carried
 * on. Nothing for any other run, or before the pending-action answer is in. The answer given here stays
 * in view while the run goes on.
 */
function WaitingOn({ run, openAction, seen }: { run: Run; openAction: string | null | undefined; seen: number }) {
  const t = useT();
  const idle = isConversationRun(run) && run.status === "waiting" && openAction === null;
  const conversation = useConversationOf(run, idle);
  const [asked, setAsked] = useState(false);
  if (typeof openAction === "string" && run.status === "waiting" && !asked) setAsked(true);
  if (asked && !idle)
    return (
      <div data-testid="run-waiting-on" data-waiting-on="person" className="grid gap-2">
        <RunNeedsYou runId={run.id} status={run.status} seen={seen} />
      </div>
    );
  if (!idle) return null;
  const path = conversation ? conversationPath(conversation) : null;
  const paused = run.status_reason === "paused";
  return (
    <p data-testid="run-waiting-on" data-waiting-on="conversation" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg">
      <MessageCircle aria-hidden className="size-4 text-fg-muted" />
      {/* "your" only once the conversation is found among the person's own; somebody else's waits
          for *their* next message, and the screen should not claim otherwise. */}
      {t(paused ? (conversation ? "runs.conversation.paused_yours" : "runs.conversation.paused") : conversation ? "runs.conversation.waiting_yours" : "runs.conversation.waiting")}
      {path !== null && (
        <Link href={path} data-testid="run-conversation-link" className="font-medium text-accent underline-offset-4 hover:underline">
          {t("runs.conversation.open")}
        </Link>
      )}
    </p>
  );
}

function CopyButton({ text }: { text: string }) {
  const t = useT();
  const [copied, copy] = useCopy();
  return (
    <Button variant="ghost" size="sm" className="ms-auto" onClick={() => void copy(text)} aria-label={t("run_page.answer.copy_label")} data-testid="run-answer-copy">
      <Copy aria-hidden />
      <span aria-live="polite">{copied ? t("run_page.answer.copied") : t("run_page.answer.copy")}</span>
    </Button>
  );
}

/**
 * The answer, then what came with it: the pull request and the files. A run that kept files and gave no
 * answer still shows its files here, under their own h2, since they are what it made.
 */
function AnswerSection({ run, events, stopped, pollMs, onShowAllFiles }: { run: Run | undefined; events: RunEvent[]; stopped: boolean; pollMs: number; onShowAllFiles: () => void }) {
  const t = useT();
  const id = useId();
  const answer = answerOf(run, events);
  const empty = run !== undefined && stopped && ranEmpty(run);
  const structured = answer === null && !empty ? structuredOf(run, events) : undefined;
  const pullRequest = pullRequestOf(run, events);
  const files = (level: 2 | 3) => run && <RunAnswerFiles runId={run.id} over={isRunOver(run)} status={run.status} pollMs={pollMs} level={level} onShowAll={onShowAllFiles} />;
  if (answer === null && pullRequest === null && structured === undefined) {
    return (
      <>
        {!empty && stopped && run?.status === "succeeded" && <p className="text-sm text-fg-muted">{t("runs.run.no_answer")}</p>}
        {files(2)}
      </>
    );
  }
  const copyText = answer ?? (structured !== undefined ? JSON.stringify(structured, null, 2) : (pullRequest?.url ?? ""));
  return (
    <section aria-labelledby={`${id}-answer`} data-testid="run-answer" className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={`${id}-answer`} className="text-lg font-semibold text-fg">
          {t("runs.run.answer")}
        </h2>
        {copyText !== "" && <CopyButton text={copyText} />}
      </div>
      {answer !== null && <Markdown source={answer} testId="run-answer-markdown" />}
      {structured !== undefined && <StructuredValue value={structured} label={t("runs.run.answer")} />}
      {pullRequest !== null && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {/* The address passed `safeHttpUrl`; `noopener noreferrer` keeps the forge's page from
              reaching back into this one or learning the run's address. */}
          <a href={pullRequest.url} target="_blank" rel="noopener noreferrer" data-testid="run-pull-request" className="inline-flex w-fit items-center gap-1.5 font-medium text-accent underline underline-offset-4">
            <GitPullRequest aria-hidden className="size-4" />
            {pullRequest.number !== null ? t("runs.run.pull_request", { number: pullRequest.number }) : t("runs.run.pull_request_unnumbered")}
            <ExternalLink aria-hidden className="size-3.5" />
          </a>
          {pullRequest.branch !== null && <span className="font-mono text-xs break-all text-fg-muted">{t("runs.run.pull_request_branch", { branch: pullRequest.branch })}</span>}
        </p>
      )}
      {files(3)}
    </section>
  );
}

/** A disclosure: a `<details>` with the chevron the design system's disclosures use. */
export function Disclosure({ summary, open, children, testId, level = 2, id }: { summary: string; open: boolean; children: ReactNode; testId?: string; level?: 2 | 3; id?: string }) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <details id={id} open={open || undefined} data-testid={testId} className="group/disclosure grid gap-3 border-t border-border pt-2">
      <summary className="flex min-h-target w-fit cursor-pointer list-none items-center gap-2 rounded-md pe-2 select-none hover:text-fg [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted transition-transform group-open/disclosure:rotate-90 motion-reduce:transition-none" />
        <Heading className="text-sm font-medium text-fg">{summary}</Heading>
      </summary>
      <div className="grid gap-5 ps-6 pb-2">{children}</div>
    </details>
  );
}

export default function RunView({ runId, pollMs = RUN_POLL_MS }: { runId: string; pollMs?: number }) {
  const t = useT();
  const technical = useTechnicalLevel() === "technical";
  // `pollMs` is the harness's seam: a browser check and a unit test should exercise this screen's own
  // polling rather than a copy of it, and neither can wait a second a tick.
  const { run, events, error, stopped, retrying } = useLiveRun(runId, { intervalMs: pollMs });
  const failure = run ? failureOf(run, events) : null;
  const empty = run !== undefined && stopped && ranEmpty(run);
  // A waiting run's open pending action, asked of the service whenever the status changes: it is what
  // tells a conversation between messages from a run waiting on a person (OpenAgenticFramework#594).
  const actionEvents = pendingEventsOf(events);
  const openAction = useOpenAction(runId, run?.status ?? "queued", run?.status === "waiting", actionEvents);
  const idleConversation = run !== undefined && isConversationRun(run) && run.status === "waiting" && openAction === null;
  const [explain, explainButton] = useExplain(runId);
  const tryAgain = useTryAgain(run);
  const name = useRanName(run);
  const heading = useHeading(run, name);
  // The document title is the h1 as a screen reader hears it, "Run: “give me today’s news”".
  usePageTitle(heading !== undefined ? `${t("run_page.heading_prefix")}${heading}` : error ? `${t("run_page.heading_prefix")}${t("run_page.unread", { id: runId })}` : undefined);
  const workflow = run?.definition.kind === "workflow";
  const detailsId = `run-details-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  // "More files in Details": open Details and take the person to its files.
  const showAllFiles = () => {
    const disclosure = document.getElementById(detailsId);
    if (disclosure instanceof HTMLDetailsElement) disclosure.open = true;
    const heading = document.getElementById(`${detailsId}-files`);
    heading?.scrollIntoView({ block: "start" });
    heading?.focus();
  };

  const details = (timeline: ReactNode) =>
    run && (
      <Disclosure id={detailsId} summary={t("run_page.details.title")} open={technical} testId="run-details">
        <RunDetails run={run} events={events} />
        {run.definition.kind === "agent" && <UsageTotals runId={runId} events={events} over={isRunOver(run)} pollMs={pollMs} />}
        <RunArtifacts runId={runId} over={isRunOver(run)} status={run.status} pollMs={pollMs} sectionId={`${detailsId}-files`} />
        <details open={technical || undefined} data-testid="run-timeline" className="group/timeline grid gap-2">
          <summary className="flex min-h-target w-fit cursor-pointer list-none items-center gap-2 rounded-md text-sm font-semibold text-fg select-none [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted transition-transform group-open/timeline:rotate-90 motion-reduce:transition-none" />
            {t("run_page.details.timeline")}
          </summary>
          {timeline}
        </details>
      </Disclosure>
    );

  return (
    <Page width={workflow ? "list" : "content"} className="oaf-explain-beside gap-6">
      <header className="grid gap-2">
        <Link href="/runs" className="inline-flex w-fit items-center gap-1 text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline">
          <ArrowLeft aria-hidden className="size-4" />
          {t("run_page.back")}
        </Link>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <div className="grid min-w-0 flex-1 basis-64 gap-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="min-w-0 text-2xl font-semibold wrap-anywhere text-fg" data-testid="run-heading">
                <span className="sr-only">{t("run_page.heading_prefix")}</span>
                {/* A run that cannot be read is named by the only thing known about it, its id. */}
                {heading ?? (error ? t("run_page.unread", { id: runId }) : t("run_page.loading"))}
              </h1>
              {run && (
                <span data-testid="run-status" data-run-status={run.status} data-conversation={idleConversation ? "idle" : undefined} className="flex items-center gap-2">
                  {idleConversation ? <StatusBadge state="waiting" icon={MessageCircle} label={t("runs.conversation.badge")} /> : <RunStatusBadge status={run.status} />}
                  {empty && (
                    <span data-testid="run-empty-output">
                      <StatusBadge state="skipped" icon={CircleSlash} label={t("runs.run.empty_output")} />
                    </span>
                  )}
                </span>
              )}
            </div>
            {run && <MetaLine run={run} name={name} />}
          </div>
          {run && (
            <div className="flex flex-wrap items-center gap-2" data-testid="run-actions">
              <HeaderActions run={run} tryAgain={tryAgain} />
            </div>
          )}
        </div>
        {tryAgain.error && <ApiErrorMessage error={tryAgain.error} />}
      </header>

      {retrying && (
        <p role="status" data-testid="run-reconnecting" className="text-sm text-fg-muted">
          {t("runs.run.reconnecting")}
        </p>
      )}
      {/* The read's own refusal (the run is not there, the cursor was rejected) before anything else. */}
      {error && <ApiErrorMessage error={error} />}
      {/* The failure, once: its cause, and Explain (oaf-ui#21) beside the run. */}
      {failure && (
        <ApiErrorMessage error={failure}>
          <Suspense fallback={null}>
            <RunFailureCause events={events} />
          </Suspense>
          {run?.status === "failed" && (
            <div className="pt-1">
              <ExplainButton ref={explainButton} onOpen={explain.open} expanded={explain.openedAt !== null} controls={explain.id} />
            </div>
          )}
        </ApiErrorMessage>
      )}
      {run && <WaitingOn run={run} openAction={openAction} seen={actionEvents} />}

      {run && <DataNotKept run={run} />}
      <AnswerSection run={run} events={events} stopped={stopped} pollMs={pollMs} onShowAllFiles={showAllFiles} />

      {run && !workflow && <AgentTrace run={run} events={events} pollMs={pollMs} conversationIdle={idleConversation} />}
      {run && !workflow && details(<RawTimeline run={run} events={events} error={error !== null} />)}

      {run && workflow && (
        <Suspense fallback={<p className="text-sm text-fg-muted">{t("shell.loading")}</p>}>
          <WorkflowRunView run={run} events={events} pollMs={pollMs} details={details} />
        </Suspense>
      )}

      {/* Fixed beside the page, out of its flow; the page ends at the panel's edge while it is open. */}
      {run?.status === "failed" && explain.openedAt !== null && (
        <Suspense fallback={null}>
          <ExplainSidePanel session={explain.session} id={explain.id} openedAt={explain.openedAt} onClose={explain.close} />
        </Suspense>
      )}
    </Page>
  );
}

/**
 * The run's Explain: open from the moment Explain is pressed (`openedAt`, new on each press, so pressing it
 * again moves focus into the panel) until it is closed, when focus goes back to the button. Another run
 * (the address changed) starts closed, with its own conversation.
 */
function useExplain(runId: string) {
  const id = `oaf-explain-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const session = useExplainSession("run", runId);
  const button = useRef<HTMLButtonElement>(null);
  const [opened, setOpened] = useState<{ runId: string; at: number } | null>(null);
  const [closed, setClosed] = useState(0);
  useEffect(() => {
    if (closed > 0) button.current?.focus();
  }, [closed]);
  const state = {
    id,
    session,
    openedAt: opened?.runId === runId ? opened.at : null,
    open: () => setOpened({ runId, at: Date.now() }),
    close: () => {
      setOpened(null);
      setClosed((n) => n + 1);
    },
  };
  return [state, button] as const;
}
