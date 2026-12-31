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
 *   the entry the message came in by (Conversation) is taken; each node the agent calls (a tool, Knowledge, a
 *   sub-agent) has a pair of edges, the call out and the result back (`toolMoments`): the call is live while it
 *   is in flight, the result from when it came back until the agent's next step, red while its latest result
 *   is an error; the rest of the time both are quiet. While nothing else is open the agent itself is working
 *   (on a result that came back, else on what came in, and then the edge in is live); a run that is done
 *   reaches the outputs; a run that failed outside a tool turns the edge into the agent red. Each node it used gets its state and timing
 *   (`nodes`): a tool its latest call's state and all its calls' time (from the events' times), the agent
 *   the run's own state and time, the way in and, once the run succeeded, the outputs done. Pure, so it is
 *   tested without a browser.
 * - **Every run is seen live for a moment** (oaf-ui#141, real-login pass A9). A short chat run (a few
 *   seconds) could go from queued to done between two reads, so the diagram never marked a live edge. The
 *   store shows a new run as working for at least `MIN_LIVE_MS` from the first time it hears of it: a run
 *   already over by then is held as working until that time is up, then shown as it ended.
 * - **The newest run keeps the diagram** (oaf-ui#150). Chat and the input form write the one store, each card
 *   on its own, so a slow read of an older run can arrive after a newer run's. Each of their writes carries the
 *   run's `order` (`useRunOrder`: taken when its card appeared, that is when the page learned the run exists),
 *   and a write ordered below the newest one written is left out, even after a cleared trace: an older run
 *   never takes the diagram back, nor shows as working again. A write without an order (the run picker's, which
 *   follows one run the person chose) is never left out.
 * - Any run of this page's Chat writes it: the draft's, the published version's (with or without
 *   conversation memory) and the input form's. The latest one is the diagram's.
 */
import { useState, useSyncExternalStore } from "react";
import type { RunNodeState } from "../../ds/patterns/StatusBadge";
import { isRunOver, type Run, type RunEvent } from "../../api/runs";
import { traceOf } from "../m09/trace";
import type { AgentDiagramData } from "./agentDiagramModel";

export interface LiveTrace {
  run: Run;
  events: readonly RunEvent[];
  /**
   * When the page learned of this run, among the runs written to the store (`useRunOrder`). A write ordered below
   * the newest one written is ignored; a write without an order never is.
   */
  order?: number;
  /**
   * This browser's clock minus the service's, as the store measured it (`createRunTraceStore`): add it to a
   * time the service wrote to read it on this clock. Unknown is 0.
   */
  clockOffsetMs?: number;
}

/** The newest event time in a read, on the service's clock. */
function newestEvent(events: readonly RunEvent[]): number | null {
  let newest: number | null = null;
  for (const e of events) {
    const at = Date.parse(e.time);
    if (Number.isFinite(at) && (newest === null || at > newest)) newest = at;
  }
  return newest;
}

export interface RunTraceStore {
  get(): LiveTrace | null;
  set(next: LiveTrace | null): void;
  subscribe(listener: () => void): () => void;
}

/** How long a new run shows as working on the diagram at least, however fast it ends. */
export const MIN_LIVE_MS = 2000;

let runOrders = 0;

/**
 * The order of a run card's run among this page's runs (`LiveTrace.order`): taken once, when the card first
 * renders, which is when the page learns the run's id; a card that appears later has a higher one.
 */
export function useRunOrder(): number {
  const [order] = useState(() => ++runOrders);
  return order;
}

export function createRunTraceStore(minLiveMs = MIN_LIVE_MS): RunTraceStore {
  /** The latest read as written. */
  let latest: LiveTrace | null = null;
  /** What the diagram is shown: `latest`, or a run that ended too soon still held as working. */
  let shown: LiveTrace | null = null;
  let seen: { runId: string; at: number } | null = null;
  /** The highest `order` written; kept through a cleared trace, so an older run does not come back after it. */
  let newestOrder: number | null = null;
  /**
   * The clock offset for the run on show. An event that arrives new is about "now" on the service's clock,
   * so the time it arrived here minus its own time is the offset plus the delay of the read; the smallest
   * such reading is the best one. The first read is history (its newest event may be minutes old) and
   * measures nothing.
   */
  let clock: { runId: string; newest: number | null; offset: number | null } | null = null;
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
    if (shown === null || shown.run.id !== trace.run.id || isRunOver(shown.run)) publish({ ...trace, run: { ...trace.run, status: "running" } });
    timer = setTimeout(show, left);
  };
  return {
    get: () => shown,
    set(next) {
      // The same read again (a re-render hears it twice) is not a change.
      if (next === latest || (next !== null && latest !== null && next.run === latest.run && next.events === latest.events)) return;
      if (next !== null) {
        // A run older than the newest one written is not the diagram's any more, however late its read arrives.
        if (next.order !== undefined) {
          if (newestOrder !== null && next.order < newestOrder) return;
          newestOrder = next.order;
        }
        const newest = newestEvent(next.events);
        if (clock?.runId !== next.run.id) clock = { runId: next.run.id, newest, offset: null };
        else if (newest !== null && (clock.newest === null || newest > clock.newest)) {
          const reading = Date.now() - newest;
          clock = { runId: clock.runId, newest, offset: clock.offset === null ? reading : Math.min(clock.offset, reading) };
        }
        if (clock.offset !== null) next = { ...next, clockOffsetMs: clock.offset };
      }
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

/**
 * Which edge of a tool's pair is the run's current moment (`toolMoments`): `call` (agent to tool) while the call
 * is in flight, `result` (tool to agent) from its result until the agent's next step.
 */
export type ToolMoment = "call" | "result";

export interface RunHighlight {
  /**
   * By the diagram's edge key, `${from}>${to}`. A node the agent calls (a tool, Knowledge, a sub-agent) has two
   * edges: the call `agent>node`, live while the call is in flight, and the result `node>agent`, live from the
   * result until the agent's next step, and failed while its latest result is an error. Neither is in here when
   * it is not the moment: the diagram draws the pair dim.
   */
  edges: Record<string, EdgeRun>;
  /** By node id: the nodes whose call or result is the run's current moment (`ToolMoment`). */
  moments: Record<string, ToolMoment>;
  /** The node the run is working in now, if it still works. */
  live: string | null;
  /** The node the run failed in, if it failed. */
  failed: string | null;
  /** By node id: what the run did there, where the events say so. */
  nodes: Record<string, NodeRun>;
  /**
   * Once the run is over, the nodes it provably did not use, which read "Not used": a tool it never called,
   * an input other than the one it came in by, the outputs of a run that did not succeed. A node the events
   * cannot speak for (knowledge without a knowledge call, a sub-agent, the allowed hosts) is never here: it
   * stays unmarked rather than claimed unused.
   */
  unused: string[];
  over: boolean;
}

export const edgeKey = (from: string, to: string) => `${from}>${to}`;

/**
 * The agent's next step after a result: another model call, a new call, a sub-agent, a question to a person, or
 * its output. Until one of these, the results that came back are what the agent is working on.
 */
const NEXT_STEP = new Set(["run.llm_call.started", "run.llm_call.completed", "run.tool_call.started", "run.child.started", "run.pending_action.created", "run.output.produced"]);
/** Nothing is in flight after these: the box stopped or the run ended (as `traceOf` reads them). */
const RUN_ENDED = new Set(["run.box.exited", "run.box.lost", "run.run.succeeded", "run.run.failed", "run.run.cancelled", "run.run.timed_out"]);

/**
 * **The current moment of each called node, from the events in order** (the call and result edges' state):
 *
 * - `run.tool_call.started` (or `run.child.started`) opens a call on its node: the call edge is the moment.
 * - `run.tool_call.completed` (or `run.child.resolved`) closes one and its result is on its way back: the result
 *   edge is the moment, failed when the completion carries an `error` (a child: an outcome other than succeeded or
 *   cancelled). An engine that sends only the completion gets the result moment alone.
 * - The agent's next step (`NEXT_STEP`) ends every result moment: the agent took them in. A call still open stays.
 * - The run's end (`RUN_ENDED`, or `over`) ends every moment: both edges of every pair go quiet.
 *
 * Calls side by side are counted per node, so two open calls to one tool keep its call edge live until both are
 * back. `failed` holds, by node, whether its latest result was an error, moment or not.
 */
export function toolMoments(
  events: readonly RunEvent[],
  nodeOfEvent: (event: RunEvent) => string | null,
  over: boolean,
): { moments: Record<string, ToolMoment>; failed: Record<string, boolean> } {
  const open = new Map<string, number>();
  const back = new Set<string>();
  const failed: Record<string, boolean> = {};
  for (const event of events) {
    if (RUN_ENDED.has(event.type)) {
      open.clear();
      back.clear();
      continue;
    }
    if (NEXT_STEP.has(event.type)) back.clear();
    const opens = event.type === "run.tool_call.started" || event.type === "run.child.started";
    const closes = event.type === "run.tool_call.completed" || event.type === "run.child.resolved";
    if (!opens && !closes) continue;
    const node = nodeOfEvent(event);
    if (node === null) continue;
    if (opens) {
      open.set(node, (open.get(node) ?? 0) + 1);
      continue;
    }
    const left = (open.get(node) ?? 0) - 1;
    if (left > 0) open.set(node, left);
    else open.delete(node);
    const p = event.payload as Record<string, unknown>;
    const error =
      event.type === "run.tool_call.completed" ? p.error !== null && p.error !== undefined : typeof p.outcome === "string" && p.outcome !== "succeeded" && p.outcome !== "cancelled";
    failed[node] = error;
    back.add(node);
  }
  const moments: Record<string, ToolMoment> = {};
  if (over) return { moments, failed };
  for (const node of back) moments[node] = "result";
  // A call in flight is its node's moment (a new call always follows the agent's next step).
  for (const node of open.keys()) moments[node] = "call";
  return { moments, failed };
}

const time = (iso: string | null | undefined): number | null => {
  const at = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(at) ? at : null;
};

/** The tool ids of a knowledge search (M06 knowledge: `knowledge.search`). */
const KNOWLEDGE_TOOL = /^knowledge\./;

/**
 * Each child run from the events, by its id: when it started and was resolved, and the sub-agent it ran
 * when the event names it (`child_agent_id`; today's events carry only `child_run_id`).
 */
function childRuns(events: readonly RunEvent[]): Map<string, { agentId: string | null; started: number | null; resolved: number | null }> {
  const out = new Map<string, { agentId: string | null; started: number | null; resolved: number | null }>();
  for (const event of events) {
    if (event.type !== "run.child.started" && event.type !== "run.child.resolved") continue;
    const p = event.payload as Record<string, unknown>;
    const id = typeof p.child_run_id === "string" && p.child_run_id !== "" ? p.child_run_id : null;
    if (id === null) continue;
    const row = out.get(id) ?? { agentId: null, started: null, resolved: null };
    if (typeof p.child_agent_id === "string" && p.child_agent_id !== "") row.agentId = p.child_agent_id;
    if (event.type === "run.child.started") row.started = time(event.time);
    else row.resolved = time(event.time);
    out.set(id, row);
  }
  return out;
}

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

/**
 * The input a run came in by, from the run itself: a trigger's run by that trigger, an API key's by the API
 * (a thread it continues too), a person's run (Chat, a test) or another thread's by the conversation. `known`
 * is false when the run does not say: then no input can be called unused. A known input the diagram does not
 * draw (a trigger since removed) is `known` with no node.
 */
function cameInBy(data: AgentDiagramData, run: Run): { known: boolean; node: string | null } {
  const drawn = (id: string) => (data.inputs.some((n) => n.id === id) ? id : null);
  const trigger = run.trigger?.id;
  if (trigger) return { known: true, node: drawn(`in-trigger-${trigger}`) };
  // An API key's run came in by startRun even when it continues a thread (`thread_key`): the API, not Chat.
  if (run.started_by?.kind === "api_key") return { known: true, node: drawn("in-api") };
  if (run.thread_id || run.started_by?.kind === "user") return { known: true, node: drawn("in-conversation") };
  return { known: false, node: null };
}

export function runHighlight(data: AgentDiagramData, trace: LiveTrace | null): RunHighlight | null {
  if (!trace) return null;
  const { run, events } = trace;
  const over = isRunOver(run);
  // The input it came in by when the run says (`cameInBy`). When it does not, it is drawn as Chat's are, by the
  // conversation (a diagram without that node, by its first entry), but no input is called unused.
  const origin = cameInBy(data, run);
  const entry = origin.known ? origin.node : (data.inputs.find((n) => n.id === "in-conversation")?.id ?? data.inputs[0]?.id ?? null);
  const into = entry === null ? null : edgeKey(entry, "agent");
  const edges: Record<string, EdgeRun> = {};
  const nodes: Record<string, NodeRun> = {};
  if (into) edges[into] = "run";
  if (entry) nodes[entry] = { state: "done", ms: null };
  const caps = new Set(data.capabilities.map((n) => n.id));
  // A tool call is its tool's node; a knowledge search, the Knowledge node when the tool has none of its own.
  const nodeOfTool = (toolId: string): string | null => {
    if (caps.has(`cap-tool-${toolId}`)) return `cap-tool-${toolId}`;
    if (KNOWLEDGE_TOOL.test(toolId) && caps.has("cap-knowledge")) return "cap-knowledge";
    return null;
  };
  const children = data.capabilities.filter((n) => n.id.startsWith("cap-child-")).map((n) => n.id);
  const childInfo = childRuns(events);
  // A child run is its sub-agent's node when the event names the agent, or when there is only one.
  const nodeOfChild = (childRunId: string): string | null => {
    const agentId = childInfo.get(childRunId)?.agentId;
    if (agentId && caps.has(`cap-child-${agentId}`)) return `cap-child-${agentId}`;
    return children.length === 1 ? children[0] : null;
  };
  const times = toolTimes(events);
  // A node's time is all its tools' calls together (the Knowledge node gathers every knowledge tool), and
  // while one is open its counter goes on from what the finished calls already took.
  const toolsOf = new Map<string, Set<string>>();
  for (const step of traceOf(events)) {
    if (step.kind !== "tool") continue;
    const at = nodeOfTool(step.toolId);
    if (at !== null) toolsOf.set(at, (toolsOf.get(at) ?? new Set()).add(step.toolId));
  }
  const nodeTime = (at: string): { ms: number | null; openSince: number | null } => {
    let ms: number | null = null;
    let openSince: number | null = null;
    for (const tool of toolsOf.get(at) ?? []) {
      const t = times.get(tool);
      if (t?.ms != null) ms = (ms ?? 0) + t.ms;
      if (t?.openSince != null) openSince = openSince === null ? t.openSince : Math.max(openSince, t.openSince);
    }
    return { ms, openSince };
  };
  // Client-clock times: the service's plus the measured offset.
  const offset = trace.clockOffsetMs ?? 0;
  const local = (at: number | null) => (at === null ? null : at + offset);
  let live: string | null = null;
  let failed: string | null = null;
  let asking = false;
  for (const step of traceOf(events)) {
    if (step.kind === "approval" && step.status === "open") asking = true;
    if (step.kind === "child") {
      const node = nodeOfChild(step.childRunId);
      if (node === null) continue;
      const info = childInfo.get(step.childRunId);
      const open = step.outcome === null;
      const ms = info?.started != null && info.resolved != null ? Math.max(0, info.resolved - info.started) : null;
      if (open && !over) {
        nodes[node] = { state: "running", ms: null, ...(info?.started != null ? { since: local(info.started)! } : {}) };
      } else if (open || step.outcome === "cancelled") {
        nodes[node] = { state: "skipped", ms, stopped: true };
      } else if (step.outcome === "succeeded") {
        nodes[node] = { state: "done", ms };
      } else {
        nodes[node] = { state: "failed", ms };
      }
      continue;
    }
    if (step.kind !== "tool") continue;
    const node = nodeOfTool(step.toolId);
    if (node === null) continue;
    const state: EdgeRun = step.state === "running" && !over ? "live" : step.state === "failed" ? "failed" : "run";
    if (state === "live") live = node;
    // A later call of the same tool that went well clears an earlier failure of it.
    if (state === "failed") failed = node;
    else if (failed === node) failed = null;
    // The node says how its latest call went, and how long all its calls took.
    const took = nodeTime(node);
    if (state === "live") nodes[node] = { state: "running", ms: null, ...(took.openSince != null ? { since: local(took.openSince)! - (took.ms ?? 0) } : {}) };
    else if (step.state === "running" || step.state === "stopped") nodes[node] = { state: "skipped", ms: took.ms, stopped: true };
    else nodes[node] = { state: step.state === "failed" ? "failed" : "done", ms: took.ms };
  }
  // Each called node's pair of edges: the one that is the moment live, a result that failed red (`toolMoments`).
  const nodeOfEvent = (event: RunEvent): string | null => {
    const p = event.payload as Record<string, unknown>;
    if (event.type.startsWith("run.child.")) return typeof p.child_run_id === "string" ? nodeOfChild(p.child_run_id) : null;
    return typeof p.tool_id === "string" && p.tool_id !== "" ? nodeOfTool(p.tool_id) : null;
  };
  const { moments, failed: resultFailed } = toolMoments(events, nodeOfEvent, over);
  for (const [node, wasError] of Object.entries(resultFailed)) if (wasError) edges[edgeKey(node, "agent")] = "failed";
  for (const [node, moment] of Object.entries(moments)) {
    if (moment === "call") edges[edgeKey("agent", node)] = "live";
    else if (!resultFailed[node]) edges[edgeKey(node, "agent")] = "live";
  }
  const started = time(run.started_at);
  const ended = time(run.ended_at);
  if (!over) {
    // Waiting is a person's turn, even before the approval's own event arrives.
    const waiting = asking || run.status === "waiting";
    nodes.agent = { state: waiting ? "waiting_for_person" : "running", ms: null, ...(started !== null ? { since: local(started)! } : {}) };
    // With nothing in flight the agent works: on a result that came back (that edge is the moment), else on what came in.
    if (live === null) {
      live = "agent";
      if (into && !Object.values(moments).includes("result")) edges[into] = "live";
    }
    return { edges, moments, live, failed: null, nodes, unused: [], over };
  }
  // Over: what it provably did not use. Tools it never called, the inputs it did not come in by; the outputs
  // join below unless it succeeded.
  const unused = [
    // Only when its way in is drawn: a trigger the diagram does not show (removed, or the triggers not read)
    // leaves the others unproven.
    ...(origin.known && origin.node !== null ? data.inputs.filter((n) => n.id !== entry).map((n) => n.id) : []),
    ...data.capabilities.filter((n) => n.id.startsWith("cap-tool-") && !nodes[n.id]).map((n) => n.id),
  ];
  const took = started !== null && ended !== null ? Math.max(0, ended - started) : null;
  if (run.status === "succeeded") {
    nodes.agent = { state: "done", ms: took };
    for (const out of data.outputs) {
      edges[edgeKey("agent", out.id)] = "run";
      nodes[out.id] = { state: "done", ms: null };
    }
    return { edges, moments, live: null, failed: null, nodes, unused, over };
  }
  unused.push(...data.outputs.map((n) => n.id));
  // Stopped by a person: nothing failed, the path it took stays.
  if (run.status === "cancelled") {
    nodes.agent = { state: "skipped", ms: took, stopped: true };
    return { edges, moments, live: null, failed: null, nodes, unused, over };
  }
  // Failed or timed out: in the tool that failed last, else in the agent.
  nodes.agent = { state: "failed", ms: took };
  if (failed === null) {
    failed = "agent";
    if (into) edges[into] = "failed";
  }
  return { edges, moments, live: null, failed, nodes, unused, over };
}
