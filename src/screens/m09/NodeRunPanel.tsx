// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One node of a workflow run** (oaf-ui#26): its state, timing, tokens and retries; each attempt per
 * item; its input, output and log lines; and, while it waits for a person, a link to the request.
 *
 * Timing, tokens, attempts and errors come from the run's events (`workflowRun.ts`), so they are kept
 * for a summary-only run too. **Input, output and log lines are data** (M09 section 4): a summary-only
 * run stores none, and the panel says so in their place rather than showing empty boxes that read as a
 * step that produced nothing. Input and output come from the step's own `run.step.started` and
 * `run.step.succeeded` events (OpenAgenticFramework#652), with a `listRunSteps` row's as a fallback;
 * each is collapsed, masked and capped (`payload.ts`), with a copy button. A failure is shown by its
 * code through the catalogue, and the step's own error message beside it as text (never parsed).
 */
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ReactNode } from "react";
import { Button } from "../../ds/components/button";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { ProgressBar } from "../../ds/patterns/ProgressBar";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { quotableCode } from "./events";
import { formatDuration } from "./RunDetails";
import { nodeTotals, type NodeRun, type NodeView, type StepAttempt, type StepRow } from "./workflowRun";
import type { ApiErrorBody } from "../../api/errors";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useCopy } from "../../ds/patterns/copy";
import { payloadText } from "./payload";

/** A step's duration: milliseconds under a second (most platform steps), seconds and up after that. */
export function stepDuration(ms: number, language: string): string {
  if (ms < 1000) return new Intl.NumberFormat(language, { style: "unit", unit: "millisecond", unitDisplay: "short" }).format(Math.round(ms));
  return formatDuration(ms, language);
}

function Row({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className={DETAILS_ROW_CLASS}>
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd data-testid={testId} className="text-sm break-all text-fg">
        {children}
      </dd>
    </div>
  );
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

function Json({ value, label, testId }: { value: unknown; label: string; testId: string }) {
  const t = useT();
  const [copied, copy] = useCopy();
  const { text, truncated } = payloadText(value);
  return (
    <details data-testid={testId}>
      <summary className="cursor-pointer text-sm text-accent">{label}</summary>
      <div className="mt-1 grid gap-1">
        <Button variant="ghost" size="sm" className="w-fit" onClick={() => void copy(text)} aria-label={t("runs.workflow.panel.copy_named", { name: label })}>
          {copied ? (
            <>
              <DrawIcon icon={CircleCheck} className="text-success" />
              {t("runs.workflow.panel.copied")}
            </>
          ) : (
            t("runs.workflow.panel.copy")
          )}
        </Button>
        <pre tabIndex={0} role="group" aria-label={label} className="max-h-64 overflow-auto rounded-md bg-surface-muted p-2 font-mono text-xs whitespace-pre-wrap break-all text-fg">{text}</pre>
        {truncated && (
          <p data-testid="payload-truncated" className="text-xs text-fg-muted">
            {t("runs.workflow.panel.truncated")}
          </p>
        )}
      </div>
    </details>
  );
}

/** The longest error message the panel shows; the rest is in the copied output or the log. */
const MAX_MESSAGE_SHOWN = 1000;

function attemptKey(a: { stepId: string | null; itemIndex: number | null; attempt: number | null }) {
  return `${a.stepId ?? ""}:${a.itemIndex ?? "all"}:${a.attempt ?? 1}`;
}

function AttemptRow({ attempt, row, dataKept }: { attempt: StepAttempt; row: StepRow | undefined; dataKept: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const item = attempt.itemIndex === null ? t("runs.workflow.panel.all_items") : t("runs.workflow.panel.item", { index: attempt.itemIndex + 1 });
  // The step's own events first; a `listRunSteps` row's fields when the events carried none.
  const input = attempt.input !== undefined ? attempt.input : row?.hasInput ? row.input : undefined;
  const output = attempt.output !== undefined ? attempt.output : row?.hasOutput ? row.output : undefined;
  return (
    <li data-testid="node-attempt" className="grid gap-stack-sm border-b border-border pb-2 last:border-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-medium text-fg">{item}</span>
        <span className="text-fg-muted">{t("runs.workflow.panel.attempt", { attempt: attempt.attempt })}</span>
        <StatusBadge state={attempt.state} />
        {attempt.durationMs !== null && <span className="text-fg-muted">{stepDuration(attempt.durationMs, i18n.language)}</span>}
        {attempt.tokens !== null && <span className="text-fg-muted">{t("runs.workflow.panel.tokens_value", { count: attempt.tokens })}</span>}
      </div>
      {(attempt.errorCode !== null || attempt.errorMessage !== null) && (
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
      )}
      {dataKept && input !== undefined && <Json value={input} label={t("runs.workflow.panel.input")} testId="node-input" />}
      {dataKept && output !== undefined && <Json value={output} label={t("runs.workflow.panel.output")} testId="node-output" />}
    </li>
  );
}

export function NodeRunPanel(props: {
  nodeId: string;
  kindLabel: string | null;
  run: NodeRun | undefined;
  /** What the view resolved for this node: state, the request it waits on, items so far. */
  view: NodeView | undefined;
  /** This node's `listRunSteps` rows. */
  steps: readonly StepRow[];
  /** Why `listRunSteps` could not be read, when it could not; the panel offers a retry. */
  stepsError: ApiErrorBody | null;
  onRetrySteps(): void;
  /** False for a summary-only run (or one whose data has gone): input, output and log are not kept. */
  dataKept: boolean;
  /** The run has ended: a step that never started was not reached, rather than not yet run. */
  over?: boolean;
  onClose(): void;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const { run, dataKept } = props;
  const state = props.view?.state ?? run?.state ?? "waiting";
  const pendingActionId = props.view?.pendingActionId ?? null;
  const progress = props.view?.progress ?? null;
  const totals = nodeTotals(run);
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "medium" });
  const byAttempt = new Map(props.steps.map((s) => [attemptKey(s), s]));
  const headingId = `node-run-${props.nodeId}`;
  const took = totals.startedAt && totals.endedAt ? Date.parse(totals.endedAt) - Date.parse(totals.startedAt) : null;

  return (
    <section aria-labelledby={headingId} data-testid="node-run-panel" data-node={props.nodeId} className="grid content-start gap-3 rounded-lg border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="grid gap-1">
          <h3 id={headingId} className="text-base font-semibold break-all text-fg">
            {t("runs.workflow.panel.title", { name: props.nodeId })}
          </h3>
          {props.kindLabel && <p className="text-sm text-fg-muted">{props.kindLabel}</p>}
        </div>
        <Button variant="ghost" size="icon" aria-label={t("runs.workflow.panel.close")} onClick={props.onClose}>
          <X aria-hidden />
        </Button>
      </div>

      <span className="flex flex-wrap items-center gap-2">
        <StatusBadge state={state} label={state === "waiting_for_person" ? t("ds.needs_you") : undefined} />
        {progress && (
          <span data-testid="node-progress" className="text-sm text-fg-muted">
            {t("runs.workflow.items_progress", { done: progress.done, total: progress.total })}
          </span>
        )}
      </span>
      {/* Items through a per-item step: the one fraction known while it works (progress A). */}
      {progress && state === "running" && progress.total > 0 && (
        <ProgressBar value={progress.done / progress.total} label={t("runs.workflow.items_progress", { done: progress.done, total: progress.total })} className="max-w-xs" />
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

      {!run || run.attempts.length === 0 ? (
        state !== "skipped" && <p className="text-sm text-fg-muted">{t(props.over ? "runs.workflow.panel.not_reached" : "runs.workflow.panel.not_started")}</p>
      ) : (
        <>
          <dl className={DETAILS_CLASS}>
            <Row label={t("runs.workflow.panel.started")} testId="node-started">
              {totals.startedAt ? time.format(new Date(totals.startedAt)) : "—"}
            </Row>
            <Row label={t("runs.workflow.panel.ended")} testId="node-ended">
              {totals.endedAt ? time.format(new Date(totals.endedAt)) : t("runs.details.not_ended")}
            </Row>
            {took !== null && (
              <Row label={t("runs.workflow.panel.took")} testId="node-took">
                {stepDuration(took, i18n.language)}
              </Row>
            )}
            <Row label={t("runs.workflow.panel.tokens")} testId="node-tokens">
              {totals.tokens === null ? t("runs.workflow.panel.no_tokens") : t("runs.workflow.panel.tokens_value", { count: totals.tokens })}
            </Row>
            <Row label={t("runs.workflow.panel.retries")} testId="node-retries">
              {totals.retries}
            </Row>
          </dl>

          <h4 className="text-sm font-semibold text-fg">{t("runs.workflow.panel.attempts")}</h4>
          <ol className="grid gap-2">
            {run.attempts.map((a) => (
              <AttemptRow key={attemptKey(a)} attempt={a} row={byAttempt.get(attemptKey(a))} dataKept={dataKept} />
            ))}
          </ol>

          <h4 className="text-sm font-semibold text-fg">{t("runs.workflow.panel.log")}</h4>
          {!dataKept ? null : run.logs.length === 0 ? (
            <p className="text-sm text-fg-muted">{t("runs.workflow.panel.no_log")}</p>
          ) : (
            <ol data-testid="node-log" className="grid gap-1 font-mono text-xs text-fg">
              {run.logs.map((l, i) => (
                <li key={i} className="flex gap-2">
                  <time dateTime={l.time} className="text-fg-muted">
                    {time.format(new Date(l.time))}
                  </time>
                  <span className="break-all whitespace-pre-wrap">{l.line}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}

      {!dataKept && (
        <p role="note" data-testid="node-data-not-kept" className="rounded-md border border-border bg-surface-muted p-2 text-sm text-fg">
          {t("runs.workflow.panel.data_not_kept")}
        </p>
      )}
    </section>
  );
}
