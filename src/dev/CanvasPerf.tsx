// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `?canvas_perf`: the large-graph measurement of ADR 0008 *What this does not settle* (oaf-ui#26). A
 * 300-node workflow (20 columns of 15, each node connected to the one after it in its row and to the
 * row below) on the run view's canvas, fed run events at a fixed rate through the same path the run
 * page uses (`workflowRunModel` → `nodeStates` → `RunCanvas`), while every animation frame's time is
 * recorded.
 *
 * `window.__oafPerf.run({ seconds, perSecond })` starts it and resolves with the frame times (ms) and
 * how many events were applied; `measurements/canvas-large-graph.spec.ts` drives it and writes the
 * numbers. Development only: nothing here ships in the app bundle.
 */
import { useEffect, useMemo, useState } from "react";
import { FAKE_NODE_KINDS } from "../api/fake.workflows";
import type { RunEvent } from "../api/runs";
import type { WorkflowGraph } from "../ds/canvas";
import { RunCanvas } from "../screens/m09/RunCanvas";
import { nodeStates, resolveNodes, workflowRunModel } from "../screens/m09/workflowRun";

const COLS = 20;
const ROWS = 15;

export function largeGraph(): WorkflowGraph {
  const nodes: WorkflowGraph["nodes"] = [];
  const edges: WorkflowGraph["edges"] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const id = `n_${r}_${c}`;
      nodes.push({ id, kind: { slug: "data.set", version: 1 }, settings: {}, position: { x: c * 280, y: r * 140 }, mode: "per_item" });
      if (c > 0) edges.push({ from_node: `n_${r}_${c - 1}`, from_port: "main", to_node: id, to_port: "main" });
      if (r > 0 && c === 0) edges.push({ from_node: `n_${r - 1}_${COLS - 1}`, from_port: "main", to_node: id, to_port: "main" });
    }
  return { nodes, edges };
}

const noop = () => {};

interface PerfResult {
  frames: number[];
  events: number;
  nodes: number;
}

function event(seq: number, type: string, payload: Record<string, unknown>): RunEvent {
  return { id: `evt_${seq}`, run_id: "run_perf", seq, epoch: 1, type, time: new Date().toISOString(), actor: { kind: "system", id: "m09" }, tenant_id: null, scope: "tenant", payload, schema_version: 1 } as RunEvent;
}

export function CanvasPerf() {
  const graph = useMemo(() => largeGraph(), []);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const model = useMemo(() => workflowRunModel(events), [events]);
  const ids = useMemo(() => graph.nodes.map((n) => n.id), [graph]);
  const states = useMemo(() => nodeStates(resolveNodes(model, { nodeIds: ids, edges: graph.edges, steps: undefined, runSucceeded: false, actionStepId: null })), [ids, model, graph]);

  useEffect(() => {
    const run = ({ seconds, perSecond }: { seconds: number; perSecond: number }) =>
      new Promise<PerfResult>((resolve) => {
        const frames: number[] = [];
        let last = performance.now();
        let applied = 0;
        let seq = 0;
        let stopped = false;
        const tick = (now: number) => {
          frames.push(now - last);
          last = now;
          if (!stopped) requestAnimationFrame(tick);
        };
        requestAnimationFrame((now) => {
          last = now;
          requestAnimationFrame(tick);
        });
        // A pseudo-random walk over the nodes, the same on every run: each event starts the next
        // attempt of a node or ends its current one, as a run's step events do.
        let rng = 7;
        const open = new Map<string, string>();
        const timer = setInterval(() => {
          rng = (rng * 1103515245 + 12345) % 2147483648;
          const node = ids[rng % ids.length];
          seq += 1;
          const step = open.get(node);
          const next = step
            ? event(seq, "run.step.succeeded", { step_id: step, node_id: node, attempt: 1, output: [] })
            : event(seq, "run.step.started", { step_id: `stp_${seq}`, node_id: node, attempt: 1 });
          if (step) open.delete(node);
          else open.set(node, `stp_${seq}`);
          applied += 1;
          setEvents((prev) => [...prev, next]);
        }, 1000 / perSecond);
        setTimeout(() => {
          clearInterval(timer);
          stopped = true;
          resolve({ frames, events: applied, nodes: ids.length });
        }, seconds * 1000);
      });
    (window as unknown as { __oafPerf: { run: typeof run } }).__oafPerf = { run };
  }, [ids]);

  return (
    <div className="grid gap-2">
      <p data-testid="perf-events">{events.length}</p>
      <RunCanvas graph={graph} kinds={FAKE_NODE_KINDS} states={states} label="Large graph" onOpenNode={noop} />
    </div>
  );
}
