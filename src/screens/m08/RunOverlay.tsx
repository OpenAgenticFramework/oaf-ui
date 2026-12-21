// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A run on the workflow page's canvas** (canvas design note, section 3): the run the picker names, drawn
 * on the same stage as the workflow, read-only. The run page stays the record of the run; this is where it
 * is seen on its diagram.
 *
 * - **The graph is the one the run ran** (`usePinnedGraph`: its version, or the test snapshot of the draft),
 *   in `run` mode. Above it one line: "Ran on v2 · current is v3" when the two differ (decision 13), the
 *   run's failure words once when it failed, and "Open the run page".
 * - **Each step says its state in the run's words, with its time** (`RunStepMeta`): "Working · 12 s"
 *   (ticking), "Done · 16 s", "Failed · 3 s", "Needs you" with a link to answer it, "Skipped" only for a step
 *   the run skipped, and "Not reached" for one it never reached once it is over (oaf-ui#175). A step that
 *   runs once per item adds "3 of 10 items". The canvas and the list view draw the same meta.
 * - Nothing here touches the draft or the edit lock: "No run" draws the editable graph again as it was.
 * - Feedback states: the read shows the loading bar and "Loading the run" after 300 ms; a failure on the
 *   line has its icon and is said politely when it arrives (a status mounted with the line); a run stopped
 *   by a limit is a warning, not a failure (approved 7c). Steps waiting on a person say "Needs you".
 */
import { CircleAlert, TimerOff } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, type Ref } from "react";
import { useTranslation } from "react-i18next";
import type { Run } from "../../api/runs";
import { asErrorBody } from "../../api/errors";
import { Canvas, CanvasOutline, DefaultNodeContent, type CanvasHandle, type CanvasNodeContentProps, type NodeKind } from "../../ds/canvas";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Loading } from "../../ds/patterns/Loading";
import { StatusBadge, type RunNodeState } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { formatDuration, useRunForCanvas, type CanvasRun } from "../m09/recentRuns";
import { failureOf, ownWordsOf } from "../m09/runStatus";
import { causeText, ShowInTimeline } from "../m09/CauseWords";
import { failureCause } from "../m09/failureCause";
import { limitOf } from "../m09/trace";
import type { Workflow } from "./workflows";

/** The run's words for each node state (`runs.status.*`, decision 9); `null`: the node state's own. */
const RUN_WORD: Record<RunNodeState, string | null> = {
  waiting: null,
  running: "runs.status.running",
  done: "runs.status.succeeded",
  failed: "runs.status.failed",
  waiting_for_person: "ds.needs_you",
  skipped: null,
};

const RunContext = createContext<CanvasRun | null>(null);

/** The words a node's badge says: the state's word, its time when it has one. Shared by both views. */
export function useStepWords(nodeId: string): { state: RunNodeState; label: string; pendingActionId: string | null; progress: { done: number; total: number } | null } | null {
  const t = useT();
  const { i18n } = useTranslation();
  const run = useContext(RunContext);
  const view = run?.views[nodeId];
  if (!run || !view) return null;
  const { state } = view;
  const word = state === "waiting" && run.over ? t("runs.workflow.not_reached") : RUN_WORD[state] ? t(RUN_WORD[state]) : t(`status.${state}`);
  const ms = run.timing[nodeId];
  const timed = (state === "running" || state === "done" || state === "failed") && ms !== undefined;
  return { state, label: timed ? t("workflowCanvas.run_picker.node_timing", { state: word, time: formatDuration(ms, i18n.language) }) : word, pendingActionId: view.pendingActionId, progress: view.progress };
}

/** A step's inside in run mode: the canvas's own, without the state's badge (the meta says it in the run's words). */
export function RunStepContent(props: CanvasNodeContentProps) {
  return <DefaultNodeContent {...props} state={undefined} />;
}

/** A step's state, time, items and request, in the node on the canvas and on its row in the list. */
export function RunStepMeta({ node }: CanvasNodeContentProps) {
  const t = useT();
  const words = useStepWords(node.id);
  if (!words) return null;
  return (
    <div className="grid justify-items-start gap-1" data-testid="run-step" data-state={words.state}>
      <StatusBadge state={words.state} label={words.label} />
      {words.progress && words.state === "running" && (
        <span data-testid="node-items" className="text-xs text-fg-muted">
          {t("runs.workflow.items_progress", { done: words.progress.done, total: words.progress.total })}
        </span>
      )}
      {words.pendingActionId && (
        <Link href={`/runs/pending/${encodeURIComponent(words.pendingActionId)}`} className="nodrag nopan text-xs text-accent underline underline-offset-4" data-testid="node-answer">
          {t("workflowCanvas.run_picker.answer")}
        </Link>
      )}
    </div>
  );
}

/**
 * The run's failure in words, once: the failed step's error code in the catalogue's words (and the
 * exception type when the event carries one), else the reason's when this build has words for it.
 */
function failureWords(run: Run, canvasRun: CanvasRun, t: ReturnType<typeof useT>, exists: (key: string) => boolean): string | null {
  const failure = failureOf(run, canvasRun.events);
  if (!failure) return null;
  const own = ownWordsOf(failure, canvasRun.events);
  if (own) return causeText(t, exists, own.code, failureCause(canvasRun.events)?.exceptionType ?? null);
  const key = `errors.${failure.error.code}`;
  return exists(key) ? t(key) : null;
}

export interface RunOverlayProps {
  runId: string;
  workflow: Pick<Workflow, "id" | "name" | "published_version">;
  kinds: readonly NodeKind[];
  /** The list view ("View as list", and the first view on a phone). */
  listView: boolean;
  canvasRef?: Ref<CanvasHandle>;
  /** Hears the run each time it is read, for the picker's words. */
  onRun?(run: Run): void;
}

export function RunOverlay({ runId, workflow, kinds, listView, canvasRef, onRun }: RunOverlayProps) {
  const t = useT();
  const { i18n } = useTranslation();
  const canvasRun = useRunForCanvas(runId);
  const { run, graph, pinned, states } = canvasRun;
  useEffect(() => {
    if (run) onRun?.(run);
  }, [run, onRun]);

  const ran = run?.definition.version ?? null;
  const current = workflow.published_version ?? null;
  const versionLine = !run ? null : run.test ? t("workflowCanvas.run_picker.ran_on_test") : ran !== null && current !== null && ran !== current ? t("workflowCanvas.run_picker.ran_on", { ran, current }) : null;
  // A run stopped by a limit names the limit (the run page's words for it) when the failure has none of its own.
  const limit = run?.status === "timed_out" ? limitOf(run, canvasRun.events) : null;
  const limitWords = limit !== null && i18n.exists(`runs.trace.limit.${limit}`) ? t(`runs.trace.limit.${limit}`) : null;
  const failed = run ? (failureWords(run, canvasRun, t, (key) => i18n.exists(key)) ?? limitWords) : null;
  const label = t("workflowCanvas.run_picker.canvas_label", { name: workflow.name });
  // Only nodes the run's graph has: a state for a node it does not have would never be drawn.
  const shared = useMemo(
    () => (graph ? { graph, kinds, mode: "run" as const, label, nodeComponent: RunStepContent, nodeMeta: RunStepMeta } : null),
    [graph, kinds, label],
  );

  return (
    <RunContext.Provider value={canvasRun}>
      <div className="oaf-wf-page__runline" role="group" aria-label={t("workflowCanvas.run_picker.line")} data-testid="canvas-run-line" data-run={runId} data-run-status={run?.status}>
        {versionLine && <span data-testid="canvas-run-version">{versionLine}</span>}
        {failed &&
          (run?.status === "timed_out" ? (
            <span aria-hidden className="inline-flex items-center gap-inline-xs text-warning" data-testid="canvas-run-failure" data-tone="warning">
              <TimerOff aria-hidden className="fb-tilt-once size-4 shrink-0" />
              {t("workflowCanvas.run_picker.timed_out_because", { reason: failed })}
            </span>
          ) : (
            <span aria-hidden className="inline-flex items-center gap-inline-xs text-danger" data-testid="canvas-run-failure" data-tone="danger">
              <CircleAlert aria-hidden className="fb-pop size-4 shrink-0" />
              {t("workflowCanvas.run_picker.failed_because", { reason: failed })}
            </span>
          ))}
        {/* The same words for assistive technology, in a status mounted with the line: said once, politely, when the run fails. */}
        <span role="status" className="sr-only" data-testid="canvas-run-said">
          {failed && t(run?.status === "timed_out" ? "workflowCanvas.run_picker.timed_out_because" : "workflowCanvas.run_picker.failed_because", { reason: failed })}
        </span>
        {/* A code step's failure: the run page, opened on that step's rows in its timeline (no dialog, decision 20). */}
        {run?.status === "failed" && <ShowInTimeline runId={runId} cause={failureCause(canvasRun.events)} />}
        <Link href={`/runs/${encodeURIComponent(runId)}`} className="text-accent underline underline-offset-4" data-testid="canvas-run-open">
          {t("workflowCanvas.run_picker.open_run")}
        </Link>
      </div>
      {canvasRun.error && <ApiErrorMessage error={canvasRun.error} />}
      {run && (!pinned.drawable || pinned.isError) && (
        <div className="oaf-wf-page__list">
          <p className="text-sm text-fg-muted" data-testid="canvas-run-no-drawing">
            {t("workflowCanvas.run_picker.no_drawing")}
          </p>
          {pinned.isError && <ApiErrorMessage error={asErrorBody(pinned.error)} />}
        </div>
      )}
      {(!run || pinned.isLoading) && !canvasRun.error && (
        <div className="oaf-wf-page__list">
          <Loading thing={t("workflowCanvas.run_picker.loading_thing")} data-testid="canvas-run-loading" />
        </div>
      )}
      {shared &&
        (listView ? (
          <div className="oaf-wf-page__list" data-testid="canvas-run-list">
            {/* The meta says each state in the run's words, so the outline's own badge is left out. */}
            <CanvasOutline {...shared} />
          </div>
        ) : (
          <div className="oaf-wf-page__canvas" data-testid="canvas-run">
            {/* Opens at the reading size, as the workflow's own canvas does; a wider run is panned, and the step that
                needs attention (failed, waiting for a person, running) is brought into view. */}
            <Canvas {...shared} states={states} ref={canvasRef} startReadable attend />
          </div>
        ))}
    </RunContext.Provider>
  );
}
