// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { ComponentType, Ref } from "react";
import type { EdgeTypes } from "@xyflow/react";
import type { RunNodeState, StatusLook } from "../patterns/StatusBadge";
import type { CanvasTarget, GraphProblem, WorkflowGraph, WorkflowNode } from "./graph";
import type { NodeKind } from "./nodeKinds";

/**
 * `"edit"`: drag, connect ports, select, delete. `"readonly"`: a published version, a past run, or the
 * edit lock's read-only copy; nothing changes. `"run"`: read-only with each node's run state
 * (the live run view, oaf-ui#26, feeds `states`).
 */
export type CanvasMode = "edit" | "readonly" | "run";

/** What a caller's node component receives. It draws the inside of a node; the frame and ports are ours. */
export interface CanvasNodeContentProps {
  node: WorkflowNode;
  /** `undefined` when the kind is not installed (the save reports `unknown_node_kind`). */
  kind: NodeKind | undefined;
  problems: readonly GraphProblem[];
  state: RunNodeState | undefined;
  /** The finer look of the state (`CanvasProps.looks`): the step where a run hit its time limit. */
  look?: StatusLook;
  mode: CanvasMode;
  /** The step starts nothing as things stand (`CanvasProps.unused`): its name reads muted. */
  unused?: boolean;
}

/**
 * What a host can ask of a drawn `Canvas` through its `ref` (no DOM lookups in screens): focus a step,
 * e.g. to give focus back to the step that opened the right panel when the panel closes.
 */
export interface CanvasHandle {
  /**
   * Focuses the step `id` (React Flow pans to it) and returns its element, so it can be a panel's
   * `returnFocus`; `null` when no such step is drawn.
   */
  focusNode(id: string): HTMLElement | null;
}

/** M16: the props `Canvas` and `CanvasOutline` share, so one host can show either or both. */
export interface CanvasProps {
  graph: WorkflowGraph;
  /** The installed kinds, every version (`listNodeKinds`). */
  kinds: readonly NodeKind[];
  mode: CanvasMode;
  /** Every edit, as the whole new graph. Not called in `"readonly"` or `"run"`. */
  onChange?: (graph: WorkflowGraph) => void;
  /** The problems the last save returned (P4S-22), shown by their M08 text. */
  problems?: readonly GraphProblem[];
  /** Run mode: each node's state. */
  states?: Readonly<Record<string, RunNodeState>>;
  /**
   * Run mode: a finer look for some nodes' states (`StatusLook`), e.g. `timed_out` on the step a run stopped
   * at when it hit its time limit: the node's outline and badge take the warning look instead of the failure.
   * Only for a node that has a state; the legend lists the looks drawn.
   */
  looks?: Readonly<Record<string, StatusLook>>;
  /** Open a node's or an edge's panel (M08's settings and mapping panels). */
  onOpen?: (target: CanvasTarget) => void;
  /**
   * One click on a step, in every mode, so a page opens a step on one click (decision 14) without
   * reading the canvas's DOM. Not called for a drag, nor for a click on a control inside the step (its
   * "+", a link). Given, it replaces the read-only one-click `onOpen`; a double click still calls `onOpen`.
   * `Canvas` only.
   */
  onNodeClick?: (id: string) => void;
  /** One click on a connection, in every mode (as `onNodeClick`; the index is the graph's). `Canvas` only. */
  onEdgeClick?: (index: number) => void;
  /**
   * The step drawn as selected: the one open in the panel. A new value replaces the selection; the
   * person's own clicks still select in between. `null` clears it; left out, selection is the canvas's
   * own. `Canvas` only.
   */
  selected?: string | null;
  /**
   * The connection drawn as selected (the graph's index): the one open in the panel, however it was opened, from
   * the canvas or from a step's panel (oaf-ui#380). As `selected`: a new value replaces the connections' selection,
   * `null` clears it, left out it is the canvas's own. `Canvas` only.
   */
  selectedEdge?: number | null;
  /**
   * The step the page shows in its panel (the run page's chosen step, `?step=`): marked `aria-current` on its node
   * and on its row in the outline, so every place that names the step says which one is shown.
   */
  current?: string | null;
  /**
   * Run mode: each step's state and time in words ("Done · 1.4 s"), said after its name and kind in its accessible
   * name, so a keyboard user hears what the drawing shows.
   */
  nodeStatus?: Readonly<Record<string, string>>;
  /** The accessible name of the canvas or outline, e.g. the workflow's name. */
  label: string;
  /**
   * Each node animates in as it first appears (the builder's split view, where the assistant adds
   * them). CSS keyframes, off under `prefers-reduced-motion`.
   */
  appear?: boolean;
  /**
   * Fitting the graph to the view never zooms out past 0.6, so steps stay readable in a narrow panel
   * (the builder's split view, OpenAgenticFramework#654); a wider graph is panned instead.
   */
  readableZoom?: boolean;
  /**
   * When the canvas changes size, the whole graph is fitted again, until the person moves the view (`attend`).
   * For a stage sized to hold the graph whole (the run page's fitted drawing), whose pane settles after opening.
   */
  refit?: boolean;
  /**
   * The canvas opens at the reading size (zoom 0.9 to 1, `readableViewport`) instead of fitting the whole
   * graph: a graph that does not fit opens at its start and is panned, and a wider screen shows more of
   * it at the same size (WF-5). "Fit the workflow on screen" still shows all of it, and a control next to
   * it goes back to the reading size. `Canvas` only; `readableZoom` is then left unused.
   */
  startReadable?: boolean;
  /**
   * With `states` (a run on the canvas), the canvas brings into view the step that needs attention: the one
   * that failed, else the one waiting for a person, else the one running, else the last one finished
   * (`attentionStep`). It does so when it opens (jumping) and whenever that step changes (gliding, or
   * jumping under `prefers-reduced-motion`), unless the person has already moved the view: dragged,
   * scrolled, pinched, used a zoom control, tabbed to a step, or picked a step (a click, Enter or Space). It
   * never moves keyboard focus. `Canvas` only.
   */
  attend?: boolean;
  /**
   * The id of the run drawn, with `attend`. "The person moved the view" is kept per run: a run with another id
   * than the one followed last is followed afresh, so a pan made on an earlier run (or while editing, with no
   * run drawn, which counts for none) does not stop it. Only the last run is remembered: going back to a run
   * followed before another one follows it afresh too. Without a key the canvas follows one run for its life,
   * as the run page's does.
   */
  attendKey?: string;
  /**
   * The "Legend" button and panel (`CanvasLegend`): the shapes of the roles drawn and, in run mode, the
   * states (and on the canvas the edge marks) shown. `Canvas` puts it at its top right, opening downward;
   * `CanvasOutline` at the top of the list, opening in its flow. On by default.
   */
  legend?: boolean;
  /**
   * `Canvas` only: where its Legend goes instead of over the drawing (a slot in the pane's head), so on a narrow pane
   * it never covers a step (the run page on a phone, as the wave 2 mockup draws it). Null or absent: over the drawing.
   */
  legendTarget?: HTMLElement | null;
  /** `Canvas` only: the handle to focus a step (`CanvasHandle`). */
  ref?: Ref<CanvasHandle>;
  /** Caller components for the inside of nodes and for edges. */
  nodeComponent?: ComponentType<CanvasNodeContentProps>;
  /**
   * What a step says about itself beside its name (oaf-ui#134): Paused or Stopped on an off trigger, New on
   * a step not in the live version. One component with the same props as `nodeComponent`, drawn by both
   * views, so they say the same: `Canvas` inside the node, under its content; `CanvasOutline` on the side of
   * the step's row (the mockup's `.oaf-list__side`). It draws nothing when there is nothing to say.
   */
  nodeMeta?: ComponentType<CanvasNodeContentProps>;
  /**
   * The steps that start nothing as things stand, by name: a Paused workflow's trigger (mockup
   * `workflow.html?state=paused`, `paused:unused`). The canvas draws their frame dashed and muted, the
   * outline mutes their title. Never alone: `nodeMeta` says why in words. A run's state wins over it.
   */
  unused?: ReadonlySet<string>;
  edgeComponent?: EdgeTypes[string];
}
