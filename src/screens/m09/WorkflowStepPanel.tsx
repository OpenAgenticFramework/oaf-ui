// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One step of a workflow run, in the right panel** (runs step 2, ph3; it replaces the panel beside the drawing,
 * oaf-ui#26): the head (`WorkflowStepHead`, above the panel's tabs), then in the Step tab what only this panel says
 * and the step's one Input | Output box.
 *
 * - **Facts**: when it started, its tokens, the model and its retries. Its time is in its state ("Done · 38 s", its
 *   rows' own timing), its log lines are in the Logs tab: here only how many there are, and "Show only these",
 *   which filters the log to them.
 * - **Tokens and model are the agent run's** (review #285 P2-C): the service reports none on a step, so an agent step
 *   reads them from the one agent run it started (M07 `run.engine.finished` `usage`, `run.engine.started` `model`). One
 *   place per component (the PO's decision): with two or more agent runs they are not summed here, each item's agent
 *   run shows its own. A fact with no source shows no value.
 * - **Each attempt per item**, when there is more than one: its state, time (its row's) and error, as a choice of
 *   which attempt the box shows. A single attempt's error is shown under the facts.
 * - **Input and output are data** (M09 section 4): a summary-only run keeps none, and the box says so instead of
 *   reading as a step that produced nothing. They come from the step's own `run.step.started` and
 *   `run.step.succeeded` events (OpenAgenticFramework#652), with a `listRunSteps` row's as a fallback.
 * - A failure is shown by its code through the catalogue, and the step's own message beside it as text (never
 *   parsed); a step waiting for a person links to its request; a skipped one says why.
 */
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CircleAlert, ListFilter } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { readWholeRun } from "../../api/runEvents";
import { Button } from "../../ds/components/button";
import { ActionLink } from "../../ds/patterns/ActionLink";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { ProgressBar } from "../../ds/patterns/ProgressBar";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { Link } from "../../shell/router";
import { quotableCode } from "./events";
import { childRunsOf, runsNamedIn } from "./parentStep";
import { ANSWER_HEADING } from "./RunIoRows";
import { IoBox, type IoContent, type IoItem } from "./IoBox";
import { formatDuration } from "./recentRuns";
import { ioFor, type IoTab } from "./runSelection";
import { useStepWords } from "./runStepWords";
import { AgentStepAvatar, AgentStepKind } from "../../ds/avatar/AgentStep";
import { Fact, FACTS_CLASS, StepPanelHead } from "./StepPanelHead";
import { engineOf, usageOf, type Tokens } from "./trace";
import { nodeTotals, stepRowsMs, type NodeRun, type NodeView, type StepAttempt, type StepRow } from "./workflowRun";

addCatalogue(runsScreenWords);

/** The longest error message the panel shows; the rest is in the copied output or the log. */
const MAX_MESSAGE_SHOWN = 1000;

function attemptKey(a: { stepId: string | null; itemIndex: number | null; attempt: number | null }) {
  return `${a.stepId ?? ""}:${a.itemIndex ?? "all"}:${a.attempt ?? 1}`;
}

function ErrorText({ code }: { code: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  if (i18n.exists(`errors.${code}`)) return <>{t(`errors.${code}`)}</>;
  const quoted = quotableCode(code);
  return (
    <>
      {t("runs.workflow.panel.step_failed")}
      {quoted !== null && <code className="ml-2 font-mono text-xs">{quoted}</code>}
    </>
  );
}

function AttemptError({ attempt }: { attempt: StepAttempt }) {
  const t = useT();
  if (attempt.errorCode === null && attempt.errorMessage === null) return null;
  return (
    <div data-testid="node-error" className="grid gap-1">
      <p className="flex items-start gap-inline-xs text-sm text-fg">
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
        <span>
          {attempt.errorCode !== null ? <ErrorText code={attempt.errorCode} /> : t("runs.workflow.panel.step_failed")}
          {attempt.willRetry && <span className="ml-2 text-fg-muted">{t("runs.workflow.panel.will_retry")}</span>}
        </span>
      </p>
      {attempt.errorMessage !== null && (
        <p data-testid="node-error-message" className="rounded-md border border-border bg-surface-muted p-2 font-mono text-xs break-all whitespace-pre-wrap text-fg">
          {attempt.errorMessage.slice(0, MAX_MESSAGE_SHOWN)}
        </p>
      )}
    </div>
  );
}

/** What an agent run reported of its model calls: its tokens (`usageOf`) and the model its engine started with. */
interface AgentUsage {
  tokens: Tokens | null;
  fromCalls: boolean;
  model: string | null;
}

/** The usage of the one agent run an agent step started, read from its events; nothing while `runId` is null. */
function useAgentUsage(runId: string | null) {
  const client = useApi();
  return useQuery({
    queryKey: ["step-agent-usage", runId ?? ""],
    enabled: runId !== null,
    // The step's output names its agent run once the step has ended, and so has the run: what it reported stays.
    staleTime: Infinity,
    retry: false,
    // Every page of the run: its engine's total comes last, and a part of the run is never shown as the whole.
    queryFn: async ({ signal }): Promise<AgentUsage> => {
      const events = await readWholeRun(client, runId!, signal);
      const usage = usageOf(events);
      return { tokens: usage?.tokens ?? null, fromCalls: usage?.from === "calls", model: engineOf(events)?.model ?? null };
    },
  });
}

/** An agent step's tokens: its agent run's, or for several, where they are. */
function StepTokens({ runs, usage, loading }: { runs: number; usage: AgentUsage | undefined; loading: boolean }) {
  const t = useT();
  if (runs > 1) return <>{t("runs.workflow.panel.tokens_each_item")}</>;
  if (runs === 1 && loading) return <>—</>;
  const tokens = usage?.tokens ?? null;
  if (tokens === null || tokens === "unknown") return <>{t("runs.workflow.panel.tokens_not_reported")}</>;
  return <>{t(usage?.fromCalls ? "runs.trace.tokens_from_calls" : "runs.trace.tokens", { input: tokens.input, output: tokens.output })}</>;
}

/** The step's words on the diagram ("Running · 32 s"), ticking with the canvas's clock. */
function StepBadge({ nodeId, fallback }: { nodeId: string; fallback: NodeView["state"] }) {
  const t = useT();
  const words = useStepWords(nodeId);
  const state = words?.state ?? fallback;
  return <StatusBadge state={state} label={words?.label ?? (state === "waiting_for_person" ? t("ds.needs_you") : undefined)} />;
}

/** The id of a chosen step's heading: where focus goes when the step is chosen. */
export const stepHeadingId = (id: string) => `step-${id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

/** The head of the right panel while a workflow step is chosen (`StepPanelHead`), above the panel's tabs. */
export function WorkflowStepHead(props: { nodeId: string; kindLabel: string | null; agentId?: string | null; index: number; total: number; state: NodeView["state"]; onBack(): void; onMove(by: -1 | 1): void }) {
  // An agent step names its agent with its avatar ("Agent · Lead triage"), as the drawn node does.
  const { agentId, kindLabel } = props;
  return (
    <StepPanelHead
      headingId={stepHeadingId(props.nodeId)}
      name={props.nodeId}
      leading={agentId ? <AgentStepAvatar agentId={agentId} size={32} /> : undefined}
      kind={agentId && kindLabel ? <AgentStepKind agentId={agentId} kindLabel={kindLabel} /> : kindLabel}
      index={props.index}
      total={props.total}
      badge={<StepBadge nodeId={props.nodeId} fallback={props.state} />}
      onBack={props.onBack}
      onMove={props.onMove}
    />
  );
}

/**
 * The chosen step's body, in the right panel's Step tab (its head is `WorkflowStepHead`, above the tabs): its facts
 * and its one Input | Output box.
 */
export function WorkflowStepPanel(props: {
  nodeId: string;
  /** An agent step: its model calls are counted in its agent run, not always on the step. */
  callsModel?: boolean;
  run: NodeRun | undefined;
  view: NodeView | undefined;
  /** This node's `listRunSteps` rows. */
  steps: readonly StepRow[];
  stepsError: ApiErrorBody | null;
  onRetrySteps(): void;
  /** False for a summary-only run (or one whose data has gone): input, output and log are not kept. */
  dataKept: boolean;
  over: boolean;
  /** The box's tab the person chose, if they chose one (`?io=`). */
  io: IoTab | null;
  onIo(io: IoTab): void;
  /** How many of the log's rows are this step's, and the button that shows only those. */
  logCount: number;
  onShowLog(): void;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const { run, dataKept } = props;
  const state = props.view?.state ?? run?.state ?? "waiting";
  const pendingActionId = props.view?.pendingActionId ?? null;
  const progress = props.view?.progress ?? null;
  const totals = nodeTotals(run);
  const attempts = run?.attempts ?? [];
  // The agent runs an agent step's items started: each item's `run` (M08 `agent.published`), from the rows' `outputs`
  // and the attempts' events. One place per component (runs step 2f, the PO's decision): the step-level link shows
  // only when exactly one item names a run; with two or more, each item's row in the Output box links to its own.
  const stepRuns = props.callsModel ? [...new Set([...props.steps.flatMap((row) => childRunsOf(row)), ...attempts.flatMap((a) => runsNamedIn(a.output))])] : [];
  const agentRun = stepRuns.length === 1 ? stepRuns[0] : null;
  const usage = useAgentUsage(agentRun);
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "medium" });
  const byAttempt = new Map(props.steps.map((s) => [attemptKey(s), s]));
  // The attempt the box shows: the person's pick, else the last one (the one that counted).
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = attempts.find((a) => attemptKey(a) === picked) ?? attempts.at(-1);
  const row = chosen ? byAttempt.get(attemptKey(chosen)) : undefined;
  // A step's input is in its events only: a step row carries none (M09 `Step`).
  const input = chosen?.input;
  const output = chosen?.output !== undefined ? chosen.output : row?.hasOutput ? row.output : undefined;
  const outputItems = stepRuns.length > 1 && output !== undefined ? itemsOf(output, chosen?.itemIndex ?? null) : undefined;
  const working = state === "running" || state === "waiting_for_person";
  const tab = ioFor(props.io, { working, hasOutput: output !== undefined });
  const headingId = stepHeadingId(props.nodeId);

  const notReached = t(props.over ? "runs.workflow.panel.not_reached" : "runs.workflow.panel.not_started");
  const missing = (which: "input" | "output"): IoContent => {
    if (!dataKept) return { empty: t("runs.workflow.panel.data_not_kept") };
    if (!chosen) return { empty: state === "skipped" ? t("run_page.io.skipped") : notReached };
    if (which === "output" && working) return { empty: t("run_page.io.still_working") };
    return { empty: t(which === "input" ? "run_page.io.no_input" : "run_page.io.no_output") };
  };

  return (
    <div className="flex flex-1 flex-col gap-stack-md p-inset-md">
      {progress && (
        <div className="grid gap-1">
          <span data-testid="node-progress" className="text-sm text-fg-muted">
            {t("runs.workflow.items_progress", { done: progress.done, total: progress.total })}
          </span>
          {/* Items through a per-item step: the one fraction known while it works (progress A). */}
          {state === "running" && progress.total > 0 && <ProgressBar value={progress.done / progress.total} label={t("runs.workflow.items_progress", { done: progress.done, total: progress.total })} className="max-w-xs" />}
        </div>
      )}
      {props.stepsError && (
        <div data-testid="node-steps-error" className="grid gap-2">
          <p className="text-sm text-fg">{t("runs.workflow.panel.steps_unavailable")}</p>
          <ApiErrorMessage error={props.stepsError} />
          <Button variant="secondary" size="sm" className="w-fit" onClick={props.onRetrySteps}>
            {t("runs.workflow.panel.retry")}
          </Button>
        </div>
      )}
      {pendingActionId && state === "waiting_for_person" && (
        <ActionLink href={`/runs/pending/${encodeURIComponent(pendingActionId)}`} data-testid="node-pending-action" className="w-fit text-sm underline">
          {t("runs.workflow.panel.answer_request")}
        </ActionLink>
      )}
      {state === "skipped" && run?.skipReason && (
        <p className="text-sm text-fg-muted" data-testid="node-skip-reason">
          {i18n.exists(`runs.workflow.skip_reason.${run.skipReason}`) ? t(`runs.workflow.skip_reason.${run.skipReason}`) : t("runs.workflow.skip_reason.other")}
        </p>
      )}
      {attempts.length > 0 && (
        <dl className={FACTS_CLASS}>
          <Fact label={t("runs.workflow.panel.started")} testId="node-started">
            {totals.startedAt ? time.format(new Date(totals.startedAt)) : "—"}
          </Fact>
          <Fact label={t("runs.workflow.panel.tokens")} testId="node-tokens">
            {props.callsModel ? <StepTokens runs={stepRuns.length} usage={usage.data} loading={usage.isPending && agentRun !== null} /> : <TokensWords callsModel={false} />}
          </Fact>
          {agentRun && usage.data?.model && (
            <Fact label={t("runs.workflow.panel.model")} testId="node-model">
              {usage.data.model}
            </Fact>
          )}
          <Fact label={t("runs.workflow.panel.retries")} testId="node-retries">
            {totals.retries}
          </Fact>
        </dl>
      )}
      {agentRun && (
        // A plain link: one history entry, and Back returns to this step (ph3b, "Open its agent run").
        <ActionLink href={`/runs/${encodeURIComponent(agentRun)}`} data-testid="node-agent-run" className="w-fit text-sm font-medium underline">
          {t("run_page.step.open_agent_run")}
          <ArrowRight aria-hidden />
        </ActionLink>
      )}
      {attempts.length === 1 && <AttemptError attempt={attempts[0]} />}
      {attempts.length > 1 && (
        <fieldset className="grid gap-1">
          <legend className="mb-1 text-sm font-semibold text-fg">{t("runs.workflow.panel.attempts")}</legend>
          <ol className="grid gap-1">
            {attempts.map((a) => {
              const key = attemptKey(a);
              const on = chosen !== undefined && attemptKey(chosen) === key;
              // Its own row's time, once it ended (review #285 P2-C); none when the row has no timing.
              const its = byAttempt.get(key);
              const ms = its ? stepRowsMs([its], 0, false) : null;
              return (
                <li key={key} data-testid="node-attempt" className={cn("grid gap-1 rounded-md border border-border p-2", on && "border-border-strong bg-selected")}>
                  <label className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <input type="radio" name={`${headingId}-attempt`} checked={on} onChange={() => setPicked(key)} className="accent-[var(--oaf-color-accent)]" />
                    <span className="font-medium text-fg">{a.itemIndex === null ? t("runs.workflow.panel.all_items") : t("runs.workflow.panel.item", { index: a.itemIndex + 1 })}</span>
                    <span className="text-fg-muted">{t("runs.workflow.panel.attempt", { attempt: a.attempt })}</span>
                    <StatusBadge state={a.state} />
                    {ms !== null && <span className="text-fg-muted">{formatDuration(ms, i18n.language)}</span>}
                  </label>
                  <AttemptError attempt={a} />
                </li>
              );
            })}
          </ol>
        </fieldset>
      )}
      {attempts.length === 0 && state !== "skipped" && <p className="text-sm text-fg-muted">{notReached}</p>}
      {dataKept && props.logCount > 0 && (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-fg-muted" data-testid="node-log-count">
          <span className="inline-flex items-center gap-1.5">
            <ListFilter aria-hidden className="size-icon-sm" />
            {t("run_page.step.log_lines", { count: props.logCount })}
          </span>
          <Button variant="link" size="link" className="text-caption" onClick={props.onShowLog} data-testid="node-show-log">
            {t("run_page.step.show_only")}
          </Button>
        </p>
      )}
      {!dataKept && (
        <p role="note" data-testid="node-data-not-kept" className="rounded-md border border-border bg-surface-muted p-2 text-sm text-fg">
          {t("runs.workflow.panel.data_not_kept")}
        </p>
      )}
      <IoBox
        input={dataKept && input !== undefined ? { value: input } : missing("input")}
        output={dataKept && output !== undefined ? { value: output } : missing("output")}
        outputItems={dataKept ? outputItems : undefined}
        tab={tab}
        onTab={props.onIo}
      />
      {agentRun && tab === "output" && dataKept && (
        // Two records of one result, linked to each other (the user's decision 3): the agent run's answer.
        <p data-testid="step-output-agent-answer" className="text-sm text-fg-muted">
          {t("run_page.step.output_also")}{" "}
          {/* eslint-disable-next-line oaf/control-target -- a link inside a sentence: inline text, the size of its words */}
          <Link href={`/runs/${encodeURIComponent(agentRun)}#${ANSWER_HEADING}`} className="font-medium text-accent underline underline-offset-4">
            {t("run_page.step.output_agent_answer")}
          </Link>
        </p>
      )}
    </div>
  );
}

/**
 * The items a step's output holds, numbered as the run numbers them, each with the agent run it names: an attempt over
 * one item is that item (`itemIndex`). Otherwise the output is the answers of the items that succeeded, in item order,
 * then an error item (`{error: {item_index}}`) for each item that failed (oaf-orchestrator `finish_children`,
 * `_complete`): an error item is its `item_index`, and the answers take the other numbers in order. When the error
 * items do not say which items failed, the answers' numbers are not known, so they get no link rather than a wrong
 * one. Items kept by reference are not listed.
 */
function itemsOf(output: unknown, itemIndex: number | null): IoItem[] {
  const isItem = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
  let items: Record<string, unknown>[];
  if (Array.isArray(output)) items = output.filter(isItem);
  else if (isItem(output) && Object.values(output).every(Array.isArray)) items = Object.values(output).flat().filter(isItem);
  else items = isItem(output) && !("ref" in output) ? [output] : [];
  if (items.length === 1 && itemIndex !== null) return [{ n: itemIndex + 1, value: items[0], run: runsNamedIn(items[0])[0] ?? null }];
  const failedAt = (item: Record<string, unknown>) => (isItem(item.error) ? item.error.item_index : undefined);
  const failed = items.filter((item) => isItem(item.error)).map(failedAt);
  const known = failed.every((at) => typeof at === "number" && Number.isInteger(at) && at >= 0 && at < items.length) && new Set(failed).size === failed.length;
  const free = Array.from({ length: items.length }, (_, at) => at).filter((at) => !failed.includes(at));
  let next = 0;
  return items.map((value, at) => {
    if (isItem(value.error)) {
      const index = failedAt(value);
      return { n: known && typeof index === "number" ? index + 1 : at + 1, value, run: null };
    }
    return { n: known ? free[next++] + 1 : at + 1, value, run: known ? (runsNamedIn(value)[0] ?? null) : null };
  });
}

/**
 * Tokens the service does not report here: a step or run that calls no model called none; where an agent step is, its
 * model calls are counted in its agent run, so here they are only not reported (reviews #279 and #285).
 */
export function TokensWords({ callsModel }: { callsModel: boolean }) {
  const t = useT();
  return <>{callsModel ? t("runs.workflow.panel.tokens_not_reported") : t("runs.workflow.panel.no_tokens")}</>;
}
