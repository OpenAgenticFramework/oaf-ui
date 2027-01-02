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
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DefaultNodeContent, type CanvasNodeContentProps } from "../../ds/canvas";
import { StatusBadge, type RunNodeState } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import stepWords from "../../i18n/lazy/runStep.json";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { Link } from "../../shell/router";
import { formatDuration, useNodeTiming, useNow } from "./recentRuns";
import type { NodeView, StepRow, WorkflowRunModel } from "./workflowRun";

addCatalogue(stepWords);
addCatalogue(runsScreenWords);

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
    if (changed.length > 0) {
      this.version += 1;
      for (const l of this.clockListeners) l();
    }
    for (const id of changed) for (const l of this.listeners.get(id) ?? []) l();
  }

  get(id: string): StepEntry | undefined {
    return this.entries.get(id);
  }

  /** The clock's last reading (`RunStepsProvider`'s `clock`), for what is drawn against the run's time (the timeline). */
  now = Date.now();
  /** Moves with every change of any step's words: what reads them all (`useStepLabels`) redraws on it. */
  version = 0;
  entryIds(): string[] {
    return [...this.entries.keys()];
  }
  private readonly clockListeners = new Set<() => void>();

  tick(now: number): void {
    if (now === this.now) return;
    this.now = now;
    this.version += 1;
    for (const l of this.clockListeners) l();
  }

  subscribeClock(listener: () => void): () => void {
    this.clockListeners.add(listener);
    return () => this.clockListeners.delete(listener);
  }

  subscribe(id: string, listener: () => void): () => void {
    const set = this.listeners.get(id) ?? new Set();
    set.add(listener);
    this.listeners.set(id, set);
    return () => set.delete(listener);
  }
}

const StepsContext = createContext<StepsStore | null>(null);

/**
 * Gives the steps drawn inside it their words, from `source`; a new source tells only the steps whose words changed.
 *
 * With `clock` the provider keeps the time itself (runs step 2, review of #264): each node's time is read from the
 * run's model again every second while `ticking`, here and nowhere above, so a tick redraws the steps that are
 * working and what reads the clock (`useStepsNow`), never the panels around them. Its `steps`, the run's step rows once
 * read, give each step's time from their own timing (review #285 P2-C).
 */
export function RunStepsProvider({
  source,
  clock,
  children,
}: {
  source: Omit<RunStepsSource, "timing"> & Partial<Pick<RunStepsSource, "timing">>;
  clock?: { model: WorkflowRunModel; ticking: boolean; steps?: readonly StepRow[] };
  children: ReactNode;
}) {
  return clock ? (
    <ClockedSteps source={source} clock={clock}>
      {children}
    </ClockedSteps>
  ) : (
    <StepsSource source={{ ...source, timing: source.timing ?? {} }}>{children}</StepsSource>
  );
}

/**
 * Whether the run page's clock ticks: while the run goes on and one of its steps is working. A step that waits on a
 * person has no time to count each second, so a run that only waits keeps still (review of oaf-ui#264).
 */
export function clockTicks(model: WorkflowRunModel, over: boolean): boolean {
  if (over) return false;
  for (const row of model.nodes.values()) if (row.state === "running") return true;
  return false;
}

function ClockedSteps({ source, clock, children }: { source: Omit<RunStepsSource, "timing">; clock: { model: WorkflowRunModel; ticking: boolean; steps?: readonly StepRow[] }; children: ReactNode }) {
  const now = useNow(clock.ticking);
  const timing = useNodeTiming(source.views, clock.model, clock.ticking, now, clock.steps);
  const full = useMemo(() => ({ views: source.views, over: source.over, timing }), [source.views, source.over, timing]);
  return (
    <StepsSource source={full} now={now}>
      {children}
    </StepsSource>
  );
}

function StepsSource({ source, now, children }: { source: RunStepsSource; now?: number; children: ReactNode }) {
  const [store] = useState(() => {
    const s = new StepsStore();
    s.set(source);
    if (now !== undefined) s.now = now;
    return s;
  });
  // Before paint, so a step never shows the words of the poll before.
  useLayoutEffect(() => store.set(source), [store, source]);
  useLayoutEffect(() => {
    if (now !== undefined) store.tick(now);
  }, [store, now]);
  return <StepsContext.Provider value={store}>{children}</StepsContext.Provider>;
}

/** Whether a `RunStepsProvider` is around: a canvas inside one reads its words instead of keeping its own. */
export function useHasRunSteps(): boolean {
  return useContext(StepsContext) !== null;
}

/** The provider's clock, for what is drawn against the run's time; redraws on each tick while the run goes on. */
export function useStepsNow(): number {
  const store = useContext(StepsContext);
  const subscribe = useCallback((l: () => void) => store?.subscribeClock(l) ?? (() => {}), [store]);
  return useSyncExternalStore(subscribe, () => store?.now ?? 0);
}

/** One step's time so far in ms, or null; redraws only when that step's words change. */
export function useStepMs(nodeId: string): number | null {
  const store = useContext(StepsContext);
  const subscribe = useCallback((l: () => void) => store?.subscribe(nodeId, l) ?? (() => {}), [store, nodeId]);
  return useSyncExternalStore(subscribe, () => store?.get(nodeId)?.ms ?? null);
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
  return { state: entry.state, label: labelOf(entry, t, i18n.language), pendingActionId: entry.pendingActionId, progress: entry.progress };
}

function labelOf(entry: StepEntry, t: ReturnType<typeof useT>, language: string): string {
  const { state, ms } = entry;
  const word = state === "waiting" && entry.over ? t("runs.workflow.not_reached") : RUN_WORD[state] ? t(RUN_WORD[state]) : t(`status.${state}`);
  const timed = (state === "running" || state === "done" || state === "failed") && ms !== null;
  return timed ? t("run_step.timing", { state: word, time: formatDuration(ms, language) }) : word;
}

/**
 * Every step's words at once ("Done · 1.4 s"), for the canvas's accessible names (review of #264): drawn again when
 * any step's words change or the clock ticks, so only what holds it (the canvas) reads the clock this way.
 */
export function useStepLabels(): Readonly<Record<string, string>> {
  const t = useT();
  const { i18n } = useTranslation();
  const store = useContext(StepsContext);
  const subscribe = useCallback((l: () => void) => store?.subscribeClock(l) ?? (() => {}), [store]);
  const version = useSyncExternalStore(subscribe, () => store?.version ?? 0);
  return useMemo(() => {
    const out: Record<string, string> = {};
    if (!store) return out;
    for (const id of store.entryIds()) out[id] = labelOf(store.get(id)!, t, i18n.language);
    return out;
    // `version` stands for the store's contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, version, t, i18n.language]);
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
      {/* Set while a per-item step works, and on one a stopped run left with items not done. */}
      {words.progress && (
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
