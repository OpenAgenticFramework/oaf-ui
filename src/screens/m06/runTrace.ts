// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A draft run on the diagram** (slice C3c; proposal v1 section 4.7 and decision 20; PATTERNS.md "A run
 * moves along the diagram"): while a message to the draft works in Chat, the diagram marks where it is.
 *
 * - `RunTraceStore` carries the latest draft run (its run and events) from Chat to the diagram without
 *   re-rendering the page between them: the page holds the store, Chat writes it, and only the diagram
 *   reads it (`useRunTrace`), so an event redraws the lines, not the whole profile.
 * - `runHighlight` reads the steps (`traceOf`, the run page's own reading) onto the diagram's edges:
 *   the entry the message came in by (Conversation) is taken; each tool the agent called is an edge from
 *   the agent, "live" while the call is open, "run" once done, "failed" if it failed; while nothing else is
 *   open the agent itself is working (the edge in is live); a run that is done reaches the outputs; a run
 *   that failed outside a tool turns the edge into the agent red. Pure, so it is tested without a browser.
 * - **Every run is seen live for a moment** (oaf-ui#141, real-login pass A9). A short chat run (a few
 *   seconds) could go from queued to done between two reads, so the diagram never marked a live edge. The
 *   store shows a new run as working for at least `MIN_LIVE_MS` from the first time it hears of it: a run
 *   already over by then is held as working until that time is up, then shown as it ended.
 * - Any run of this page's Chat writes it: the draft's, the published version's (with or without
 *   conversation memory) and the input form's. The latest one is the diagram's.
 */
import { useSyncExternalStore } from "react";
import { isRunOver, type Run, type RunEvent } from "../../api/runs";
import { traceOf } from "../m09/trace";
import type { AgentDiagramData } from "./agentDiagramModel";

export interface LiveTrace {
  run: Run;
  events: readonly RunEvent[];
}

export interface RunTraceStore {
  get(): LiveTrace | null;
  set(next: LiveTrace | null): void;
  subscribe(listener: () => void): () => void;
}

/** How long a new run shows as working on the diagram at least, however fast it ends. */
export const MIN_LIVE_MS = 2000;

export function createRunTraceStore(minLiveMs = MIN_LIVE_MS): RunTraceStore {
  /** The latest read as written. */
  let latest: LiveTrace | null = null;
  /** What the diagram is shown: `latest`, or a run that ended too soon still held as working. */
  let shown: LiveTrace | null = null;
  let seen: { runId: string; at: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: LiveTrace | null) => {
    if (next === shown) return;
    shown = next;
    for (const listener of listeners) listener();
  };
  const show = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const trace = latest;
    if (trace === null || seen === null || !isRunOver(trace.run)) return publish(trace);
    const left = seen.at + minLiveMs - Date.now();
    if (left <= 0) return publish(trace);
    // Over before it was seen working long enough: working (its steps as they are) until the time is up.
    if (shown === null || shown.run.id !== trace.run.id || isRunOver(shown.run)) publish({ run: { ...trace.run, status: "running" }, events: trace.events });
    timer = setTimeout(show, left);
  };
  return {
    get: () => shown,
    set(next) {
      // The same read again (a re-render hears it twice) is not a change.
      if (next === latest || (next !== null && latest !== null && next.run === latest.run && next.events === latest.events)) return;
      latest = next;
      if (next !== null && seen?.runId !== next.run.id) seen = { runId: next.run.id, at: Date.now() };
      show();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const NONE: RunTraceStore = { get: () => null, set: () => undefined, subscribe: () => () => undefined };

/** The draft run the store holds now, re-rendering the caller when it changes. */
export function useRunTrace(store: RunTraceStore | undefined): LiveTrace | null {
  const s = store ?? NONE;
  return useSyncExternalStore(s.subscribe, s.get, s.get);
}

/** How a run took an edge: taken and over, on it now, or failed on it. */
export type EdgeRun = "run" | "live" | "failed";

export interface RunHighlight {
  /** By the diagram's edge key, `${from}>${to}`. */
  edges: Record<string, EdgeRun>;
  /** The node the run is working in now, if it still works. */
  live: string | null;
  /** The node the run failed in, if it failed. */
  failed: string | null;
}

export const edgeKey = (from: string, to: string) => `${from}>${to}`;

export function runHighlight(data: AgentDiagramData, trace: LiveTrace | null): RunHighlight | null {
  if (!trace) return null;
  const { run, events } = trace;
  const over = isRunOver(run);
  // A message in Chat comes in by the conversation; a diagram without that node, by its first entry.
  const entry = data.inputs.find((n) => n.id === "in-conversation")?.id ?? data.inputs[0]?.id ?? null;
  const into = entry === null ? null : edgeKey(entry, "agent");
  const edges: Record<string, EdgeRun> = {};
  if (into) edges[into] = "run";
  const tools = new Set(data.capabilities.map((n) => n.id));
  let live: string | null = null;
  let failed: string | null = null;
  for (const step of traceOf(events)) {
    if (step.kind !== "tool") continue;
    const node = `cap-tool-${step.toolId}`;
    if (!tools.has(node)) continue;
    const state: EdgeRun = step.state === "running" && !over ? "live" : step.state === "failed" ? "failed" : "run";
    edges[edgeKey("agent", node)] = state;
    if (state === "live") live = node;
    // A later call of the same tool that went well clears an earlier failure of it.
    if (state === "failed") failed = node;
    else if (failed === node) failed = null;
  }
  if (!over) {
    if (live === null) {
      live = "agent";
      if (into) edges[into] = "live";
    }
    return { edges, live, failed: null };
  }
  if (run.status === "succeeded") {
    for (const out of data.outputs) edges[edgeKey("agent", out.id)] = "run";
    return { edges, live: null, failed: null };
  }
  // Stopped by a person: nothing failed, the path it took stays.
  if (run.status === "cancelled") return { edges, live: null, failed: null };
  // Failed or timed out: in the tool that failed last, else in the agent.
  if (failed === null) {
    failed = "agent";
    if (into) edges[into] = "failed";
  }
  return { edges, live: null, failed };
}
