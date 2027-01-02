// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The run page's body** (`/runs/:id`; oaf-ui#116, proposal v1 section 4.4, mockup `run.html`): what ran
 * and what came out first, the rest folded. Loaded lazily by `RunPage`, so the first load carries none of
 * it (the bundle budget, `check:bundle-size`), and its words come with it (`i18n/lazy/runPage.json`).
 *
 * 1. **Header.** The h1 is what ran, by the name the runs list gives its row ("Triage bot", `useRunName`); the
 *    input's text, when the run was given one, stands under it in quotes ("“give me today’s news”"). The status
 *    sits beside the h1. One meta line: the agent or workflow (the one link to it) · its version · who started it · when ·
 *    how long it took (the ds `MetaLine`: a wrapped line never starts with a "·"). Never "Run run_…": the id is in Details.
 * 2. **Actions in the header**: Continue in conversation (the primary once it is done), Try again with
 *    the same input (the primary once it failed, timed out or was cancelled), Cancel while it is active.
 *    Above the title, one way back and a path, "← Runs › what ran" (run-8), and a secondary action opens the run
 *    where it is drawn ("Open on the canvas" for a workflow, "Show on the diagram" for an agent; `?tab=runs&run=`),
 *    in a More (…) menu on a phone. Both only for what the person may open (`readable.ts`).
 * 3. **A failure once**, as the two-layer error on one line (`ApiErrorBanner compact`, proposal §4.6, oaf-ui#129,
 *    wave 2 run-1): the message by its code in bold, the next step and the run's own words after it; Explain
 *    (oaf-ui#102: beside the run, never a modal; decision 20) and Copy report as its actions; the step it failed at
 *    and the cause's code behind "Details". What a waiting run waits on is answered here, in
 *    place (oaf-ui#108).
 * 4. **The workbench** (runs step 2, mockup ph3, `RunWorkbench`): each component of the run in one place.
 *    A workflow run (`WorkflowRunView`): its diagram, and the right panel "This run" (Summary or the chosen step,
 *    Timeline, Logs). An agent run (`AgentRunView`): the answer once at the top, as markdown with Copy, the pull
 *    request it opened and the files it kept under it (oaf-ui#122), then the trace (`AgentTrace`); the right panel
 *    with Summary or the chosen step, and Events. The run summary holds what no other place shows: usage, every file, the run's id.
 *
 * Live like Chat's run card: one `useLiveRun` read follows the run's event stream (ADR 0015), falling
 * back to polling from the same position when the stream is refused or stays down.
 */
import { ArrowLeft, ChevronRight, CircleSlash, Ellipsis, Copy, ExternalLink, GitPullRequest, Globe, MessageCircle, MessageSquare, Network, RotateCcw, Workflow } from "lucide-react";
import { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { newId } from "../../api/ids";
import { RUN_POLL_MS, useLiveRun } from "../../api/poll";
import { useApi } from "../../api/react";
import { isRunOver, topLevelRun, type Run, type RunEvent } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "../../ds/components/menu";
import { ACTION_LINK, ActionLink } from "../../ds/patterns/ActionLink";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Loading, LOADING_DELAY_MS, RouteFallback, Skeleton, useElapsed } from "../../ds/patterns/Loading";
import { Markdown } from "../../ds/patterns/Markdown";
import { useCopy } from "../../ds/patterns/copy";
import { Page, usePageTitle } from "../../ds/patterns/Page";
import { MetaLine } from "../../ds/patterns/MetaLine";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { StructuredValue } from "../../ds/patterns/StructuredValue";
import { AgentRobotAvatar } from "../../ds/avatar";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runPageWords from "../../i18n/lazy/runPage.json";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { lazyRoute } from "../../lazyRoute";
import { Link, navigate } from "../../shell/router";
import { ExplainButton, ExplainSidePanel, useExplainSession } from "../m15/ExplainPanel";
import { DefinitionUnavailable, isUnavailable } from "../shared/DefinitionUnavailable";
import { AgentRunView } from "./AgentRunView";
import { ANSWER_HEADING, RunHeaderSlotsContext } from "./RunIoRows";
import { answerOf, structuredOf } from "./answer";
import { CancelRun } from "./CancelRun";
import { asksAPerson, conversationPath, isConversationRun, pendingEventsOf, useConversationOf, useOpenAction, useWaitOn, WaitAwareBadge } from "./conversationRun";
import { ranEmpty } from "./emptyOutput";
import { pullRequestOf } from "./events";
import { RunNeedsYou } from "./PendingActionInline";
import { runOnDiagramPath } from "./PendingActionShared";
import { RunAnswerFiles, RunArtifacts, useKeptFileCount } from "./RunArtifacts";
import { DataNotKept, RunDetails, useStarterLabel } from "./RunDetails";
import { useRunSelection } from "./runSelection";
import { useStepAsk } from "./stepAsk";
import { usePaneKeys } from "./RunWorkbench";
import { CauseWords, ShowInTimeline } from "./CauseWords";
import { failureCause } from "./failureCause";
import { LiveReadState, RunTimedOut } from "./LiveRun";
import { mayOpen, readablePicture, readableSeed, useReadable } from "./readable";
import { failureOf, ownWordsOf } from "./runStatus";
import { relativeTime, useRunName, useRunHeading } from "./runTitle";
import { useStepReveal } from "./stepReveal";
import { finishingOf, shortDuration } from "./runSteps";
import { UsageTotals } from "./UsageTotals";
import { useParentStep, type ParentStep } from "./parentStep";
import { runsListHref } from "./runsFilters";
import "./runHeader.css";

addCatalogue(runPageWords);
addCatalogue(runsScreenWords);

const WorkflowRunView = lazyRoute(() => import("./WorkflowRunView"));
// Where a failed run failed and why (OpenAgenticFramework#652), lazily: only a failed run needs it.
const RunFailureCause = lazyRoute(() => import("./RunFailureCause"));

/** Where "Continue in conversation" goes: the agent's chat, opened on this run's thread when it has one. */
export function askAgainPath(run: Run | undefined): string {
  if (run?.definition.kind !== "agent") return "/agents";
  const agent = `/agents/${encodeURIComponent(run.definition.id)}`;
  return run.thread_id ? `${agent}?thread=${encodeURIComponent(run.thread_id)}` : agent;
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
    if (!run || busy) return;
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

/**
 * Where a run's agent or workflow lives. `meta` is the meta line's link, as it has always been: shown
 * unless the lists say the person may not open it (so also when the lists could not be read). `back` and
 * `diagram` are the new links (the back link and the header action, `?tab=runs&run=`): only on a known
 * yes, never a guess, so nothing is offered that the page would then refuse (oaf-ui#142, A8). All are null
 * for a run of anything else.
 */
function useDefinitionLinks(run: Run | undefined): { meta: string | null; back: string | null; diagram: string | null } {
  const readable = useReadable();
  if (!run) return { meta: null, back: null, diagram: null };
  const { kind, id } = run.definition;
  const page = kind === "agent" ? `/agents/${encodeURIComponent(id)}` : kind === "workflow" ? `/workflows/${encodeURIComponent(id)}` : null;
  const known = readable != null && mayOpen(readable, run.definition) === true;
  return {
    meta: mayOpen(readable, run.definition) === true ? page : null,
    back: known ? page : null,
    diagram: known ? runOnDiagramPath(run) : null,
  };
}

/**
 * While the run is read (F-022, loading A): nothing for 300 ms, then "Loading the run" with the activity
 * spinner (a polite status) and a placeholder for the meta line. The page says `aria-busy` meanwhile.
 */
function RunLoading() {
  const t = useT();
  return <Loading data-testid="run-loading" thing={t("run_page.loading_thing")} skeleton={<Skeleton className="h-4 w-2/3" />} />;
}

/** The heading's placeholder, after the same 300 ms as the rest of the loading look, so a fast read never flashes it. */
function HeadingSkeleton() {
  const shown = useElapsed(LOADING_DELAY_MS);
  return shown ? <Skeleton className="h-8 w-80 max-w-full" /> : null;
}

function RunMeta({ run, name, fromStep }: { run: Run; name: string | undefined; fromStep: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const starter = useStarterLabel(run);
  const { kind, version } = run.definition;
  const href = useDefinitionLinks(run).meta;
  // The robot's seed and the uploaded picture, from the readable list the page already reads for the name.
  const readable = useReadable();
  const seed = readableSeed(readable, run.definition.id);
  const picture = readablePicture(readable, run.definition.id);
  const items: ReactNode[] = [];
  // An agent's run: the agent's avatar (decorative) before its name, on the meta line's own 20 px.
  const avatar = kind === "agent" ? <AgentRobotAvatar agentId={run.definition.id} robotSeed={seed} pictureFileId={picture} pending={readable === undefined} size={20} className="me-inline-xs align-bottom" /> : null;
  items.push(
    href ? (
      // eslint-disable-next-line oaf/control-target -- a name inside the meta line, read as words of that line (MetaLine)
      <Link key="what" href={href} data-testid={kind === "agent" ? "run-agent-link" : "run-workflow-link"} className="font-medium text-fg underline-offset-4 hover:text-accent hover:underline">
        {avatar}
        {name}
      </Link>
    ) : (
      <span key="what">
        {avatar}
        {name}
      </span>
    ),
  );
  if (kind === "agent" || kind === "workflow") {
    items.push(
      <span key="version" data-testid="run-version">
        {run.test ? t("run_page.meta.test") : typeof version === "number" ? t("run_page.meta.version", { version }) : t("run_page.meta.draft")}
      </span>,
    );
  }
  // Started by a workflow step: "Back to step" says it, with the way there (one place, the user's decision 2).
  if (starter && !fromStep) items.push(<span key="who" data-testid="run-starter">{starter}</span>);
  if (run.started_at)
    items.push(
      // How long ago; the exact start is said once, in the run summary (review #279, one place).
      <time key="when" dateTime={run.started_at}>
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
    <MetaLine aria-label={t("run_page.meta.label")} data-testid="run-meta" className="text-sm text-fg-muted">
      {items.map((item, n) => (
        <span key={n}>{item}</span>
      ))}
    </MetaLine>
  );
}

/**
 * The way from the run to where it is drawn: a workflow run on its workflow's canvas, an agent run on the
 * agent's diagram. Always the secondary: the run's own next step is the primary. Only a link, so nothing
 * opens in a modal (decision 20).
 */
function OnDiagramLink({ run }: { run: Run }) {
  const t = useT();
  const href = useDefinitionLinks(run).diagram;
  if (href === null) return null;
  const workflow = run.definition.kind === "workflow";
  // Never the primary. On a phone it is in More (…), beside the primary (`MoreActions`).
  return (
    <Button asChild variant="secondary" className="max-sm:hidden">
      <Link href={href} data-testid="run-open-diagram">
        {workflow ? <Workflow aria-hidden /> : <Network aria-hidden />}
        {t(workflow ? "run_page.actions.open_canvas" : "run_page.actions.show_diagram")}
      </Link>
    </Button>
  );
}

/**
 * On a phone, the header's secondary action ("Open on the canvas", "Show on the diagram") in a More (…) menu beside
 * the primary, so the primary keeps the row (wave 2 `run.html`, phone).
 */
function MoreActions({ run }: { run: Run }) {
  const t = useT();
  const href = useDefinitionLinks(run).diagram;
  if (href === null) return null;
  const workflow = run.definition.kind === "workflow";
  const words = t(workflow ? "run_page.actions.open_canvas" : "run_page.actions.show_diagram");
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="secondary" size="icon" className="sm:hidden" aria-label={`${t("run_page.actions.more")}: ${words}`} data-testid="run-more">
          <Ellipsis aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuItem onSelect={() => navigate(href)} data-testid="run-more-diagram">
          {workflow ? <Workflow aria-hidden /> : <Network aria-hidden />}
          {words}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

/**
 * Whether More (…) would be the only action on a phone (an ended run with no Try again and no conversation): it then
 * sits at the end of the way-back row, as a navigation bar's trailing button, rather than alone on a row of its own.
 */
function moreAlone(run: Run): boolean {
  return isRunOver(run) && !canTryAgain(run) && run.definition.kind !== "agent";
}

function HeaderActions({ run, tryAgain, finishing }: { run: Run; tryAgain: ReturnType<typeof useTryAgain>; finishing: boolean }) {
  const t = useT();
  // Cancel stays mounted after the run ends, and while it is finishing: an open confirmation then says the run has
  // ended instead of vanishing under the person's cursor. `CancelRun` hides its own button once the run is over or
  // finishing, so the button goes while the badge says Finishing and the dialog stays (oaf-ui#144, A9).
  if (!isRunOver(run))
    return (
      <>
        <OnDiagramLink run={run} />
        <CancelRun run={run} finishing={finishing} />
        <MoreActions run={run} />
      </>
    );
  const done = run.status === "succeeded";
  const again = canTryAgain(run);
  const conversation = run.definition.kind === "agent";
  // A run a limit stopped: nothing broke, so its main action is plainly "Try again" (approved 8).
  const tryButton = again && (
    <Button
      key="again"
      variant={done ? "secondary" : "primary"}
      busy={tryAgain.busy}
      busyLabel={t("ds.busy.starting")}
      onClick={() => void tryAgain.start()}
      data-testid="run-try-again"
    >
      <RotateCcw aria-hidden />
      {done || run.status === "timed_out" ? t("run_page.actions.try_again") : t("run_page.actions.try_again_same")}
    </Button>
  );
  // Grows with its label when the words wrap (200 % text on a 320 px phone), never under its usual height at the default size (oaf-ui#420).
  const continueButton = conversation && (
    <Button key="continue" asChild variant={done ? "primary" : "secondary"} className="h-auto min-h-control-md py-1.5 text-center">
      <Link href={askAgainPath(run)} data-testid="run-continue">
        <MessageSquare aria-hidden data-drop-icon="" />
        {t("run_page.actions.continue")}
      </Link>
    </Button>
  );
  // The primary goes last, at the end of the row, as in the mockup.
  return (
    <>
      <OnDiagramLink run={run} />
      <CancelRun run={run} />
      {done ? [tryButton, continueButton] : [continueButton, tryButton]}
      {!moreAlone(run) && <MoreActions run={run} />}
    </>
  );
}

/**
 * "Asked by the step triage. Open the step": which step of a workflow holds the request answered below, and a way
 * to it in the diagram's panel, in place (the same selection as a click on the node).
 */
function StepAsks({ nodeId, onOpen }: { nodeId: string; onOpen(nodeId: string): void }) {
  const t = useT();
  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    // A new tab or window keeps the address; only a plain click opens it in place, as a click on its node does
    // (`WorkflowRunView`'s `openStep`: focus goes to the step's panel).
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onOpen(nodeId);
  };
  return (
    <p data-testid="run-step-asks" data-step={nodeId} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg">
      {t("run_page.step_asks.line", { step: nodeId })}
      {/* Named for the step it opens, so a list of the page's links says which (CONTRIBUTING-SCREENS: unique names). */}
      <a href={`?step=${encodeURIComponent(nodeId)}`} onClick={open} aria-label={t("run_page.step_asks.open_named", { step: nodeId })} className={cn(ACTION_LINK, "font-medium")}>
        {t("run_page.step_asks.open")}
      </a>
    </p>
  );
}

/**
 * What a waiting run waits on (OpenAgenticFramework#594): an open pending action, **answered here**
 * (oaf-ui#108: Approve / Reject, the form, or the connection, as in Chat's run card); or, for an assistant
 * run with none, the conversation waiting for the person's next message, linked to where it is carried
 * on. Nothing for any other run, or before the pending-action answer is in. The answer given here stays
 * in view while the run goes on.
 */
function WaitingOn({ run, events, openAction, seen, onOpenStep }: { run: Run; events: readonly RunEvent[]; openAction: string | null | undefined; seen: number; onOpenStep(nodeId: string): void }) {
  const t = useT();
  // A workflow's agent step asking on its own run: the panel names the step (oaf-ui#157 review), as the diagram marks it.
  const stepAsk = useStepAsk(run, events);
  const idle = isConversationRun(run) && run.status === "waiting" && openAction === null;
  const conversation = useConversationOf(run, idle);
  const [asked, setAsked] = useState(false);
  if (typeof openAction === "string" && asksAPerson(run.status, seen) && !asked) setAsked(true);
  if (asked && !idle)
    return (
      <div data-testid="run-waiting-on" data-waiting-on="person" className="oaf-plate grid gap-2">
        {/* An h2 right under the page's h1 (oaf-ui#157 review: never h1 to h3). The step that asks is said right under
            the request's subject, so a jump to that heading reads it next (#416 P3-2). */}
        <RunNeedsYou
          runId={run.id}
          status={run.status}
          seen={seen}
          steps={!isConversationRun(run)}
          level={2}
          lead={stepAsk ? { actionId: stepAsk.actionId, node: <StepAsks nodeId={stepAsk.nodeId} onOpen={onOpenStep} /> } : undefined}
        />
      </div>
    );
  if (!idle) return null;
  const path = conversation ? conversationPath(conversation) : null;
  const paused = run.status_reason === "paused";
  return (
    <p data-testid="run-waiting-on" data-waiting-on="conversation" className="oaf-plate flex w-fit flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg">
      <MessageCircle aria-hidden className="size-4 text-fg-muted" />
      {/* "your" only once the conversation is found among the person's own; somebody else's waits
          for *their* next message, and the screen should not claim otherwise. */}
      {t(paused ? (conversation ? "runs.conversation.paused_yours" : "runs.conversation.paused") : conversation ? "runs.conversation.waiting_yours" : "runs.conversation.waiting")}
      {path !== null && (
        <ActionLink href={path} data-testid="run-conversation-link" className="font-medium">
          {t("runs.conversation.open")}
        </ActionLink>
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
 * Whether the main pane shows an answer under its "Answer" heading (`AnswerSection`): a text, a pull request or
 * structured data. The header's Result row says "Answered" and links there only then, so it never contradicts the
 * page (an assistant run that answered and then timed out, a run whose output was empty).
 */
function answerShown(run: Run | undefined, events: RunEvent[], stopped: boolean): boolean {
  const empty = run !== undefined && stopped && ranEmpty(run);
  return answerOf(run, events) !== null || pullRequestOf(run, events) !== null || (!empty && structuredOf(run, events) !== undefined);
}

/**
 * The answer, then what came with it: the pull request and the files. A run that kept files and gave no
 * answer still shows its files here, under their own h2, since they are what it made.
 */
/** The workflow step that started an agent run, named for its links. */
type StepLink = ParentStep & { workflowName: string };

function AnswerSection({ run, events, stopped, pollMs, onShowAllFiles, step }: { run: Run | undefined; events: RunEvent[]; stopped: boolean; pollMs: number; onShowAllFiles: () => void; step: StepLink | null }) {
  const t = useT();
  const answer = answerOf(run, events);
  const empty = run !== undefined && stopped && ranEmpty(run);
  const structured = answer === null && !empty ? structuredOf(run, events) : undefined;
  const pullRequest = pullRequestOf(run, events);
  const files = (level: 2 | 3) => run && <RunAnswerFiles runId={run.id} over={isRunOver(run)} pollMs={pollMs} level={level} onShowAll={onShowAllFiles} />;
  // A run that kept files made something: "ended without an answer" would say otherwise (oaf-ui#142, A10).
  const keptFiles = useKeptFileCount(run?.id ?? null, run !== undefined && isRunOver(run), pollMs);
  // Who answered: an agent's run puts its avatar before the heading, as Chat does before each answer.
  const readable = useReadable();
  const seed = readableSeed(readable, run?.definition.id ?? "");
  const picture = readablePicture(readable, run?.definition.id ?? "");
  if (answer === null && pullRequest === null && structured === undefined) {
    return (
      <>
        {!empty && stopped && run?.status === "succeeded" && keptFiles === 0 && <p className="text-sm text-fg-muted">{t("runs.run.no_answer")}</p>}
        {files(2)}
      </>
    );
  }
  const copyText = answer ?? (structured !== undefined ? JSON.stringify(structured, null, 2) : (pullRequest?.url ?? ""));
  return (
    <section aria-labelledby={ANSWER_HEADING} data-testid="run-answer" className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {run?.definition.kind === "agent" && <AgentRobotAvatar agentId={run.definition.id} robotSeed={seed} pictureFileId={picture} pending={readable === undefined} size={20} />}
        <h2 id={ANSWER_HEADING} tabIndex={-1} className="scroll-mt-16 text-lg font-semibold text-fg">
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
          <a href={pullRequest.url} target="_blank" rel="noopener noreferrer" data-testid="run-pull-request" className={cn(ACTION_LINK, "w-fit gap-inline-sm font-medium underline")}>
            <GitPullRequest aria-hidden />
            {pullRequest.number !== null ? t("runs.run.pull_request", { number: pullRequest.number }) : t("runs.run.pull_request_unnumbered")}
            <ExternalLink aria-hidden />
          </a>
          {pullRequest.branch !== null && <span className="font-mono text-xs break-all text-fg-muted">{t("runs.run.pull_request_branch", { branch: pullRequest.branch })}</span>}
        </p>
      )}
      {step && (
        // Two records of one result, each page showing it once and linking to the other (the user's decision 3).
        <p data-testid="run-answer-step-output" className="text-sm text-fg-muted">
          {t("run_page.answer_also")}{" "}
          {/* eslint-disable-next-line oaf/control-target -- a link inside a sentence: inline text, the size of its words */}
          <Link href={`/runs/${encodeURIComponent(step.workflowRunId)}?step=${encodeURIComponent(step.nodeId)}&io=output`} className="font-medium text-accent underline underline-offset-4">
            {t("run_page.answer_step_output", { step: step.nodeId, run: step.workflowName })}
          </Link>
        </p>
      )}
      {files(3)}
    </section>
  );
}

/**
 * The sites the run could not open (oaf-ui#222, OpenAgenticFramework#55), one plain line each beside
 * the answer: the ones refused outright (`refused_hosts`) and the ones a person denied when asked
 * (`denied_hosts`). Both are omitted by the service when empty. A note, not a failure: the run's status
 * is what it is, and nothing here is coloured as an error.
 */
function HostsNotOpened({ run }: { run: Run }) {
  const t = useT();
  // Omitted when empty (the service's shape), whatever the generated type says.
  const refused: readonly string[] = (run.refused_hosts as string[] | undefined) ?? [];
  const denied: readonly string[] = (run.denied_hosts as string[] | undefined) ?? [];
  if (refused.length === 0 && denied.length === 0) return null;
  return (
    <div className="oaf-plate grid gap-1 text-sm text-fg-muted" data-testid="run-hosts-not-opened">
      {refused.length > 0 && (
        <p className="flex items-start gap-inline-sm" data-testid="run-hosts-refused">
          <Globe aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">{t("run_page.hosts.refused", { count: refused.length, hosts: refused.join(", ") })}</span>
        </p>
      )}
      {denied.length > 0 && (
        <p className="flex items-start gap-inline-sm" data-testid="run-hosts-denied">
          <Globe aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">{t("run_page.hosts.denied", { count: denied.length, hosts: denied.join(", ") })}</span>
        </p>
      )}
    </div>
  );
}

export default function RunView({ runId, pollMs = RUN_POLL_MS }: { runId: string; pollMs?: number }) {
  const t = useT();
  // `pollMs` is the harness's seam: a browser check and a unit test should exercise this screen's own
  // polling rather than a copy of it, and neither can wait a second a tick.
  const { run, events, error, stopped, retrying, offline, transport } = useLiveRun(runId, { intervalMs: pollMs });
  const failure = run ? failureOf(run, events) : null;
  const ownWords = ownWordsOf(failure, events);
  // A code step's failure links to its rows in the timeline (below), where the full line stays.
  const cause = failure ? failureCause(events) : null;
  const [reveal, showStep] = useStepReveal(runId);
  // "Open the step" in the request (oaf-ui#157 review): each press, for the diagram to open as its node's click does.
  // A press waits only until the diagram acts on it (`onStepOpened`), and only for this run: the page is drawn in the
  // same place for every run, so a press kept longer was acted on again each time the diagram was drawn (#416c P2-1).
  const [openStep, setOpenStep] = useState<{ runId: string; nodeId: string; n: number } | null>(null);
  // Counted apart from the press itself, which is dropped once acted on: each press is a new number.
  const presses = useRef(0);
  const openStepFromRequest = useCallback(
    (nodeId: string) => {
      presses.current += 1;
      setOpenStep({ runId, nodeId, n: presses.current });
    },
    [runId],
  );
  const stepOpened = useCallback((n: number) => setOpenStep((current) => (current?.n === n ? null : current)), []);
  const pressHere = openStep?.runId === runId ? openStep : null;
  const empty = run !== undefined && stopped && ranEmpty(run);
  // A waiting run's open pending action, asked of the service whenever the status changes: it is what
  // tells a conversation between messages from a run waiting on a person (OpenAgenticFramework#594).
  const actionEvents = pendingEventsOf(events);
  // A running run too, once it has had a card: a site card never holds its run (OpenAgenticFramework#55).
  // A workflow's own steps too: an approval its agent step asks for belongs to the step's run (oaf-ui#157).
  const openAction = useOpenAction(runId, run?.status ?? "queued", asksAPerson(run?.status ?? "queued", actionEvents), actionEvents, {
    children: run !== undefined && !isConversationRun(run),
  });
  const idleConversation = run !== undefined && isConversationRun(run) && run.status === "waiting" && openAction === null;
  // "Needs you" only when a person has something to answer: a workflow waiting for its agent step reads
  // as working (oaf-ui#142, A2).
  const waitOn = useWaitOn(run, events);
  // The answer is in and the run is only wrapping up: the badge says Finishing, and Cancel is not offered (oaf-ui#144, A9).
  const finishing = finishingOf(run, events);
  const [explain, explainButton] = useExplain(runId);
  const tryAgain = useTryAgain(run);
  // The h1 is what ran, as the runs list names the row; the input's words stand under it.
  const name = useRunName(run?.definition);
  // Undefined until the name is known (review of #264): the heading's placeholder stays meanwhile, rather than
  // "Agent run" for a moment before the name.
  const known = useRunHeading(run?.definition);
  const heading = run ? known : undefined;
  // The header's slots the views fill (ph3b): the Input / Result rows and the progress.
  const [ioSlot, setIoSlot] = useState<HTMLElement | null>(null);
  const [progressSlot, setProgressSlot] = useState<HTMLElement | null>(null);
  const slots = useMemo(() => ({ io: ioSlot, progress: progressSlot }), [ioSlot, progressSlot]);
  const definitionPage = useDefinitionLinks(run).back;
  // Arriving at "#run-answer-heading" (a workflow step's Output links here): the answer's heading takes focus once
  // it is drawn. Looked for a few seconds at most: a run without an answer has no heading.
  useEffect(() => {
    if (window.location.hash !== `#${ANSWER_HEADING}`) return;
    let frame = 0;
    let tries = 0;
    const focus = () => {
      const heading = document.getElementById(ANSWER_HEADING);
      if (heading) heading.focus();
      else if (tries++ < 300) frame = requestAnimationFrame(focus);
    };
    frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
  }, [runId]);
  // The workflow step that started this agent run, when its data says so (runs step 2d).
  const parentStep = useParentStep(run);
  const parentName = useRunName(parentStep?.workflow);
  const stepLink: StepLink | null = parentStep && parentName ? { ...parentStep, workflowName: parentName } : null;
  // The document title is the h1 as a screen reader hears it, "Run: Triage bot".
  // A run that is not there or that this person may not open: one page for both (`DefinitionUnavailable`), which
  // sets its own title; a run already on the page keeps showing, with the refusal as a line.
  const unavailable = run === undefined && error !== null && isUnavailable("run", error);
  usePageTitle(unavailable ? undefined : heading !== undefined ? `${t("run_page.heading_prefix")}${heading}` : error ? `${t("run_page.heading_prefix")}${t("run_page.unread", { id: runId })}` : undefined);
  const workflow = run?.definition.kind === "workflow";
  const filesId = `run-files-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const selection = useRunSelection();
  const page = useRef<HTMLElement>(null);
  usePaneKeys(page);
  // "More files": back to the run summary, where every file is, and to its files' heading.
  const showAllFiles = () => {
    selection.clear();
    // Going back to the summary may wait for the browser (history.back): look for its Files heading each frame until
    // it is drawn, for up to a second (review #279: one frame was not enough while a step was open).
    let frames = 60;
    const reach = () => {
      const heading = document.getElementById(`${filesId}-files`);
      if (heading) {
        heading.scrollIntoView({ block: "start" });
        heading.focus();
      } else if (--frames > 0) requestAnimationFrame(reach);
    };
    requestAnimationFrame(reach);
  };

  if (unavailable) return <DefinitionUnavailable kind="run" />;

  // The run summary's own parts: what no other place of the page shows (one place per component).
  const summary = run && (
    <>
      {run.definition.kind === "agent" && <UsageTotals runId={runId} events={events} over={isRunOver(run)} pollMs={pollMs} />}
      <RunArtifacts runId={runId} over={isRunOver(run)} status={run.status} pollMs={pollMs} sectionId={`${filesId}-files`} />
      <RunDetails run={run} events={events} />
    </>
  );

  // Every run, of any kind and before it is read, has the runs pages' one width (LAYOUT.md "Page widths"): the
  // column keeps the list's edges, and does not move once the run's kind is known.
  return (
    // The workbench's rhythm: its rows `stack-md` apart, so the workbench starts high (run-1, LAYOUT.md "A page's rhythm").
    <Page width="wide" rhythm="workbench" className="oaf-explain-beside">
      <RunHeaderSlotsContext.Provider value={slots}>
        {/* `data-offset-first-row`: on a phone only the way-back row sits beside the Menu button (shell.css); the
            title and its facts start at the page's edge, as in the wave 2 mockup. `data-menu-drop`: at a large text
            size, when too little is left beside the button for that row, the header drops under it (oaf-ui#420). */}
        <header ref={page} data-offset-first-row="" data-menu-drop="" className="oaf-plate grid gap-2">
          {/* Each way back is a control with the 44 px region (ActionLink); the row's gap lets the regions meet
              without overlapping (`gap-hit-sm`, TOKENS.md "Sizes"). */}
          <div className="flex flex-wrap items-center gap-hit-sm text-sm">
            {/* Started by a workflow step, however the run was opened: the way back to that step comes first (ph3b,
                the user's decision 2). The step's page chooses it and focuses its heading. */}
            {stepLink && (
              <ActionLink
                href={`/runs/${encodeURIComponent(stepLink.workflowRunId)}?step=${encodeURIComponent(stepLink.nodeId)}`}
                data-testid="run-back-step"
                className="min-w-0 font-semibold"
              >
                <ArrowLeft aria-hidden />
                <span className="wrap-anywhere">{t("run_page.back_step", { step: stepLink.nodeId, run: stepLink.workflowName })}</span>
              </ActionLink>
            )}
            {/* One way back, then a path (run-8): "← Runs › Lead triage flow", never two Back arrows. */}
            <nav aria-label={t("run_page.crumbs")} data-testid="run-crumbs" className="flex min-w-0 flex-wrap items-center gap-x-inline-xs">
              <ActionLink href={runsListHref()} className="w-fit text-fg-muted hover:text-fg">
                <ArrowLeft aria-hidden />
                {t("run_page.back")}
              </ActionLink>
              {/* What ran, when the person may open it. */}
              {definitionPage !== null && name && run && (
                <>
                  <ChevronRight aria-hidden className="size-icon-sm flex-none text-fg-muted" />
                  <ActionLink href={definitionPage} data-testid="run-back-definition" className="min-w-0 text-fg-muted hover:text-fg">
                    <span className="sr-only">{t(`run_page.crumb_kind.${run.definition.kind === "workflow" ? "workflow" : "agent"}`)}</span>{" "}
                    <span className="wrap-anywhere">{name}</span>
                  </ActionLink>
                </>
              )}
            </nav>
            {run && moreAlone(run) && (
              <div className="ms-auto sm:hidden">
                <MoreActions run={run} />
              </div>
            )}
          </div>
          {/* `data-page-header`: on a phone the actions take their own row from the page's edge, as every page header's (page.css, shell.css). */}
          <div data-page-header="" className="flex flex-wrap items-start gap-x-4 gap-y-3">
            <div className="grid min-w-0 flex-1 basis-64 gap-stack-sm">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                <h1 tabIndex={-1} data-pane-stop="" className="min-w-0 text-2xl font-semibold wrap-anywhere text-fg" data-testid="run-heading">
                  <span className="sr-only">{t("run_page.heading_prefix")}</span>
                  {/* A run that cannot be read is named by the only thing known about it, its id. While it
                      loads the heading is a placeholder the width of a title, and its words are for
                      screen readers (F-022): the label under it says what is loading. */}
                  {heading ?? (error ? t("run_page.unread", { id: runId }) : <span className="sr-only">{t("run_page.loading_title")}</span>)}
                </h1>
                {heading === undefined && !error && <HeadingSkeleton />}
                {run && (
                  <span data-testid="run-status" data-run-status={run.status} data-conversation={idleConversation ? "idle" : undefined} data-waiting-on={waitOn === "step" ? "step" : undefined} className="flex items-center gap-2">
                    <WaitAwareBadge status={run.status} waitOn={idleConversation ? "conversation" : waitOn} answered={finishing} />
                    {empty && (
                      <span data-testid="run-empty-output">
                        <StatusBadge state="skipped" icon={CircleSlash} label={t("runs.run.empty_output")} />
                      </span>
                    )}
                  </span>
                )}
              </div>
              {/* The run's Input and Result rows (ph3b), filled by the agent or workflow view: they hold the data. */}
              <div ref={setIoSlot} data-testid="run-io-slot" className="empty:hidden" />
              {run && name !== undefined ? <RunMeta run={run} name={name} fromStep={stepLink !== null} /> : !error && <RunLoading />}
            </div>
            {run && (
              // Hidden when neither the actions nor the progress hold anything (review #280 P3-4): a run with nothing to
              // offer (an ended diagnostic run, say) leaves no empty row under the title on a phone. Not unmounted, so
              // Cancel's open confirmation survives the run ending.
              <div className="grid justify-items-end gap-2 max-sm:justify-items-start [&:not(:has(>:not(:empty)))]:hidden">
                <div className="flex flex-wrap items-center gap-2 empty:hidden" data-testid="run-actions">
                  <HeaderActions run={run} tryAgain={tryAgain} finishing={finishing} />
                </div>
                {/* A moving workflow run's "Step n of m", under the actions (ph3b), filled by its view. */}
                <div ref={setProgressSlot} data-testid="run-progress-slot" className="oaf-run-progress-slot w-full empty:hidden" />
              </div>
            )}
          </div>
          {tryAgain.error && <ApiErrorMessage error={tryAgain.error} />}
        </header>

        <LiveReadState retrying={retrying} offline={offline} transport={transport} over={run !== undefined && isRunOver(run)} pollMs={pollMs} onPage />
        {/* The read's own refusal before anything else: a run that could not be read at all is a page that
            failed (the banner); a later read refused while the run is on the page stays a line. */}
        {error && (run ? <ApiErrorMessage error={error} /> : <ApiErrorBanner error={error} data-testid="run-unread" />)}
        {/* The failure, once (proposal §4.6): the run's own words for everyone, where it failed for the
            operator, and Explain (oaf-ui#21) beside the run. */}
        {/* A limit stopped it (approved 7c): a warning that names the limit, not a failure. Try again is the
            header's main action. */}
        {run?.status === "timed_out" && <RunTimedOut run={run} events={events} />}
        {failure && run?.status !== "timed_out" && (
          <ApiErrorBanner
            error={failure}
            // One line in the page's head (run-1): the cause on top, the technical detail behind "Details".
            compact
            // A code with no words: say what is known, the step it failed at when the events name one (DS-9).
            unknownTitle={cause?.node ? t("runs.failure.failed_at", { name: cause.node }) : t("runs.failure.failed")}
            data-testid="run-failure"
            // A step that failed with a code: its catalogued words are the next thing to read, and what to
            // do is to fix that step, not to "tell whoever runs OAF" (oaf-ui#142 and #144, A3).
            nextStep={ownWords && (ownWords.from === "step" ? <CauseWords code={ownWords.code} exceptionType={cause?.exceptionType ?? null} /> : t(ownWords.from === "run" ? "runs.failure.change_then_again" : "runs.failure.fix_then_again"))}
            actions={run?.status === "failed" && <ExplainButton quiet ref={explainButton} onOpen={explain.open} expanded={explain.openedAt !== null} controls={explain.id} />}
            technical={
              <Suspense fallback={<RouteFallback />}>
                <RunFailureCause events={events} part="where" titleCode={failure.error.code} titleKey={failure.error.message_key} />
              </Suspense>
            }
          >
            {/* A reason with its own title (`agent_not_pinned`) needs no more: its title already says
                what to change. */}
            {ownWords?.from === "step" ? (
              <p data-testid="run-failure-next">{t("runs.failure.fix_then_again")}</p>
            ) : ownWords?.from === "reason" || ownWords?.from === "run" ? null : (
              <Suspense fallback={<RouteFallback />}>
                <RunFailureCause events={events} part="words" titleCode={failure.error.code} />
              </Suspense>
            )}
            {/* Shows the step's rows in Details' timeline, in place: no dialog (decision 20). */}
            <ShowInTimeline runId={runId} cause={cause} onShow={showStep} />
          </ApiErrorBanner>
        )}
        {run && <WaitingOn run={run} events={events} openAction={openAction} seen={actionEvents} onOpenStep={openStepFromRequest} />}

        {run && <DataNotKept run={run} />}
        {/* An agent run says it under its answer, in the trace's pane; a workflow run, which has no answer, here. */}
        {run && workflow && <HostsNotOpened run={run} />}

        {run && !workflow && (
          <AgentRunView
            run={run}
            events={events}
            pollMs={pollMs}
            conversationIdle={idleConversation}
            error={error !== null}
            reveal={reveal}
            summary={summary}
            answered={answerShown(run, events, stopped)}
            answer={
              <>
                <AnswerSection run={run} events={events} stopped={stopped} pollMs={pollMs} onShowAllFiles={showAllFiles} step={stepLink} />
                <HostsNotOpened run={run} />
              </>
            }
          />
        )}

        {run && workflow && (
          <Suspense fallback={<RouteFallback />}>
            <WorkflowRunView run={run} events={events} pollMs={pollMs} summary={summary} reveal={reveal} openStep={pressHere} onStepOpened={stepOpened} />
          </Suspense>
        )}

        {/* Fixed beside the page, out of its flow; the page ends at the panel's edge while it is open. */}
        {run?.status === "failed" && explain.openedAt !== null && (
          <Suspense fallback={<RouteFallback />}>
            <ExplainSidePanel session={explain.session} id={explain.id} openedAt={explain.openedAt} onClose={explain.close} />
          </Suspense>
        )}
      </RunHeaderSlotsContext.Provider>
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
