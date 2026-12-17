// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A draft run on the diagram** (slice C3c; proposal v1 section 4.7 and decision 20; PATTERNS.md "A run
 * moves along the diagram"): while a message to the draft works in Chat, the diagram marks where it is.
 *
 * - `RunTraceStore` carries the latest draft run (its run and events) from Chat to the diagram without
 *   re-rendering the page between them: the page holds the store, Chat writes it, and only the diagram
 *   reads it (`useRunTrace`), so an event redraws the lines, not the whole profile.
 * - `runHighlight` reads the steps (`traceOf`, the run page's own reading) onto the diagram's edges and nodes:
 *   the entry the message came in by (Conversation) is taken; each tool the agent called is an edge from
 *   the agent, "live" while the call is open, "run" once done, "failed" if it failed; while nothing else is
 *   open the agent itself is working (the edge in is live); a run that is done reaches the outputs; a run
 *   that failed outside a tool turns the edge into the agent red. Each node it used gets its state and timing
 *   (`nodes`): a tool its latest call's state and all its calls' time (from the events' times), the agent
 *   the run's own state and time, the way in and, once the run succeeded, the outputs done. Pure, so it is
 *   tested without a browser.
 * - **Every run is seen live for a moment** (oaf-ui#141, real-login pass A9). A short chat run (a few
 *   seconds) could go from queued to done between two reads, so the diagram never marked a live edge. The
 *   store shows a new run as working for at least `MIN_LIVE_MS` from the first time it hears of it: a run
 *   already over by then is held as working until that time is up, then shown as it ended.
 * - Any run of this page's Chat writes it: the draft's, the published version's (with or without
 *   conversation memory) and the input form's. The latest one is the diagram's.
 */
import { useSyncExternalStore } from "react";
import type { RunNodeState } from "../../ds/patterns/StatusBadge";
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

/**
 * What a run did in one node, said inside it as a badge with its timing (canvas design note, section 3):
 * "Done · 16 s", "Working · 12 s" ticking from `since`.
 */
export interface NodeRun {
  state: RunNodeState;
  /** How long it took, when known and over; `null` while it works or when the events do not say. */
  ms: number | null;
  /** While it works: when it started (epoch ms), so the badge can tick each second. */
  since?: number;
  /** It never finished because the run ended under it (a tool call), or the run was stopped (the agent). */
  stopped?: true;
}

export interface RunHighlight {
  /** By the diagram's edge key, `${from}>${to}`. */
  edges: Record<string, EdgeRun>;
  /** The node the run is working in now, if it still works. */
  live: string | null;
  /** The node the run failed in, if it failed. */
  failed: string | null;
  /** By node id: what the run did there. A node not named here the run has not used (yet). */
  nodes: Record<string, NodeRun>;
  /** The run is over: a node it did not use reads "Not used". */
  over: boolean;
}

export const edgeKey = (from: string, to: string) => `${from}>${to}`;

const time = (iso: string | null | undefined): number | null => {
  const at = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(at) ? at : null;
};

/**
 * Each tool's calls from the events, by tool id: their summed time (finished calls) and the start of the one
 * still open. A completion closes the open call with its `ledger_key`, else the last open call of its tool,
 * as `traceOf` pairs them.
 */
function toolTimes(events: readonly RunEvent[]): Map<string, { ms: number | null; openSince: number | null }> {
  const open = new Map<string, { key: string | null; at: number | null }[]>();
  const out = new Map<string, { ms: number | null; openSince: number | null }>();
  for (const event of events) {
    if (event.type !== "run.tool_call.started" && event.type !== "run.tool_call.completed") continue;
    const p = event.payload as Record<string, unknown>;
    const toolId = typeof p.tool_id === "string" && p.tool_id !== "" ? p.tool_id : null;
    if (toolId === null) continue;
    const key = typeof p.ledger_key === "string" && p.ledger_key !== "" ? p.ledger_key : null;
    const at = time(event.time);
    const calls = open.get(toolId) ?? [];
    open.set(toolId, calls);
    const row = out.get(toolId) ?? { ms: null, openSince: null };
    out.set(toolId, row);
    if (event.type === "run.tool_call.started") {
      calls.push({ key, at });
    } else {
      let i = -1;
      for (let j = calls.length - 1; j >= 0; j--) {
        if (key === null || calls[j].key === null || calls[j].key === key) {
          i = j;
          break;
        }
      }
      const call = i >= 0 ? calls.splice(i, 1)[0] : null;
      if (call?.at != null && at !== null) row.ms = (row.ms ?? 0) + Math.max(0, at - call.at);
    }
    row.openSince = calls.length > 0 ? calls[calls.length - 1].at : null;
  }
  return out;
}

export function runHighlight(data: AgentDiagramData, trace: LiveTrace | null): RunHighlight | null {
  if (!trace) return null;
  const { run, events } = trace;
  const over = isRunOver(run);
  // A message in Chat comes in by the conversation; a diagram without that node, by its first entry.
  const entry = data.inputs.find((n) => n.id === "in-conversation")?.id ?? data.inputs[0]?.id ?? null;
  const into = entry === null ? null : edgeKey(entry, "agent");
  const edges: Record<string, EdgeRun> = {};
  const nodes: Record<string, NodeRun> = {};
  if (into) edges[into] = "run";
  if (entry) nodes[entry] = { state: "done", ms: null };
  const tools = new Set(data.capabilities.map((n) => n.id));
  const times = toolTimes(events);
  let live: string | null = null;
  let failed: string | null = null;
  let asking = false;
  for (const step of traceOf(events)) {
    if (step.kind === "approval" && step.status === "open") asking = true;
    if (step.kind !== "tool") continue;
    const node = `cap-tool-${step.toolId}`;
    if (!tools.has(node)) continue;
    const state: EdgeRun = step.state === "running" && !over ? "live" : step.state === "failed" ? "failed" : "run";
    edges[edgeKey("agent", node)] = state;
    if (state === "live") live = node;
    // A later call of the same tool that went well clears an earlier failure of it.
    if (state === "failed") failed = node;
    else if (failed === node) failed = null;
    // The node says how its latest call went, and how long all its calls took.
    const took = times.get(step.toolId);
    if (state === "live") nodes[node] = { state: "running", ms: null, ...(took?.openSince != null ? { since: took.openSince } : {}) };
    else if (step.state === "running" || step.state === "stopped") nodes[node] = { state: "skipped", ms: took?.ms ?? null, stopped: true };
    else nodes[node] = { state: step.state === "failed" ? "failed" : "done", ms: took?.ms ?? null };
  }
  const started = time(run.started_at);
  const ended = time(run.ended_at);
  if (!over) {
    nodes.agent = { state: asking ? "waiting_for_person" : "running", ms: null, ...(started !== null ? { since: started } : {}) };
    if (live === null) {
      live = "agent";
      if (into) edges[into] = "live";
    }
    return { edges, live, failed: null, nodes, over };
  }
  const took = started !== null && ended !== null ? Math.max(0, ended - started) : null;
  if (run.status === "succeeded") {
    nodes.agent = { state: "done", ms: took };
    for (const out of data.outputs) {
      edges[edgeKey("agent", out.id)] = "run";
      nodes[out.id] = { state: "done", ms: null };
    }
    return { edges, live: null, failed: null, nodes, over };
  }
  // Stopped by a person: nothing failed, the path it took stays.
  if (run.status === "cancelled") {
    nodes.agent = { state: "skipped", ms: took, stopped: true };
    return { edges, live: null, failed: null, nodes, over };
  }
  // Failed or timed out: in the tool that failed last, else in the agent.
  nodes.agent = { state: "failed", ms: took };
  if (failed === null) {
    failed = "agent";
    if (into) edges[into] = "failed";
  }
  return { edges, live: null, failed, nodes, over };
}
