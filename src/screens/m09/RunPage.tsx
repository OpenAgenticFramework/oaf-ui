// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The run page** (`/runs/:id`, S8, narrowing oaf-ui#9 and P3-5f): the status, what happened, and the
 * answer.
 *
 * The timeline is read from the run's event stream (`GET /v1/runs/{id}/events/stream`, ADR 0015)
 * through `useLiveRun`, with `getRun` re-read on each `run.run.*` event, until the run reaches a
 * status it never leaves. When the stream is refused, buffered or stays down, the same hook falls
 * back to polling `listRunEvents?after=` and `getRun` once a second from the same `<epoch>.<seq>`
 * position, so the screen changes transport without showing a gap or a row twice.
 *
 * **Everything the person reads comes from a key**: the run's state through `StatusBadge`, each event
 * through `runs.event.*`, and a failure through its code in the catalogue. A tool call is a row with
 * the tool's name, its state and, for `files.*`, the path; the pull request a run opened is a link in
 * the Answer panel (S19). What a repository supplied — a path, a branch, the pull request's address —
 * is rendered as text and never as markup, and the address is a link only when it is `http(s)`
 * (`events.ts`). A code this build has never
 * heard of falls back to `ui.unknown_error_key` with the run named as the reference — never to the
 * `message` the service sent, which is not ours to parse (M16 section 5).
 *
 * The run names its agent and links to it (S37). Below the header, `RunDetails` says what the run is
 * (definition, trigger, attempt, timing, and the "data not kept" note for a summary-only run), and
 * `CancelRun` offers to cancel it while it has not ended; a past run has no cancel and opens
 * read-only. `RunArtifacts` lists the files the run produced, each with a download. An agent run
 * also gets `AgentTrace` (its steps: model calls with the model that answered, tool calls, child
 * runs, waiting approvals, the limit that ended it) and `UsageTotals` (P3-5f). A workflow run gets
 * `WorkflowRunView` instead of the plain timeline: its pinned graph on the canvas with each node's
 * state, a panel per node, and the timeline under it by node (oaf-ui#26). It loads lazily, since it
 * carries the canvas.
 *
 * A failed run offers **Explain** (oaf-ui#21, oaf-ui#102): a conversation with the assistant about why it
 * failed, opened **beside the run** in a right panel (a bottom sheet below 600 px), never in a modal, so
 * the steps and the timeline stay in view while it is read (proposal v1 decision 20). Closing it keeps the
 * conversation for this visit: Explain opens the same one again.
 */
import { ArrowLeft, CircleSlash, ExternalLink, GitPullRequest, MessageCircle } from "lucide-react";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { RUN_POLL_MS, useLiveRun } from "../../api/poll";
import { isRunOver, type Run } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { StructuredValue } from "../../ds/patterns/StructuredValue";
import { useT } from "../../i18n";
import { Link, navigate } from "../../shell/router";
import { useAgent } from "../m06/agents";
import { AgentTrace } from "./AgentTrace";
import { CancelRun } from "./CancelRun";
import { ranEmpty } from "./emptyOutput";
import { RunArtifacts } from "./RunArtifacts";
import { RunDetails } from "./RunDetails";
import { RunStatusBadge, failureOf } from "./runStatus";
import { conversationPath, isConversationRun, pendingEventsOf, useConversationOf, useOpenAction } from "./conversationRun";
import { UsageTotals } from "./UsageTotals";
import { RunNeedsYou } from "./PendingActionInline";
import { ExplainButton, ExplainSidePanel, useExplainSession } from "../m15/ExplainPanel";
import { answerOf, structuredOf } from "./answer";
import { closedToolStarts, eventDetail, eventKey, pullRequestOf, quotableCode, toolRowOf } from "./events";
import { lazyRoute } from "../../lazyRoute";

export { structuredOf };

const WorkflowRunView = lazyRoute(() => import("./WorkflowRunView"));

// Where a failed run failed and why (OpenAgenticFramework#652), lazily: only a failed run needs it.
const RunFailureCause = lazyRoute(() => import("./RunFailureCause"));


/** Where "Ask another question" goes: the agent's chat, opened on this run's thread when it has one. */
export function askAgainPath(run: Run | undefined): string {
  if (run?.definition.kind !== "agent") return "/agents";
  const agent = `/agents/${encodeURIComponent(run.definition.id)}`;
  return run.thread_id ? `${agent}?thread=${encodeURIComponent(run.thread_id)}` : agent;
}

function AgentLinkLabel({ agentId }: { agentId: string }) {
  const t = useT();
  const agent = useAgent(agentId);
  return <>{t("runs.run.agent", { name: agent.data?.name ?? agentId })}</>;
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
      <div data-testid="run-waiting-on" data-waiting-on="person" className="grid max-w-3xl gap-2">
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

export default function RunPage({ runId, pollMs = RUN_POLL_MS }: { runId: string; pollMs?: number }) {
  const t = useT();
  const { i18n } = useTranslation();
  // `pollMs` is the harness's seam: a browser check and a unit test should exercise this screen's own
  // polling rather than a copy of it, and neither can wait a second a tick.
  const { run, events, error, stopped, retrying } = useLiveRun(runId, { intervalMs: pollMs });
  const failure = run ? failureOf(run, events) : null;
  const answer = answerOf(run, events);
  // Said beside "Done" once the run has ended: a run can succeed and produce nothing.
  const empty = run !== undefined && stopped && ranEmpty(run);
  const structured = answer === null && !empty ? structuredOf(run, events) : undefined;
  const pullRequest = pullRequestOf(run, events);
  const closed = closedToolStarts(events);
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "medium" });
  // A waiting run's open pending action, asked of the service whenever the status changes: it is what
  // tells a conversation between messages from a run waiting on a person (OpenAgenticFramework#594).
  const actionEvents = pendingEventsOf(events);
  const openAction = useOpenAction(runId, run?.status ?? "queued", run?.status === "waiting", actionEvents);
  const idleConversation = run !== undefined && isConversationRun(run) && run.status === "waiting" && openAction === null;
  const [explain, explainButton] = useExplain(runId);

  return (
    <Page className="oaf-explain-beside">
      <PageHeader
        title={t("runs.run.title", { id: runId })}
        action={
          run && (
            <span className="flex flex-wrap items-center gap-3">
              <span data-testid="run-status" data-run-status={run.status} data-conversation={idleConversation ? "idle" : undefined} className="flex items-center gap-2">
                <span className="text-sm text-fg-muted">{t("runs.run.status")}</span>
                {idleConversation ? (
                  <StatusBadge state="waiting" icon={MessageCircle} label={t("runs.conversation.badge")} />
                ) : (
                  <RunStatusBadge status={run.status} />
                )}
                {empty && (
                  <span data-testid="run-empty-output">
                    <StatusBadge state="skipped" icon={CircleSlash} label={t("runs.run.empty_output")} />
                  </span>
                )}
              </span>
              <CancelRun run={run} />
            </span>
          )
        }
      />

      {/* The agent this run ran, by name once read (one cached `getAgent` per id, shared with the runs
          list), so the run page leads back to the agent and its chat (S37). */}
      {run?.definition.kind === "agent" && (
        <Link href={`/agents/${encodeURIComponent(run.definition.id)}`} data-testid="run-agent-link" className="w-fit text-sm text-accent underline-offset-4 hover:underline">
          <AgentLinkLabel agentId={run.definition.id} />
        </Link>
      )}

      {run && <WaitingOn run={run} openAction={openAction} seen={actionEvents} />}

      {run && <RunDetails run={run} events={events} />}

      {retrying && (
        <p role="status" data-testid="run-reconnecting" className="text-sm text-fg-muted">
          {t("runs.run.reconnecting")}
        </p>
      )}

      {/* The poll's own refusal (the run is not there, the cursor was rejected) before anything else:
          there is no timeline to show under it. */}
      {error && <ApiErrorMessage error={error} />}
      {failure && (
        <ApiErrorMessage error={failure}>
          <Suspense fallback={null}>
            <RunFailureCause events={events} />
          </Suspense>
        </ApiErrorMessage>
      )}
      {/* Explain (oaf-ui#21): why this run failed, in a conversation with the assistant beside the run. */}
      {run?.status === "failed" && (
        <div>
          <ExplainButton ref={explainButton} onOpen={explain.open} expanded={explain.openedAt !== null} controls={explain.id} />
        </div>
      )}

      {(answer !== null || pullRequest !== null || structured !== undefined) && (
        <section aria-label={t("runs.run.answer")} className="grid gap-2 rounded-lg border border-border bg-surface p-4">
          <h2 className="text-base font-semibold text-fg">{t("runs.run.answer")}</h2>
          {answer !== null && <p className="text-sm whitespace-pre-wrap text-fg">{answer}</p>}
          {structured !== undefined && <StructuredValue value={structured} label={t("runs.run.answer")} />}
          {pullRequest !== null && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              {/* The address passed `safeHttpUrl`; `noopener noreferrer` keeps the forge's page from
                  reaching back into this one or learning the run's address. */}
              <a
                href={pullRequest.url}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="run-pull-request"
                className="inline-flex w-fit items-center gap-1.5 font-medium text-accent underline underline-offset-4"
              >
                <GitPullRequest aria-hidden className="size-4" />
                {pullRequest.number !== null ? t("runs.run.pull_request", { number: pullRequest.number }) : t("runs.run.pull_request_unnumbered")}
                <ExternalLink aria-hidden className="size-3.5" />
              </a>
              {pullRequest.branch !== null && (
                <span className="font-mono text-xs break-all text-fg-muted">{t("runs.run.pull_request_branch", { branch: pullRequest.branch })}</span>
              )}
            </p>
          )}
        </section>
      )}
      {!empty && answer === null && pullRequest === null && structured === undefined && stopped && run?.status === "succeeded" && <p className="text-sm text-fg-muted">{t("runs.run.no_answer")}</p>}

      {/* An agent run's steps (P3-5f) and its usage, above the raw timeline every run keeps. */}
      {run?.definition.kind === "agent" && <AgentTrace run={run} events={events} pollMs={pollMs} />}
      {run?.definition.kind === "agent" && <UsageTotals runId={runId} events={events} over={isRunOver(run)} pollMs={pollMs} />}

      {run?.definition.kind === "workflow" && (
        <Suspense fallback={<p className="text-sm text-fg-muted">{t("shell.loading")}</p>}>
          <WorkflowRunView run={run} events={events} pollMs={pollMs} />
        </Suspense>
      )}

      {run?.definition.kind !== "workflow" && (
        <section className="grid gap-2 rounded-lg border border-border bg-surface p-4">
          <h2 className="text-base font-semibold text-fg">{t("runs.run.timeline")}</h2>
          {events.length === 0 ? (
            // Nothing to say about events when the poll itself was refused: the alert above says why,
            // and "waiting for the first events" would be a claim that something is still coming.
            <p className="text-sm text-fg-muted empty:hidden">{error ? "" : t("runs.run.waiting_for_events")}</p>
          ) : (
            <ol aria-label={t("runs.run.timeline")} className="grid gap-1.5">
              {events.map((event) => {
                const key = eventKey(event.type);
                const detail = eventDetail(event);
                const tool = toolRowOf(event);
                return (
                  <li key={event.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-border pb-1.5 last:border-0 last:pb-0">
                    <time dateTime={event.time} className="font-mono text-xs text-fg-muted">
                      {time.format(new Date(event.time))}
                    </time>
                    {/* A type this build has no words for is shown as the service named it, rather than
                        dropped: a timeline that quietly omits a step is worse than one with a raw name. */}
                    <span className="text-sm text-fg">{i18n.exists(key) ? t(key) : event.type}</span>
                    {/* A code goes through the catalogue (rule 10): a row reading `provider.unreachable`
                        tells a person nothing. A code this build has no words for is shown as the
                        service named it, so the row still carries something quotable rather than
                        nothing. (The `ui.unknown_error_key` fallback belongs to the alerts above, and
                        neither is guaranteed to be there beside any given row — so on a row it is the
                        bare code or silence, and the bare code is the more useful of the two.) */}
                    {/* A tool call: its name and state, the file for `files.*`, and a failure by its
                        code through the catalogue — the error's `message` is the agent's, not ours. */}
                    {tool && (
                      <>
                        <span data-testid="tool-name" className="font-mono text-xs text-fg">
                          {tool.toolId}
                        </span>
                        {tool.path !== null && (
                          <span data-testid="tool-path" className="font-mono text-xs break-all text-fg-muted">
                            {tool.path}
                          </span>
                        )}
                        {/* A start row is a moment: it says "Running" only while its call is open
                            and the run is still going. Once the call ends, its own row carries the result. */}
                        {(tool.state !== "running" || (!closed.has(event.id) && run !== undefined && !isRunOver(run))) && <StatusBadge state={tool.state} />}
                        {/* A code this build knows reads through the catalogue. Any other failure
                            reads "The tool failed", with the code (filtered and capped) as a reference. */}
                        {tool.state === "failed" &&
                          (tool.errorCode !== null && i18n.exists(`errors.${tool.errorCode}`) ? (
                            <span className="text-sm text-fg-muted">{t(`errors.${tool.errorCode}`)}</span>
                          ) : (
                            <span className="flex items-baseline gap-2 text-sm text-fg-muted">
                              {t("runs.run.tool_failed")}
                              {tool.errorCode !== null && quotableCode(tool.errorCode) !== null && (
                                <code data-testid="tool-error-code" className="font-mono text-xs">
                                  {quotableCode(tool.errorCode)}
                                </code>
                              )}
                            </span>
                          ))}
                      </>
                    )}
                    {detail && (
                      <span className="text-sm text-fg-muted">
                        {detail.kind === "code" && i18n.exists(`errors.${detail.value}`) ? t(`errors.${detail.value}`) : detail.value}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}

      {run && <RunArtifacts runId={runId} over={isRunOver(run)} status={run.status} pollMs={pollMs} />}

      {/* Back to where another question is asked: the agent's own chat, in the conversation this
          run belonged to when it had one. Only for an agent run: a diagnostic or a workflow run
          asked no question, so a button offering "another" one would be wrong there (D2). */}
      {run?.definition.kind === "agent" && (
        <Button variant="secondary" className="w-fit" onClick={() => navigate(askAgainPath(run))}>
          <ArrowLeft aria-hidden />
          {t("runs.run.try_again")}
        </Button>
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
