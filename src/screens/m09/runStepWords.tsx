// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Each step of a run says its state in the run's words, with its time** (canvas design note, section 3), wherever
 * a run is drawn on its diagram: the run page's canvas (`RunCanvas`) and a run on the workflow page's canvas
 * (`RunOverlay`). One meta for both, so the two never say a step differently.
 *
 * - "Working · 12 s" (ticking while the run goes on), "Done · 16 s", "Failed · 3 s", "Needs you" with a link to
 *   answer it, "Skipped" only for a step the run skipped, "Waiting" for one not reached yet and "Not reached" for
 *   one it never reached once it is over (oaf-ui#175). A step that runs once per item adds "3 of 10 items".
 * - **Only the step whose words changed is drawn again.** The steps' words are held outside React's props: each
 *   step reads its own entry through `useSyncExternalStore`, and the store tells only the steps whose words
 *   changed, so the clock's tick redraws the steps that are working and a poll the steps that moved, never the
 *   rest (`measurements/canvas-large-graph.md`; the canvas's node cache keeps the others as they were).
 */
import { createContext, useCallback, useContext, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DefaultNodeContent, type CanvasNodeContentProps } from "../../ds/canvas";
import { StatusBadge, type RunNodeState } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import stepWords from "../../i18n/lazy/runStep.json";
import { Link } from "../../shell/router";
import { formatDuration } from "./recentRuns";
import type { NodeView } from "./workflowRun";

addCatalogue(stepWords);

/** What the steps' words are read from: each node's view, its time so far, and whether the run is over. */
export interface RunStepsSource {
  views: Readonly<Record<string, NodeView>>;
  /** Each node's time so far, in ms (`nodeDurationMs`); absent for a node that never started. */
  timing: Readonly<Record<string, number>>;
  over: boolean;
}

/** One step's part of the source: what its words are made of. */
interface StepEntry {
  state: RunNodeState;
  ms: number | null;
  over: boolean;
  pendingActionId: string | null;
  progress: { done: number; total: number } | null;
}

const keyOf = (e: StepEntry | undefined) => (e ? `${e.state}|${e.ms ?? ""}|${e.over}|${e.pendingActionId ?? ""}|${e.progress ? `${e.progress.done}/${e.progress.total}` : ""}` : "");

/** The steps' entries, each kept as one object while its words stay the same, telling only the steps that changed. */
class StepsStore {
  private entries = new Map<string, StepEntry>();
  private readonly listeners = new Map<string, Set<() => void>>();

  set(source: RunStepsSource): void {
    const next = new Map<string, StepEntry>();
    const changed: string[] = [];
    for (const [id, view] of Object.entries(source.views)) {
      const entry: StepEntry = { state: view.state, ms: source.timing[id] ?? null, over: source.over, pendingActionId: view.pendingActionId, progress: view.progress };
      const prev = this.entries.get(id);
      if (keyOf(prev) === keyOf(entry)) next.set(id, prev!);
      else {
        next.set(id, entry);
        changed.push(id);
      }
    }
    for (const id of this.entries.keys()) if (!next.has(id)) changed.push(id);
    this.entries = next;
    for (const id of changed) for (const l of this.listeners.get(id) ?? []) l();
  }

  get(id: string): StepEntry | undefined {
    return this.entries.get(id);
  }

  subscribe(id: string, listener: () => void): () => void {
    const set = this.listeners.get(id) ?? new Set();
    set.add(listener);
    this.listeners.set(id, set);
    return () => set.delete(listener);
  }
}

const StepsContext = createContext<StepsStore | null>(null);

/** Gives the steps drawn inside it their words, from `source`; a new source tells only the steps whose words changed. */
export function RunStepsProvider({ source, children }: { source: RunStepsSource; children: ReactNode }) {
  const [store] = useState(() => {
    const s = new StepsStore();
    s.set(source);
    return s;
  });
  // Before paint, so a step never shows the words of the poll before.
  useLayoutEffect(() => store.set(source), [store, source]);
  return <StepsContext.Provider value={store}>{children}</StepsContext.Provider>;
}

/** The run's words for each node state (`runs.status.*`, decision 9); `null`: the node state's own. */
const RUN_WORD: Record<RunNodeState, string | null> = {
  waiting: null,
  running: "runs.status.running",
  done: "runs.status.succeeded",
  failed: "runs.status.failed",
  waiting_for_person: "ds.needs_you",
  skipped: null,
};

/** The words a node's badge says: the state's word, its time when it has one. Shared by the drawing and the list. */
export function useStepWords(nodeId: string): { state: RunNodeState; label: string; pendingActionId: string | null; progress: { done: number; total: number } | null } | null {
  const t = useT();
  const { i18n } = useTranslation();
  const store = useContext(StepsContext);
  const subscribe = useCallback((l: () => void) => store?.subscribe(nodeId, l) ?? (() => {}), [store, nodeId]);
  const entry = useSyncExternalStore(subscribe, () => store?.get(nodeId));
  if (!entry) return null;
  const { state, ms } = entry;
  const word = state === "waiting" && entry.over ? t("runs.workflow.not_reached") : RUN_WORD[state] ? t(RUN_WORD[state]) : t(`status.${state}`);
  const timed = (state === "running" || state === "done" || state === "failed") && ms !== null;
  return { state, label: timed ? t("run_step.timing", { state: word, time: formatDuration(ms, i18n.language) }) : word, pendingActionId: entry.pendingActionId, progress: entry.progress };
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
          {t("run_step.answer")}
        </Link>
      )}
    </div>
  );
}
