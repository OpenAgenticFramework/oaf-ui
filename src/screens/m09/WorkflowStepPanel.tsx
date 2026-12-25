// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One step of a workflow run, in the right panel** (runs step 2, ph3; it replaces the panel beside the drawing,
 * oaf-ui#26): the head (`StepPanelHead`), what only this panel says, and the step's one Input | Output box.
 *
 * - **Facts**: when it started, its tokens and its retries. Its time is in its state ("Done · 38 s"), its log lines
 *   are in the bottom panel: here only how many there are, and "Show only these", which filters the log to them.
 * - **Each attempt per item**, when there is more than one: its state, time, tokens and error, as a choice of which
 *   attempt the box shows. A single attempt's error is shown under the facts.
 * - **Input and output are data** (M09 section 4): a summary-only run keeps none, and the box says so instead of
 *   reading as a step that produced nothing. They come from the step's own `run.step.started` and
 *   `run.step.succeeded` events (OpenAgenticFramework#652), with a `listRunSteps` row's as a fallback.
 * - A failure is shown by its code through the catalogue, and the step's own message beside it as text (never
 *   parsed); a step waiting for a person links to its request; a skipped one says why.
 */
import { ArrowRight, CircleAlert, ListFilter } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { ProgressBar } from "../../ds/patterns/ProgressBar";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { quotableCode } from "./events";
import { childRunsOf, runsNamedIn } from "./parentStep";
import { ANSWER_HEADING } from "./RunIoRows";
import { IoBox, type IoContent, type IoItem } from "./IoBox";
import { formatDuration } from "./recentRuns";
import { ioFor, type IoTab } from "./runSelection";
import { useStepWords } from "./runStepWords";
import { Fact, FACTS_CLASS, StepPanelHead } from "./StepPanelHead";
import { nodeTotals, type NodeRun, type NodeView, type StepAttempt, type StepRow } from "./workflowRun";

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

/** The step's words on the diagram ("Running · 32 s"), ticking with the canvas's clock. */
function StepBadge({ nodeId, fallback }: { nodeId: string; fallback: NodeView["state"] }) {
  const t = useT();
  const words = useStepWords(nodeId);
  const state = words?.state ?? fallback;
  return <StatusBadge state={state} label={words?.label ?? (state === "waiting_for_person" ? t("ds.needs_you") : undefined)} />;
}

export function WorkflowStepPanel(props: {
  nodeId: string;
  kindLabel: string | null;
  /** An agent step: its model calls are counted in its agent run, not always on the step. */
  callsModel?: boolean;
  /** The step's place among the run's steps, from 0, and how many there are. */
  index: number;
  total: number;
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
  onBack(): void;
  onMove(by: -1 | 1): void;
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
  const headingId = `step-${props.nodeId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

  const notReached = t(props.over ? "runs.workflow.panel.not_reached" : "runs.workflow.panel.not_started");
  const missing = (which: "input" | "output"): IoContent => {
    if (!dataKept) return { empty: t("runs.workflow.panel.data_not_kept") };
    if (!chosen) return { empty: state === "skipped" ? t("run_page.io.skipped") : notReached };
    if (which === "output" && working) return { empty: t("run_page.io.still_working") };
    return { empty: t(which === "input" ? "run_page.io.no_input" : "run_page.io.no_output") };
  };

  return (
    <section aria-labelledby={headingId} data-testid="node-run-panel" data-node={props.nodeId} className="flex min-h-full flex-col">
      <StepPanelHead
        headingId={headingId}
        name={props.nodeId}
        kind={props.kindLabel}
        index={props.index}
        total={props.total}
        badge={<StepBadge nodeId={props.nodeId} fallback={state} />}
        onBack={props.onBack}
        onMove={props.onMove}
      />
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
          <Link href={`/runs/pending/${encodeURIComponent(pendingActionId)}`} data-testid="node-pending-action" className="w-fit text-sm text-accent underline underline-offset-4">
            {t("runs.workflow.panel.answer_request")}
          </Link>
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
              <TokensWords tokens={totals.tokens} callsModel={props.callsModel ?? false} />
            </Fact>
            <Fact label={t("runs.workflow.panel.retries")} testId="node-retries">
              {totals.retries}
            </Fact>
          </dl>
        )}
        {agentRun && (
          // A plain link: one history entry, and Back returns to this step (ph3b, "Open its agent run").
          <Link href={`/runs/${encodeURIComponent(agentRun)}`} data-testid="node-agent-run" className="inline-flex w-fit items-center gap-1 text-sm font-medium text-accent underline underline-offset-4">
            {t("run_page.step.open_agent_run")}
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        )}
        {attempts.length === 1 && <AttemptError attempt={attempts[0]} />}
        {attempts.length > 1 && (
          <fieldset className="grid gap-1">
            <legend className="mb-1 text-sm font-semibold text-fg">{t("runs.workflow.panel.attempts")}</legend>
            <ol className="grid gap-1">
              {attempts.map((a) => {
                const key = attemptKey(a);
                const on = chosen !== undefined && attemptKey(chosen) === key;
                return (
                  <li key={key} data-testid="node-attempt" className={cn("grid gap-1 rounded-md border border-border p-2", on && "border-accent")}>
                    <label className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <input type="radio" name={`${headingId}-attempt`} checked={on} onChange={() => setPicked(key)} className="accent-[var(--oaf-color-accent)]" />
                      <span className="font-medium text-fg">{a.itemIndex === null ? t("runs.workflow.panel.all_items") : t("runs.workflow.panel.item", { index: a.itemIndex + 1 })}</span>
                      <span className="text-fg-muted">{t("runs.workflow.panel.attempt", { attempt: a.attempt })}</span>
                      <StatusBadge state={a.state} />
                      {a.durationMs !== null && <span className="text-fg-muted">{formatDuration(a.durationMs, i18n.language)}</span>}
                      {a.tokens !== null && <span className="text-fg-muted">{t("runs.workflow.panel.tokens_value", { count: a.tokens })}</span>}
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
            <Button variant="link" size="sm" className="h-auto px-0 text-caption" onClick={props.onShowLog} data-testid="node-show-log">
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
            <Link href={`/runs/${encodeURIComponent(agentRun)}#${ANSWER_HEADING}`} className="font-medium text-accent underline underline-offset-4">
              {t("run_page.step.output_agent_answer")}
            </Link>
          </p>
        )}
      </div>
    </section>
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
 * A step's or a run's tokens. None counted means no model was called, except where an agent step is: a workflow agent
 * step's model calls are counted in its agent run, so here they are only not reported (review #279).
 */
export function TokensWords({ tokens, callsModel }: { tokens: number | null; callsModel: boolean }) {
  const t = useT();
  if (tokens !== null) return <>{t("runs.workflow.panel.tokens_value", { count: tokens })}</>;
  return <>{callsModel ? t("runs.workflow.panel.tokens_not_reported") : t("runs.workflow.panel.no_tokens")}</>;
}
