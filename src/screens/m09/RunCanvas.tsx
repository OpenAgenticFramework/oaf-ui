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
 * **Each step says its state in the run's words, with its time** ("Done · 1.4 s", "Working · 12 s" ticking,
 * "Waiting", "Not reached" once the run is over, "3 of 10 items"): the meta a run on the workflow page's canvas
 * draws (`runStepWords.tsx`, `RunStepMeta`), on the drawing and in the list view alike.
 *
 * The canvas redraws only the nodes whose state changed (`Canvas`' node cache), and a step's words redraw only
 * that step (`RunStepsProvider`), so a run that sends tens of events a second over hundreds of nodes keeps its
 * frame time (`measurements/canvas-large-graph.md`).
 */
import { BaseEdge, getBezierPath, Position, useInternalNode, useStore, type EdgeProps, type ReactFlowState } from "@xyflow/react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, CanvasOutline, NODE_HEIGHT, NODE_WIDTH, type CanvasTarget, type NodeKind, type WorkflowGraph } from "../../ds/canvas";
import type { RunNodeState } from "../../ds/patterns/StatusBadge";
import { Button } from "../../ds/components/button";
import { useMediaQuery } from "../../ds/components/layoutShared";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { bandedGraph, fitIn } from "./runLayout";
import { RunStepContent, RunStepMeta, RunStepsProvider, useHasRunSteps, useStepLabels, type RunStepsSource } from "./runStepWords";
import type { NodeView } from "./workflowRun";

addCatalogue(runsScreenWords);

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
 * other (`facingSides`), or down a lane beside the column when other steps lie between (`downRoute`). It keeps the canvas's class (the calm dashes, flowing towards the target on hover, focus or a live run, `oaf-edge-flow`,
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
/** Where the run drawing is fitted to its pane rather than drawn readable (see RunCanvasBody). */
export const FIT_QUERY = "(max-width: 1439px)";
/** A phone: the Legend moves into the pane's head. */
const PHONE_QUERY = "(max-width: 599px)";

const DEFAULT_STAGE = 480;

export function RunCanvas(props: {
  graph: WorkflowGraph;
  kinds: readonly NodeKind[];
  states: Readonly<Record<string, RunNodeState>>;
  /**
   * What each step says (`RunStepMeta`): its view (state, the request it waits on, its items so far), its time and
   * whether the run is over. Left out, the words come from a `RunStepsProvider` around the canvas (the run page's,
   * which keeps the clock), or each step says its state alone.
   */
  steps?: RunStepsSource;
  label: string;
  onOpenNode(nodeId: string): void;
  /** The step the page shows in its panel: marked on its node and its row (`aria-current`). */
  current?: string | null;
  /** The pane's heading, drawn on the row of the Drawing | List switch. */
  heading?: ReactNode;
}) {
  const { states } = props;
  const stateOnly = useMemo<RunStepsSource>(() => {
    const views: Record<string, NodeView> = {};
    for (const [id, state] of Object.entries(states)) views[id] = { state, pendingActionId: null, progress: null };
    return { views, timing: {}, over: false };
  }, [states]);
  const outer = useHasRunSteps();
  if (props.steps || !outer)
    return (
      <RunStepsProvider source={props.steps ?? stateOnly}>
        <RunCanvasBody {...props} />
      </RunStepsProvider>
    );
  return <RunCanvasBody {...props} />;
}

/**
 * Every width opens on the drawing (wave 2 M2, the user's answer of 2026-12-28; ph3 opened a phone on the List): on a
 * phone it is drawn in bands one step wide, so the steps stack top to bottom with a connector between each
 * (`bandedGraph`, `FacingEdge`). The List is one tap away.
 */
function RunCanvasBody(props: Omit<Parameters<typeof RunCanvas>[0], "steps">) {
  const t = useT();
  const [view, setView] = useState<"drawing" | "list">("drawing");
  const { onOpenNode } = props;
  // Each step's state and time in words, for its accessible name: this canvas is what reads the clock.
  const nodeStatus = useStepLabels();
  // Stable while the host's callback is, so a poll that changes one node's state redraws only it.
  const onOpen = useCallback((target: CanvasTarget) => {
    if (target.type === "node") onOpenNode(target.id);
  }, [onOpenNode]);
  const shared = { graph: props.graph, kinds: props.kinds, mode: "run" as const, states: props.states, onOpen, label: props.label, nodeComponent: RunStepContent, nodeMeta: RunStepMeta, current: props.current ?? null };
  // The stage's width, read before the first paint and again when it changes; 0 where nothing is laid
  // out (a test's document), which draws the graph as it is.
  const stage = useRef<HTMLDivElement>(null);
  // The pane's room under its head: the drawing is fitted whole in it when a step stays readable (review #279).
  const pane = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const roomOf = () => pane.current?.clientHeight ?? 0;
    setWidth(el.clientWidth);
    setRoom(roomOf());
    if (typeof ResizeObserver === "undefined") return;
    // A new width changes the stage's height, which this observer sees too: the state is set on the
    // next frame, and only for a new size, so the observer never loops on its own change.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setWidth((w) => (w === el.clientWidth ? w : el.clientWidth));
        setRoom((r) => (r === roomOf() ? r : roomOf()));
      });
    });
    observer.observe(el);
    if (pane.current) observer.observe(pane.current);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [view]);
  // Below 1440 px (phones, small laptops) a drawing taller than its pane is fitted whole, down to zoom 0.6; from
  // 1440 up the steps stay at the readable 0.9 or more (oaf-ui#145, A10) and scroll. The PO's call (2c), open to
  // the user.
  const fitsPane = useMediaQuery(FIT_QUERY);
  // On a phone the Legend sits in the pane's head, beside Drawing / List, never over a step (wave 2 mockup, review 312).
  const phone = useMediaQuery(PHONE_QUERY);
  const [legendSlot, setLegendSlot] = useState<HTMLSpanElement | null>(null);
  const fit = width ? fitIn(props.graph, width, fitsPane ? room : 0) : null;
  const perBand = fit ? fit.perBand : Infinity;
  const drawn = useMemo(() => (Number.isFinite(perBand) ? bandedGraph(props.graph, perBand) : props.graph), [props.graph, perBand]);
  const height = fit ? fit.height : DEFAULT_STAGE;
  // Fitted to the pane (the whole drawing in view) or drawn readable (it scrolls): a change between them refits.
  const fitted = fitsPane && fit !== null && room > 0 && fit.height === Math.round(room);
  // A drawing once fitted keeps following its pane: the pane settles after opening, and a fit that no longer holds
  // leaves a remounted canvas fitted to the old size. One never fitted opens as before (A10 from 1440 px).
  const [wasFitted, setWasFitted] = useState(false);
  if (fitted && !wasFitted) setWasFitted(true);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-[52px] flex-none flex-wrap items-center gap-x-3 gap-y-2 border-b border-border py-2 ps-inset-md pe-inset-sm">
        {props.heading}
        <span className="flex-1" />
        <div role="group" aria-label={t("runs.workflow.view_label")} className="flex flex-wrap gap-2">
          <Button size="sm" variant={view === "drawing" ? "primary" : "secondary"} aria-pressed={view === "drawing"} onClick={() => setView("drawing")}>
            {t("runs.workflow.view_drawing")}
          </Button>
          <Button size="sm" variant={view === "list" ? "primary" : "secondary"} aria-pressed={view === "list"} onClick={() => setView("list")}>
            {t("runs.workflow.view_list")}
          </Button>
        </div>
        {phone && view === "drawing" && <span ref={setLegendSlot} className="contents" data-testid="run-legend-slot" />}
      </div>
      {view === "drawing" ? (
        // The drawing fills the pane; a run drawn taller than the pane scrolls in it.
        <div ref={pane} className="oaf-bench-scroll">
          <div ref={stage} style={{ height, minHeight: "100%" }} className="oaf-run-stage [&>.oaf-canvas]:min-h-0 [&>.oaf-canvas]:rounded-none [&>.oaf-canvas]:border-0" data-testid="run-canvas" data-bands={Number.isFinite(perBand) && drawn !== props.graph ? "" : undefined}>
            {/* Never fitted smaller than a step can be read at (oaf-ui#142, A10): a run too wide for the stage
                is drawn in bands (oaf-ui#145, A10). A new band count draws afresh, so the fit is redone. */}
            {width !== null && <Canvas key={`${perBand}${fitted ? ":fit" : ""}`} {...shared} selected={props.current ?? null} nodeStatus={nodeStatus} graph={drawn} readableZoom refit={fitted || wasFitted} attend edgeComponent={drawn !== props.graph ? FacingEdge : undefined} legendTarget={phone ? legendSlot : null} />}
          </div>
        </div>
      ) : (
        // The meta says each state in the run's words, so the outline's own badge is left out (as on the workflow page).
        <div className="oaf-bench-scroll p-inset-md">
          <CanvasOutline {...shared} states={undefined} />
        </div>
      )}
    </div>
  );
}
