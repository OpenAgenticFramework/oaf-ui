// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A run on the canvas of its workflow or agent** (canvas design note, section 3): what the run picker
 * lists, and what the page needs to draw the picked run.
 *
 * - `useRecentRuns`: the ten most recent runs of one workflow or agent (`listRuns?workflow_id=` or
 *   `?agent_id=`, limit 10), read again every 5 s while one of them has not ended.
 * - `useRunForCanvas`: one run and its events as they arrive (`useLiveRun`, the stream with the poll as
 *   its fallback), read into the run page's own model (`workflowRun.ts`, with the request it waits on
 *   from `getPendingAction` when the event does not name its step), so the page gets each node's
 *   state and timing in the same words as the run page. The clock ticks each second while the run goes on,
 *   so a working step's time moves.
 * - `usePinnedGraph`: the graph the run ran (its version, or the test snapshot of the draft), with the
 *   same query key as the run page, so both read it once.
 * - The address: `?run=<runId>` names the run drawn (`runFromUrl`, `writeRunToUrl`).
 */
import { type QueryFunctionContext, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { components } from "../../api/schema";
import { useLiveRun } from "../../api/poll";
import { readPage } from "../../api/paging";
import { useApi } from "../../api/react";
import { isRunOver, type Run, type RunEvent, type RunSummary } from "../../api/runs";
import type { ApiErrorBody } from "../../api/errors";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import type { RunPickerItem, RunPickerLabels } from "../../ds/patterns/RunPicker";
import type { RunNodeState } from "../../ds/patterns/StatusBadge";
import { Placement } from "../m15/placement";
import { isUnavailable } from "../shared/DefinitionUnavailable";
import { nodeStates, resolveNodes, stepRowsMs, workflowRunModel, type NodeRun, type NodeView, type StepRow, type WorkflowRunModel } from "./workflowRun";

type FrozenWorkflow = components["schemas"]["FrozenWorkflow"];
type DefinitionRef = components["schemas"]["DefinitionRef"];

/** How many runs the picker lists. */
export const RECENT_RUNS = 10;
/** How often the list is read again while one of its runs has not ended. */
export const RECENT_RUNS_REFRESH_MS = 5000;
/** How often it is read again while every run on it has ended: a run started elsewhere still appears. */
export const RECENT_RUNS_IDLE_MS = 15_000;

/** Whose runs: one workflow's or one agent's. */
export type RunOwner = { workflowId: string; agentId?: undefined } | { agentId: string; workflowId?: undefined };

export const recentRunsKey = (owner: RunOwner) => ["runs", "recent", owner.workflowId !== undefined ? { workflowId: owner.workflowId } : { agentId: owner.agentId }] as const;

/**
 * The ten most recent runs of `owner`, newest first: read again every 5 s while one of them goes on, every
 * 15 s otherwise (a run started by a trigger or from another tab), and when the window gets focus.
 */
export function useRecentRuns(owner: RunOwner, opts: { refreshMs?: number; idleMs?: number; enabled?: boolean } = {}) {
  const client = useApi();
  const refreshMs = opts.refreshMs ?? RECENT_RUNS_REFRESH_MS;
  const idleMs = opts.idleMs ?? RECENT_RUNS_IDLE_MS;
  return useQuery({
    queryKey: recentRunsKey(owner),
    enabled: opts.enabled ?? true,
    refetchOnWindowFocus: true,
    refetchInterval: (query) => (query.state.data?.some((run) => !isRunOver(run)) ? refreshMs : idleMs),
    // An empty page with more after it is read on from (`readPage`): not "no runs".
    queryFn: async (query: QueryFunctionContext): Promise<RunSummary[]> => {
      const filter = owner.workflowId !== undefined ? { limit: RECENT_RUNS, workflow_id: owner.workflowId } : { limit: RECENT_RUNS, agent_id: owner.agentId };
      const page = await readPage(
        async (cursor, signal) => {
          const { data, error } = await client.GET("/v1/runs", { params: { query: { ...filter, cursor } }, signal });
          if (!data) throw error;
          return data;
        },
        undefined,
        { query },
      );
      return page.items;
    },
  });
}

/** The run the address names (`?run=`), if any. */
export function runFromUrl(search: string): string | null {
  const run = new URLSearchParams(search).get("run");
  return run ? run : null;
}

/** Writes the run drawn into the address (or takes it out), as `?tab=` is kept: no new history entry. */
export function writeRunToUrl(runId: string | null): void {
  const url = new URL(window.location.href);
  if (runId) url.searchParams.set("run", runId);
  else url.searchParams.delete("run");
  window.history.replaceState(window.history.state, "", url);
}

/**
 * Whether the run named for a page is one of that page's own (canvas review round 1): `ok` once read and of
 * this workflow or agent; `foreign` of another one (nothing of it is drawn); `missing` for an id the service
 * does not know (404) or will not show this person (403), the same words for both so the page tells neither;
 * `pending` while it is read; `error` for any other refusal; `none` with no run named.
 */
export type RunCheckState = "none" | "pending" | "ok" | "foreign" | "missing" | "error";

export function useRunCheck(runId: string | null, owner: { kind: "workflow" | "agent"; id: string }): { state: RunCheckState; error: unknown } {
  const client = useApi();
  const read = useQuery({
    queryKey: ["run-owner", runId ?? ""],
    enabled: runId !== null,
    staleTime: Infinity,
    retry: false,
    queryFn: async (): Promise<Run | null> => {
      const { data, error } = await client.GET("/v1/runs/{run_id}", { params: { path: { run_id: runId! } } });
      if (data) return data;
      // Gone or not this person's, by its code: another refusal (two-factor enrolment needed, say) is an error that says so.
      if (isUnavailable("run", error)) return null;
      throw error;
    },
  });
  if (runId === null) return { state: "none", error: null };
  if (read.isError) return { state: "error", error: read.error };
  if (read.data === undefined) return { state: "pending", error: null };
  if (read.data === null) return { state: "missing", error: null };
  const own = read.data.definition.kind === owner.kind && read.data.definition.id === owner.id;
  return { state: own ? "ok" : "foreign", error: null };
}

/** Counts the browser's moves through history (`popstate`, which `navigate` also sends). */
let moves = 0;
const movers = new Set<() => void>();
if (typeof window !== "undefined")
  window.addEventListener("popstate", () => {
    moves += 1;
    for (const m of movers) m();
  });
function subscribeMoves(listener: () => void): () => void {
  movers.add(listener);
  return () => movers.delete(listener);
}

/**
 * A number that changes each time the address is moved by history (back, forward, or a link to the same page
 * with another `?run=` or `?tab=`), so a page reads its run and tab from the address again then. A page's
 * own `replaceState` does not move it.
 */
export function useAddressMoves(): number {
  return useSyncExternalStore(subscribeMoves, () => moves, () => 0);
}

/** Now, read again each `everyMs` while `active`; still otherwise (an ended run's times do not use it). */
export function useNow(active: boolean, everyMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [active, everyMs]);
  return now;
}

/**
 * How long a node took. With its `listRunSteps` rows (`rows`, the run page reads them), from their own timing only
 * (`stepRowsMs`, review #285 P2-C): a node whose rows have none has no time. Without rows (the workflow page's canvas
 * reads none), from when its step events were recorded: the first start to the last end. A node still working counts
 * up to `now`. `null` for a node that never started, or one whose end is not known. A step's events carry no
 * `duration_ms`: the service never sends it.
 */
export function nodeDurationMs(row: NodeRun | undefined, now: number, rows?: readonly StepRow[]): number | null {
  if (!row || row.attempts.length === 0) return null;
  const working = row.state === "running" || row.state === "waiting_for_person";
  if (rows) return stepRowsMs(rows, now, working);
  const start = Math.min(...row.attempts.map((a) => Date.parse(a.startedAt)));
  if (!Number.isFinite(start)) return null;
  if (working) return Math.max(0, now - start);
  const ends = row.attempts.map((a) => (a.endedAt === null ? NaN : Date.parse(a.endedAt)));
  if (ends.some((e) => !Number.isFinite(e))) return null;
  return Math.max(0, Math.max(...ends) - start);
}

/** "0.4 s", "12 s", "3 min 4 s", "1 h 2 min": short, and the same in English and Spanish. */
export function formatDuration(ms: number, language = "en"): string {
  if (ms < 10_000) return `${new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(Math.max(0, ms) / 1000)} s`;
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return total % 60 === 0 ? `${minutes} min` : `${minutes} min ${total % 60} s`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
}

/** One picked run as the canvas draws it. */
export interface CanvasRun {
  run: Run | undefined;
  events: readonly RunEvent[];
  error: ApiErrorBody | null;
  model: WorkflowRunModel;
  /** A workflow run's pinned graph, once read; `null` for an agent run or before it is read. */
  graph: WorkflowGraph | null;
  pinned: PinnedGraph;
  /** Each node of the graph: its state, the request it waits on, its items so far. */
  views: Record<string, NodeView>;
  states: Record<string, RunNodeState>;
  /** Each node's time so far, in ms (`nodeDurationMs`); absent for a node that never started. */
  timing: Record<string, number>;
  over: boolean;
}

/**
 * The run `runId` with its events as they arrive and, for a workflow run, the graph it ran; each node's
 * state and time read from them (without a graph: the nodes the events named). The clock ticks each second
 * while the run goes on.
 */
export function useRunForCanvas(runId: string): CanvasRun {
  const live = useLiveRun(runId);
  const { run, events, error } = live;
  const pinned = usePinnedGraph(run?.definition);
  const graph = pinned.graph;
  const over = run !== undefined && isRunOver(run);
  const model = useMemo(() => workflowRunModel(events), [events]);
  // The request the run waits on, read when the waiting event does not name its step (as the run page
  // does), so only the step that owns it reads "Needs you".
  const client = useApi();
  const wait = model.waiting;
  const action = useQuery({
    queryKey: ["pending-action", wait?.actionId ?? ""],
    enabled: wait !== null && wait.nodeId === null && wait.stepId === null,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/pending-actions/{action_id}", { params: { path: { action_id: wait!.actionId } } });
      if (!data) throw error;
      return data;
    },
  });
  const actionStepId = action.data && action.data.id === wait?.actionId ? (action.data.step_id ?? null) : null;
  const views = useMemo(
    () =>
      resolveNodes(model, {
        nodeIds: graph ? graph.nodes.map((n) => n.id) : [...model.nodes.keys()],
        edges: graph?.edges ?? [],
        steps: undefined,
        runSucceeded: run?.status === "succeeded",
        actionStepId,
      }),
    [model, graph, run?.status, actionStepId],
  );
  const states = useMemo(() => nodeStates(views), [views]);
  const timing = useNodeTiming(views, model, run !== undefined && !over);
  return { run, events, error, model, graph, pinned, views, states, timing, over };
}

/**
 * Each node's time so far (`nodeDurationMs`), in ms; absent for a node that never started. While `ticking` (a run
 * that goes on) the clock is read again each second, so a working step's time moves. The run page's canvas and a
 * run on the workflow page's canvas read it the same way (`runStepWords.tsx`); the run page passes its step rows
 * (`steps`), whose timing is then the only source.
 */
export function useNodeTiming(views: Readonly<Record<string, unknown>>, model: WorkflowRunModel, ticking: boolean, clock?: number, steps?: readonly StepRow[]): Record<string, number> {
  // A caller that keeps its own clock passes its reading; the hook's own clock then stays still.
  const own = useNow(ticking && clock === undefined);
  const now = clock ?? own;
  return useMemo(() => {
    const out: Record<string, number> = {};
    for (const id of Object.keys(views)) {
      const ms = nodeDurationMs(model.nodes.get(id), now, steps?.filter((r) => r.nodeId === id));
      if (ms !== null) out[id] = ms;
    }
    return out;
  }, [views, model, now, steps]);
}

/** The pinned graph as the run page draws it: laid out when its saved positions overlap (`Placement`). */
export function pinnedGraphOf(frozen: Pick<FrozenWorkflow, "nodes" | "edges">): WorkflowGraph {
  return new Placement().draw({ nodes: frozen.nodes, edges: frozen.edges } as unknown as WorkflowGraph);
}

/**
 * The graph a workflow run ran: its version (`getWorkflowVersion`) or, for a test of the draft, its
 * snapshot (`getWorkflowTestSnapshot`). The same key as the run page's, so the two share one read.
 */
export function usePinnedGraph(definition: DefinitionRef | undefined): PinnedGraph {
  const client = useApi();
  const workflowId = definition?.id ?? "";
  const snapshot = definition?.test_snapshot_id ?? null;
  const version = definition?.version ?? null;
  const drawable = definition !== undefined && definition.kind === "workflow" && (typeof snapshot === "string" ? snapshot !== "" : typeof version === "number");
  const pinned = useQuery({
    queryKey: ["workflow-frozen", workflowId, snapshot, version],
    enabled: drawable,
    staleTime: Infinity,
    retry: false,
    queryFn: async (): Promise<FrozenWorkflow> => {
      if (snapshot) {
        const { data, error } = await client.GET("/v1/workflows/{workflow_id}/test-snapshots/{snapshot_id}", { params: { path: { workflow_id: workflowId, snapshot_id: snapshot } } });
        if (!data) throw error;
        return data;
      }
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}/versions/{version}", { params: { path: { workflow_id: workflowId, version: version! } } });
      if (!data) throw error;
      return data.frozen;
    },
  });
  const graph = useMemo(() => (pinned.data ? pinnedGraphOf(pinned.data) : null), [pinned.data]);
  return { graph, drawable, isError: pinned.isError, error: pinned.error, isLoading: drawable && pinned.isPending };
}

/** What `usePinnedGraph` answers. */
export interface PinnedGraph {
  graph: WorkflowGraph | null;
  /** The run names a version or a snapshot to read. */
  drawable: boolean;
  isError: boolean;
  error: unknown;
  isLoading: boolean;
}

/** The picker's words, from the page's catalogue (`workflowCanvas.run_picker` or `agent_page.run_picker`). */
export function runPickerLabels(t: (key: string, values?: Record<string, unknown>) => string, ns: "workflowCanvas.run_picker" | "agent_page.run_picker"): RunPickerLabels {
  return {
    picker: t(`${ns}.picker`),
    recent: t(`${ns}.recent`),
    none: t(`${ns}.none`),
    noneShown: t(`${ns}.none_shown`),
    shown: (status, when) => t(`${ns}.shown`, { status, when }),
    version: (version) => t(`${ns}.version`, { version }),
    test: t(`${ns}.test`),
    notStarted: t(`${ns}.not_started`),
    allRuns: t(`${ns}.all_runs`),
    loading: t(`${ns}.loading`),
  };
}

/** The picker's options: the recent runs, and the run drawn first when it is not among them. */
export function pickerItems(recent: readonly RunSummary[] | undefined, drawn: Run | RunSummary | undefined): RunPickerItem[] {
  const item = (r: Run | RunSummary): RunPickerItem => ({ id: r.id, status: r.status, startedAt: r.started_at, version: r.test ? null : (r.definition.version ?? null), test: r.test });
  const list = (recent ?? []).map(item);
  if (drawn && !list.some((r) => r.id === drawn.id)) list.unshift(item(drawn));
  return list;
}
