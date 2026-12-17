// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow run on M16's canvas in `"run"` mode (oaf-ui#26): the run's pinned graph, every node in
 * its state, read-only. One click on a node opens its panel; the list view (the canvas outline, in run
 * mode) is the keyboard and screen-reader path to the same panels (ADR 0008 point 5).
 *
 * Drawn at a size a person can read (oaf-ui#145, A10; `runLayout.ts`): the stage's width is measured,
 * the steps are drawn in as many bands as that width needs at a readable zoom, and the stage is as tall
 * as the bands. The bands snake, and at one column per band the steps form one column (oaf-ui#176): each
 * edge of a banded drawing leaves its step on the side that faces the next one (`FacingEdge`), the right
 * in a band that runs left to right, the left in one that runs back, the bottom when the next step is
 * below, so no edge loops round a step. A downward edge with other steps between its two (parallel branches
 * in one column) takes a lane beside the column instead (`downRoute`), so it never reads as a path through
 * them. The list view keeps the graph as it is.
 *
 * The canvas redraws only the nodes whose state changed (`Canvas`' node cache), so a run that sends
 * tens of events a second over hundreds of nodes keeps its frame time (`measurements/canvas-large-graph.md`).
 */
import { BaseEdge, getBezierPath, Position, useInternalNode, useStore, type EdgeProps, type ReactFlowState } from "@xyflow/react";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Canvas, CanvasOutline, DefaultNodeContent, NODE_HEIGHT, NODE_WIDTH, type CanvasNodeContentProps, type CanvasTarget, type NodeKind, type WorkflowGraph } from "../../ds/canvas";
import { StatusBadge, type RunNodeState } from "../../ds/patterns/StatusBadge";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";
import { bandedGraph, columnsFor, stageHeightFor } from "./runLayout";

type Progress = Readonly<Record<string, { done: number; total: number }>>;

/**
 * Each per-item node's "n of m", held outside React's props so that a change to one node's count
 * redraws that node alone: a node reads its own entry through `useSyncExternalStore`, and the store
 * tells only the nodes whose entry changed (the canvas's node cache keeps the rest as they were).
 */
class ProgressStore {
  private current: Progress = {};
  private readonly listeners = new Map<string, Set<() => void>>();
  set(next: Progress): void {
    const prev = this.current;
    this.current = next;
    for (const id of new Set([...Object.keys(prev), ...Object.keys(next)])) {
      if (this.key(prev, id) !== this.key(next, id)) for (const l of this.listeners.get(id) ?? []) l();
    }
  }
  private key(p: Progress, id: string): string {
    const v = p[id];
    return v ? `${v.done}/${v.total}` : "";
  }
  get(id: string): string {
    return this.key(this.current, id);
  }
  subscribe(id: string, listener: () => void): () => void {
    const set = this.listeners.get(id) ?? new Set();
    set.add(listener);
    this.listeners.set(id, set);
    return () => set.delete(listener);
  }
}

const ProgressContext = createContext<ProgressStore | null>(null);
/** Whether the run has ended: a node it never reached then reads "Not reached", not "Waiting". */
const OverContext = createContext(false);

/** A run node's inside: the default one, and its items so far while it is running once per item. */
function RunNodeContent(props: CanvasNodeContentProps) {
  const t = useT();
  const store = useContext(ProgressContext);
  const id = props.node.id;
  const subscribe = useCallback((l: () => void) => store?.subscribe(id, l) ?? (() => {}), [store, id]);
  const value = useSyncExternalStore(subscribe, () => store?.get(id) ?? "");
  const [done, total] = value ? value.split("/").map(Number) : [0, 0];
  const over = useContext(OverContext);
  const unreached = over && props.state === "waiting";
  return (
    <div className="grid gap-1">
      <DefaultNodeContent {...props} state={unreached ? undefined : props.state} />
      {unreached && <StatusBadge state="waiting" label={t("runs.workflow.not_reached")} />}
      {value && props.state === "running" && (
        <span data-testid="node-items" className="text-xs text-fg-muted">
          {t("runs.workflow.items_progress", { done, total })}
        </span>
      )}
    </div>
  );
}

/** A step's box on the stage, for the side an edge leaves it by. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Which sides an edge from `from` to `to` joins (oaf-ui#176): the bottom of `from` and the top of `to` when
 * `to` is below and they overlap across; `from`'s left and `to`'s right when `to` lies wholly to the left
 * (a band that runs back); otherwise the ports' own sides, right to left.
 */
export function facingSides(from: Box, to: Box): "down" | "back" | "ahead" {
  const overlapAcross = to.x < from.x + from.width && from.x < to.x + to.width;
  if (overlapAcross && to.y >= from.y + from.height) return "down";
  if (to.x + to.width <= from.x) return "back";
  return "ahead";
}

/** How far right of the column a lane runs, and the radius of its corners. */
export const LANE_OFFSET = 28;
const CORNER = 8;

/**
 * How a downward edge goes (canvas review round 1): `straight` from the bottom of `from` to the top of `to`
 * when no other step lies across the line between them; else `lane`, out of `from`'s right side, down a lane
 * beside the column, and into `to`'s right side, so the line never crosses a sibling step.
 */
export function downRoute(from: Box, to: Box, others: readonly Box[]): "straight" | "lane" {
  const fromX = from.x + from.width / 2;
  const toX = to.x + to.width / 2;
  const left = Math.min(fromX, toX);
  const right = Math.max(fromX, toX);
  const top = from.y + from.height;
  const bottom = to.y;
  const between = others.some((b) => b.x <= right && left <= b.x + b.width && b.y < bottom && top < b.y + b.height);
  return between ? "lane" : "straight";
}

/** The lane path: right from `from`'s side to the lane, down it, and left into `to`'s side, corners rounded. */
export function lanePath(from: Box, to: Box, sourceY: number): string {
  const laneX = Math.max(from.x + from.width, to.x + to.width) + LANE_OFFSET;
  const sx = from.x + from.width;
  const tx = to.x + to.width;
  const ty = to.y + to.height / 2;
  return [
    `M ${sx} ${sourceY}`,
    `L ${laneX - CORNER} ${sourceY}`,
    `Q ${laneX} ${sourceY} ${laneX} ${sourceY + CORNER}`,
    `L ${laneX} ${ty - CORNER}`,
    `Q ${laneX} ${ty} ${laneX - CORNER} ${ty}`,
    `L ${tx} ${ty}`,
  ].join(" ");
}

const boxesOf = (state: ReactFlowState) => state.nodeLookup;

/**
 * An edge of the banded run drawing: one path from its source to its target, on the sides that face each
 * other (`facingSides`), or down a lane beside the column when other steps lie between (`downRoute`). It keeps the canvas's class (the calm flow towards the target, `oaf-edge-flow`,
 * set on the edge by `Canvas`) and its arrowhead, so the direction reads with and without motion.
 */
export function FacingEdge(props: EdgeProps) {
  const source = useInternalNode(props.source);
  const target = useInternalNode(props.target);
  const boxOf = (node: typeof source): Box | null =>
    node ? { ...node.internals.positionAbsolute, width: node.measured.width ?? NODE_WIDTH, height: node.measured.height ?? NODE_HEIGHT } : null;
  const from = boxOf(source);
  const to = boxOf(target);
  const sides = from && to ? facingSides(from, to) : "ahead";
  const lookup = useStore(boxesOf);
  const others: Box[] = [];
  if (sides === "down") for (const [id, node] of lookup) if (id !== props.source && id !== props.target) others.push(boxOf(node)!);
  const route = sides === "down" && from && to ? downRoute(from, to, others) : null;
  const [path] =
    route === "lane" && from && to
      ? [lanePath(from, to, props.sourceY)]
      : route === "straight" && from && to
        ? getBezierPath({ sourceX: from.x + from.width / 2, sourceY: from.y + from.height, sourcePosition: Position.Bottom, targetX: to.x + to.width / 2, targetY: to.y, targetPosition: Position.Top })
        : sides === "back" && from && to
          ? getBezierPath({ sourceX: from.x, sourceY: props.sourceY, sourcePosition: Position.Left, targetX: to.x + to.width, targetY: props.targetY, targetPosition: Position.Right })
          : getBezierPath({ sourceX: props.sourceX, sourceY: props.sourceY, sourcePosition: props.sourcePosition, targetX: props.targetX, targetY: props.targetY, targetPosition: props.targetPosition });
  return <BaseEdge id={props.id} path={path} markerEnd={props.markerEnd} style={props.style} interactionWidth={props.interactionWidth} />;
}

/** The stage's height before its width is known, and where nothing is laid out. */
const DEFAULT_STAGE = 480;

export function RunCanvas(props: {
  graph: WorkflowGraph;
  kinds: readonly NodeKind[];
  states: Readonly<Record<string, RunNodeState>>;
  /** Per-item nodes still running: items ended well of items known. */
  progress?: Progress;
  label: string;
  /** The run has ended (nodes it never reached say so). */
  over?: boolean;
  onOpenNode(nodeId: string): void;
}) {
  const t = useT();
  const [view, setView] = useState<"drawing" | "list">("drawing");
  const [store] = useState(() => new ProgressStore());
  const progress = props.progress;
  useEffect(() => store.set(progress ?? {}), [store, progress]);
  const { onOpenNode } = props;
  // Stable while the host's callback is, so a poll that changes one node's state redraws only it.
  const onOpen = useCallback((target: CanvasTarget) => {
    if (target.type === "node") onOpenNode(target.id);
  }, [onOpenNode]);
  const shared = { graph: props.graph, kinds: props.kinds, mode: "run" as const, states: props.states, onOpen, label: props.label, nodeComponent: RunNodeContent };
  // The stage's width, read before the first paint and again when it changes; 0 where nothing is laid
  // out (a test's document), which draws the graph as it is.
  const stage = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    // A new width changes the stage's height, which this observer sees too: the state is set on the
    // next frame, and only for a new width, so the observer never loops on its own change.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setWidth((w) => (w === el.clientWidth ? w : el.clientWidth)));
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [view]);
  const perBand = width ? columnsFor(width) : Infinity;
  const drawn = useMemo(() => (Number.isFinite(perBand) ? bandedGraph(props.graph, perBand) : props.graph), [props.graph, perBand]);
  const height = width ? stageHeightFor(drawn, width) : DEFAULT_STAGE;
  return (
    <ProgressContext.Provider value={store}>
    <OverContext.Provider value={props.over ?? false}>
    <div className="grid gap-2">
      <div role="group" aria-label={t("runs.workflow.view_label")} className="flex gap-2">
        <Button size="sm" variant={view === "drawing" ? "primary" : "secondary"} aria-pressed={view === "drawing"} onClick={() => setView("drawing")}>
          {t("runs.workflow.view_drawing")}
        </Button>
        <Button size="sm" variant={view === "list" ? "primary" : "secondary"} aria-pressed={view === "list"} onClick={() => setView("list")}>
          {t("runs.workflow.view_list")}
        </Button>
      </div>
      {view === "drawing" ? (
        <div ref={stage} style={{ height }} data-testid="run-canvas" data-bands={Number.isFinite(perBand) && drawn !== props.graph ? "" : undefined}>
          {/* Never fitted smaller than a step can be read at (oaf-ui#142, A10): a run too wide for the stage
              is drawn in bands (oaf-ui#145, A10). A new band count draws afresh, so the fit is redone. */}
          {width !== null && <Canvas key={String(perBand)} {...shared} graph={drawn} readableZoom attend edgeComponent={drawn !== props.graph ? FacingEdge : undefined} />}
        </div>
      ) : (
        <CanvasOutline {...shared} />
      )}
    </div>
    </OverContext.Provider>
    </ProgressContext.Provider>
  );
}
