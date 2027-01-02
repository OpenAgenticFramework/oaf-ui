// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * M16's canvas (ADR 0008): React Flow with our own node frame on the design system's tokens. One
 * component, three modes. Edit mode drags, connects ports, selects and deletes, and reports every edit
 * as the whole new graph through `onChange`; it never saves. Read-only and run modes change nothing.
 *
 * React Flow moves and deletes from the keyboard but cannot connect from it, so `CanvasOutline` is the
 * keyboard and screen-reader path for every edit (ADR 0008 point 5). Its messages are translated.
 */
import "@xyflow/react/dist/style.css";
import "./canvas.css";
import { createPortal } from "react-dom";
import {
  Background,
  BezierEdge,
  ControlButton,
  EdgeLabelRenderer,
  getBezierPath,
  Controls,
  Handle,
  MarkerType,
  Panel,
  Position,
  ReactFlow,
  useNodesInitialized,
  useReactFlow,
  useStore,
  useUpdateNodeInternals,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeProps,
  type XYPosition,
} from "@xyflow/react";
import { CircleAlert, ScanText, TriangleAlert } from "lucide-react";
import {
  createContext,
  createElement,
  type ComponentProps,
  memo,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from "react";
import { useT, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import canvasScreenWords from "../../i18n/lazy/canvasScreen.json";
import { cn } from "../cn";
import { StatusBadge } from "../patterns/StatusBadge";
import { useReducedMotion } from "../theme";
import { GraphChangeBatch } from "./batch";
import { attentionStep } from "./attention";
import { newFollow, openedOn, personMoved, shouldReveal, startRun, type Follow } from "./follow";
import { connect, disconnectKey, edgeKey, moveNode, readingOrder, removeNode, type EditResult, type WorkflowGraph } from "./graph";
import { indexKinds, kindOf, portsOf, type NodeKindIndex } from "./nodeKinds";
import { portText } from "./portText";
import { connectionOf, problemsFor } from "./problems";
import type { CanvasMode, CanvasNodeContentProps, CanvasProps } from "./types";
import type { GraphProblem, WorkflowNode } from "./graph";
import { NodeKindIcon } from "./nodeIcon";
import { AGENT_STEP_KIND, AgentStepAvatar, AgentStepKind, AgentStepUnchosen, agentStepId } from "../avatar/AgentStep";
import type { NodeKind } from "./nodeKinds";
import type { RunNodeState, StatusLook } from "../patterns/StatusBadge";
import { EdgeMidChevron } from "./edgeMid";
import { CanvasLegend, type LegendEdge } from "./CanvasLegend";
import { NodeShape } from "./NodeShape";
import { SHAPE_PADDING, edgeInsetAt, roleOf, type NodeRole } from "./shapes";
import { FIT_REVEAL_PADDING, openingViewport, readableViewport, READABLE_PADDING, revealViewport } from "./viewport";

addCatalogue(canvasScreenWords);

type FlowNodeData = CanvasNodeContentProps & { inputs: string[]; outputs: string[] } & Record<string, unknown>;
type FlowNode = Node<FlowNodeData, "oaf">;

/** React Flow's own texts (its keyboard help, live messages and controls), from our catalogues. */
export function flowLabels(t: Translate, editing = true) {
  return {
    // A canvas that cannot be edited never says "press Delete" (review of oaf-ui#264): Enter or Space opens a step.
    // React Flow says `keyboardDisabled` while its keyboard help is on (always, here): both are read-only's words.
    "node.a11yDescription.default": t(editing ? "canvas.flow.node_help" : "canvas.flow.node_help_readonly"),
    "node.a11yDescription.keyboardDisabled": t(editing ? "canvas.flow.node_help_move" : "canvas.flow.node_help_readonly"),
    "node.a11yDescription.ariaLiveMessage": ({ direction, x, y }: { direction: string; x: number; y: number }) =>
      t("canvas.flow.moved", { direction: t(`canvas.flow.direction.${direction}`), x: Math.round(x), y: Math.round(y) }),
    "edge.a11yDescription.default": t(editing ? "canvas.flow.edge_help" : "canvas.flow.edge_help_readonly"),
    "controls.ariaLabel": t("canvas.flow.controls"),
    "controls.zoomIn.ariaLabel": t("canvas.flow.zoom_in"),
    "controls.zoomOut.ariaLabel": t("canvas.flow.zoom_out"),
    "controls.fitView.ariaLabel": t("canvas.flow.fit_view"),
    "controls.interactive.ariaLabel": t("canvas.flow.interactive"),
    "minimap.ariaLabel": t("canvas.flow.minimap"),
    "handle.ariaLabel": t("canvas.flow.handle"),
  };
}

const ContentContext = createContext<CanvasProps["nodeComponent"]>(undefined);
/** The caller's step meta (`CanvasProps.nodeMeta`), drawn under the content. */
const MetaContext = createContext<CanvasProps["nodeMeta"]>(undefined);
/**
 * The id prefix of each step's meta container (`<prefix>meta-<step>`), or `null` with no meta. The step's own name
 * (`ariaLabel`) replaces its content as its accessible name, so the meta (Paused, Not reached, Agent not published)
 * is tied to it as its description (`aria-describedby`): a keyboard on the canvas hears what the drawing shows.
 */
const MetaIdContext = createContext<string | null>(null);
/** What opens a connection from its problem mark (`EdgeProblemMark`): the host's edge click, when it has one. */
const EdgeOpenContext = createContext<((index: number) => void) | undefined>(undefined);
const metaIdOf = (prefix: string, step: string) => `${prefix}meta-${step}`;
/** React Flow's description of the keys on a node, `<this>-<flow id>` (`ARIA_NODE_DESC_KEY`); the flow id is the prefix. */
const NODE_KEYS_DESC = "react-flow__node-desc";
/** Whether nodes animate in as they mount: a node mounts once, when it first appears. */
const AppearContext = createContext(false);

/** The default inside of a node: its kind's icon, its name, its kind, its run state (oaf-ui#51). */
export function DefaultNodeContent({ node, kind, state, look, unused }: CanvasNodeContentProps) {
  const t = useT();
  // A published-agent step shows that agent: its avatar in the tile, its name after the kind.
  const agentId = agentStepId(node);
  const kindLabel = kind ? t(kind.label_key) : t("canvas.kind_unknown", { kind: `${node.kind.slug}@${node.kind.version}` });
  return (
    <div className="flex min-w-0 items-start gap-2">
      {agentId ? (
        <AgentStepAvatar agentId={agentId} />
      ) : (
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-muted text-fg-muted">
          <NodeKindIcon kind={kind} />
        </span>
      )}
      <div className="grid min-w-0 gap-1">
        <span className={cn("truncate", unused ? "text-fg-muted" : "font-medium text-fg")}>{node.id}</span>
        <span className="truncate text-xs text-fg-muted">
          {agentId ? (
            <AgentStepKind agentId={agentId} kindLabel={kindLabel} />
          ) : node.kind.slug === AGENT_STEP_KIND ? (
            <AgentStepUnchosen kindLabel={kindLabel} />
          ) : (
            kindLabel
          )}
        </span>
        {/* The node rings its own shape (NodeShape), so its badge does not ring as well; Needs you says so in two words. */}
        {state && <StatusBadge state={state} look={look} ringless label={state === "waiting_for_person" && !look ? t("ds.needs_you") : undefined} />}
      </div>
    </div>
  );
}

/**
 * The node's size in layout pixels (zoom does not change it), for where its ports sit on its outline.
 * `measured` is false while the box has no layout (not drawn yet, or a test DOM without layout), when the
 * size is the fallback.
 */
function useBoxSize(ref: RefObject<HTMLElement | null>, fallback: { width: number; height: number }) {
  const [size, setSize] = useState({ ...fallback, measured: false });
  const { width: fallbackWidth, height: fallbackHeight } = fallback;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const measured = el.clientWidth > 0 && el.clientHeight > 0;
      const next = measured ? { width: el.clientWidth, height: el.clientHeight, measured } : { width: fallbackWidth, height: fallbackHeight, measured };
      setSize((old) => (old.width === next.width && old.height === next.height && old.measured === next.measured ? old : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, fallbackWidth, fallbackHeight]);
  return size;
}

/** The gap between a port's handle and its label, inside the outline. */
const PORT_LABEL_GAP = 8;

/**
 * The ports of one side, spread evenly down it. Each handle sits on the outline at its height (a slanted or
 * pointed side comes in, `edgeInsetAt`) and its label clears the line by `PORT_LABEL_GAP`.
 */
function PortHandles({ ports, type, role, size }: { ports: string[]; type: "target" | "source"; role: NodeRole; size: { width: number; height: number } }) {
  const t = useT();
  const labelled = ports.length > 1 || ports.some((p) => p !== "main");
  const side = type === "target" ? "left" : "right";
  return (
    <>
      {ports.map((port, i) => {
        const share = (i + 1) / (ports.length + 1);
        const top = `${share * 100}%`;
        const inset = edgeInsetAt(role, size.width, size.height, share * size.height, side);
        const name = portText(t, port);
        return (
          <div key={port}>
            <Handle
              type={type}
              id={port}
              position={type === "target" ? Position.Left : Position.Right}
              style={{ top, [side]: inset }}
              className="oaf-canvas-handle"
              // A pointer affordance only: the outline is where ports are reached by keyboard and by ear.
              aria-hidden
              title={t(type === "target" ? "canvas.input_port" : "canvas.output_port", { port: name })}
            />
            {labelled && (
              <span
                aria-hidden
                data-port-label={port}
                className="pointer-events-none absolute -translate-y-1/2 text-caption leading-none text-fg-muted"
                style={{ top, [side]: inset + PORT_LABEL_GAP }}
              >
                {name}
              </span>
            )}
          </div>
        );
      })}
    </>
  );
}

/**
 * The node frame draws its outline in its role's shape (`NodeShape`; canvas design note, section 1). The
 * outline is always neutral (TOKENS.md "No coloured borders"): a run's state is its badge's icon and word, a
 * running or failed step a 2 px stroke, skipped dimmed with its outline kept, and a neutral ring (`NodeShape`):
 * a running step has a ring with a head sweeping round, a step that needs a person a slow ring until it was
 * seen, an outcome one ring as it lands, so a live run
 * reads at a glance which step is moving (OpenAgenticFramework#652). Only the ring: pulsing the whole node
 * faded its words to half and it read as disabled (oaf-ui#142, A11). A step that starts nothing as things stand (`CanvasProps.unused`; mockup
 * `[data-status="unused"]`) has a dashed outline in `border-strong` on the page colour, its name muted,
 * and its meta says why in words. Neither the ring nor the shape is ever the only sign: the state's
 * badge, with its icon and label, is inside every node in run mode, and the kind is written in words.
 */
const FrameNode = memo(function FrameNode({ id, data, selected }: NodeProps<FlowNode>) {
  const t = useT();
  // The caller's component comes from context, so its identity is stable across renders.
  const contentComponent = useContext(ContentContext) ?? DefaultNodeContent;
  const metaComponent = useContext(MetaContext);
  const metaPrefix = useContext(MetaIdContext);
  const appear = useContext(AppearContext);
  const { inputs, outputs, ...content } = data;
  const rows = Math.max(inputs.length, outputs.length, 1);
  const unused = content.unused && !content.state;
  const role = roleOf(content.kind);
  const pad = SHAPE_PADDING[role];
  const minHeight = Math.max(96, rows * 22 + 24);
  const box = useRef<HTMLDivElement>(null);
  const size = useBoxSize(box, { width: 224, height: minHeight });
  // The handles moved with the outline: React Flow reads their places again, so the edges meet them. Only
  // when a real, laid-out size changed from the last one: React Flow measures a new node itself, and
  // without layout (a test DOM) there is nothing to re-read (its reading needs the browser's geometry).
  const updateInternals = useUpdateNodeInternals();
  const placed = useRef<string | null>(null);
  useEffect(() => {
    if (!size.measured) return;
    const key = `${role}:${size.width}x${size.height}`;
    if (placed.current !== null && placed.current !== key) updateInternals(id);
    placed.current = key;
  }, [updateInternals, id, size.width, size.height, size.measured, role]);
  // A sized node whose handle places React Flow has dropped: read them again, or no edge meets it (oaf-ui#341).
  // React Flow forgets them when it takes a node object without `measured`, which this canvas hands it when a
  // node's inputs change before its size has come back through `onNodesChange`. If the browser measured the node
  // in between (WebKit can, before React Flow takes the new objects), the size returns on the next render but the
  // handles are not read again: the node's size does not change, so nothing measures it. Only that state: a node
  // React Flow has not measured yet is left to its own first measure (re-reading it then moved steps on a phone).
  const lostHandles = useStore((s) => {
    const n = s.nodeLookup.get(id);
    return !!n && n.measured.width !== undefined && n.measured.height !== undefined && !n.internals.handleBounds;
  });
  useEffect(() => {
    if (lostHandles) updateInternals(id);
  }, [lostHandles, updateInternals, id]);
  // px-4 is 16 px; the labelled ports' own room (pl-10, pr-14) is inside the content.
  return (
    <div
      ref={box}
      data-problems={content.problems.length || undefined}
      data-state={content.state}
      data-status={unused ? "unused" : undefined}
      data-node={content.node.id}
      className={cn("relative isolate w-56 py-3 text-sm", appear && "oaf-canvas-appear")}
      style={{ minHeight: `${minHeight}px`, paddingInlineStart: 16 + pad.start, paddingInlineEnd: 16 + pad.end }}
    >
      <NodeShape role={role} state={content.state} look={content.look} problem={content.problems.length > 0} unused={unused} selected={selected} size={size} />
      <PortHandles ports={inputs} type="target" role={role} size={size} />
      <div className={cn(inputs.some((p) => p !== "main") && "pl-10", outputs.some((p) => p !== "main") && "pr-14")}>
        {createElement(contentComponent, content)}
        {metaComponent && (
          <div className="mt-2 grid justify-items-start gap-1 empty:hidden" data-testid="node-meta" id={metaPrefix === null ? undefined : metaIdOf(metaPrefix, content.node.id)}>
            {createElement(metaComponent, content)}
          </div>
        )}
        {content.problems.length > 0 && (
          <span className="mt-1 inline-flex items-center gap-1 text-xs text-danger">
            <TriangleAlert aria-hidden className="size-3.5" />
            {t("canvas.problem_count", { count: content.problems.length })}
          </span>
        )}
      </div>
      <PortHandles ports={outputs} type="source" role={role} size={size} />
    </div>
  );
});

const NODE_TYPES = { oaf: FrameNode };
/**
 * The wheel pans the canvas (up and down, and sideways with a sideways wheel or Shift); with Ctrl or Cmd held it
 * zooms. A trackpad pinch zooms too: the browser sends it as a wheel with `ctrlKey` set, which React Flow zooms
 * on while `zoomOnPinch` is on (its default). Both keys on every system: Ctrl + wheel is the habit on Windows and
 * Linux, Cmd + wheel on a Mac. The zoom controls and the keyboard are not changed by this.
 */
const ZOOM_KEYS = ["Control", "Meta"];
const FIT_VIEW = { maxZoom: 1 };
/**
 * React Flow's corner link is off on every canvas. This component is the only place that renders `<ReactFlow>` (the
 * lint config refuses the import elsewhere), so a new canvas gets this setting by using `Canvas`. React Flow's MIT
 * licence stays in THIRD_PARTY_NOTICES.md with @xyflow/react and @xyflow/system.
 */
const PRO_OPTIONS = { hideAttribution: true };
/** The fit in a narrow panel: no smaller than a step can still be read at (`readableZoom`). */
const FIT_VIEW_READABLE = { maxZoom: 1, minZoom: 0.6 };

const viewWidth = (s: { width: number }) => s.width;
const viewHeight = (s: { height: number }) => s.height;

/** The reading size for the graph drawn, or `null` where nothing is measured (no steps, or a test DOM with no layout). */
function useReadableView() {
  const flow = useReactFlow();
  const width = useStore(viewWidth);
  const height = useStore(viewHeight);
  return useCallback(() => {
    const nodes = flow.getNodes();
    if (nodes.length === 0 || !width || !height) return null;
    return readableViewport(flow.getNodesBounds(nodes), width, height);
  }, [flow, width, height]);
}

/** Whether `el` has focus the way the keyboard gives it (`:focus-visible`), not the way a click does. */
function keyboardFocus(el: HTMLElement): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return false;
  }
}

/** The keys that select a focused step in React Flow (its `elementSelectionKeys` less Escape, which unselects). */
const STEP_SELECT_KEYS = new Set(["Enter", " "]);

/** How long the view takes to move to a step that began to need attention (none under `prefers-reduced-motion`). */
const REVEAL_MS = 400;

/**
 * Where the canvas puts its view by itself, once its steps are measured and the view has a size (without
 * layout, in a test DOM, nothing is measured and the view is left as it is):
 * - On opening, at the reading size (`CanvasProps.startReadable`, `readableViewport`), the first time there
 *   are steps.
 * - In a run (`CanvasProps.attend`), the step that needs attention is brought into view (`attentionStep`,
 *   `revealViewport`): on opening, with the view as it opened, and again whenever that step changes. It
 *   jumps on opening and glides after, unless the person asked for less motion (then it always jumps). Once
 *   the person has moved the view during a run, it is theirs for that run: nothing moves it again until
 *   another run is shown (`CanvasProps.attendKey`, `follow.ts`). Keyboard focus is never touched.
 */
function ViewportStart(props: { startReadable: boolean; target: string | null; follow: RefObject<Follow>; run: string | undefined }) {
  const { startReadable, target, follow, run } = props;
  const flow = useReactFlow();
  const ready = useNodesInitialized();
  const width = useStore(viewWidth);
  const height = useStore(viewHeight);
  const reduced = useReducedMotion();
  const readableView = useReadableView();
  const opened = useRef(false);
  // A canvas that fits its graph already shows every step: only one cut off or hidden is brought in.
  const padding = startReadable ? READABLE_PADDING : FIT_REVEAL_PADDING;
  useEffect(() => {
    startRun(follow.current, run);
    if (!ready || !width || !height) return;
    const boxOf = (id: string) => {
      const node = flow.getInternalNode(id);
      return node ? { ...node.internals.positionAbsolute, width: node.measured.width ?? 0, height: node.measured.height ?? 0 } : null;
    };
    if (!opened.current) {
      const base = startReadable ? readableView() : flow.getViewport();
      if (!base) return;
      opened.current = true;
      openedOn(follow.current, target);
      const box = target ? boxOf(target) : null;
      const moveTo = openingViewport(base, box, width, height, startReadable, padding);
      if (moveTo) void flow.setViewport(moveTo);
      return;
    }
    // A step not measured yet is not counted as shown: it is brought in once it is (`ready` again).
    const box = target ? boxOf(target) : null;
    const moveTo = box && target && shouldReveal(follow.current, target) ? revealViewport(flow.getViewport(), box, width, height, padding) : null;
    if (moveTo) void flow.setViewport(moveTo, { duration: reduced ? 0 : REVEAL_MS });
  }, [ready, width, height, target, run, startReadable, padding, readableView, flow, follow, reduced]);
  return null;
}

/** Fits the whole graph again when the canvas changes size, unless the person moved the view (`CanvasProps.refit`). */
function RefitOnResize(props: { options: { maxZoom?: number; minZoom?: number }; follow: RefObject<Follow> }) {
  const flow = useReactFlow();
  const ready = useNodesInitialized();
  const width = useStore(viewWidth);
  const height = useStore(viewHeight);
  const size = useRef<string | null>(null);
  const { options, follow } = props;
  useEffect(() => {
    if (!ready || !width || !height) return;
    const now = `${width}x${height}`;
    const was = size.current;
    size.current = now;
    // The first size is the opening one, which `fitView` already fitted.
    if (was === null || was === now || follow.current.moved) return;
    void flow.fitView(options);
  }, [ready, width, height, options, follow, flow]);
  return null;
}

/** The control that goes back to the reading size after "Fit". */
function ReadableStart(props: { onUse(): void }) {
  const t = useT();
  const flow = useReactFlow();
  const readableView = useReadableView();
  const use = () => {
    props.onUse();
    const view = readableView();
    if (view) void flow.setViewport(view);
  };
  return (
    <ControlButton onClick={use} aria-label={t("canvas.flow.readable_view")} title={t("canvas.flow.readable_view")} data-testid="canvas-readable-view">
      <ScanText aria-hidden />
    </ControlButton>
  );
}

/** The fields a drawn node is made from: when none changed, the node object is the one drawn before. */
interface NodeInputs {
  node: WorkflowNode;
  kind: NodeKind | undefined;
  problems: GraphProblem[];
  state: RunNodeState | undefined;
  look: StatusLook | undefined;
  mode: CanvasMode;
  unused: boolean;
  selected: boolean;
  position: XYPosition;
  measured: { width: number; height: number } | undefined;
  current: boolean;
  status: string | undefined;
}

function sameProblems(a: readonly GraphProblem[], b: readonly GraphProblem[]): boolean {
  return a.length === b.length && a.every((p, i) => p === b[i]);
}

function sameInputs(prev: FlowNode, next: NodeInputs): boolean {
  const d = prev.data;
  return (
    d.node === next.node &&
    d.kind === next.kind &&
    d.state === next.state &&
    d.look === next.look &&
    d.mode === next.mode &&
    (d.unused ?? false) === next.unused &&
    prev.selected === next.selected &&
    (prev.domAttributes?.["aria-current"] === "true") === next.current &&
    d.status === next.status &&
    prev.position.x === next.position.x &&
    prev.position.y === next.position.y &&
    prev.measured?.width === next.measured?.width &&
    prev.measured?.height === next.measured?.height &&
    sameProblems(d.problems, next.problems)
  );
}

/**
 * The flow's nodes, **reusing the object drawn last time for every node whose inputs did not change**.
 *
 * React Flow re-renders a node when its object is a new one, so building every node afresh on each
 * change redraws the whole graph when one node's run state moves. On a run of hundreds of nodes with
 * tens of events a second that is the difference between redrawing one node and redrawing all of them
 * (ADR 0008 *What this does not settle*; `measurements/canvas-large-graph.md`).
 */
function toFlowNodes(
  graph: WorkflowGraph,
  kinds: NodeKindIndex,
  props: Pick<CanvasProps, "problems" | "states" | "looks" | "mode" | "unused" | "current" | "nodeStatus">,
  t: Translate,
  selected: ReadonlySet<string>,
  drag: Readonly<Record<string, XYPosition>>,
  measured: Readonly<Record<string, { width: number; height: number }>>,
  cache: Map<string, FlowNode>,
  metaPrefix: string | null,
): FlowNode[] {
  const seen = new Set<string>();
  const out: FlowNode[] = [];
  for (const node of graph.nodes) {
    if (seen.has(node.id)) continue; // a duplicate name: the save reports it; draw the first
    seen.add(node.id);
    const kind = kindOf(kinds, node);
    const inputs: NodeInputs = {
      node,
      kind,
      problems: problemsFor(props.problems, node.id),
      state: props.states?.[node.id],
      look: props.states?.[node.id] ? props.looks?.[node.id] : undefined,
      mode: props.mode,
      unused: props.unused?.has(node.id) ?? false,
      selected: selected.has(node.id),
      position: drag[node.id] ?? node.position,
      measured: measured[node.id],
      current: props.current === node.id,
      status: props.nodeStatus?.[node.id],
    };
    const prev = cache.get(node.id);
    if (prev && sameInputs(prev, inputs)) {
      out.push(prev);
      continue;
    }
    const ports = kind ? portsOf(kind, node) : { inputs: [], outputs: [] };
    const next: FlowNode = {
      id: node.id,
      type: "oaf",
      position: inputs.position,
      measured: inputs.measured,
      selected: inputs.selected,
      // The focus ring is the shape's (`NodeShape`), not the wrapper's rectangle (canvas.css).
      className: "oaf-shape-focus",
      // A run's step is named with its state and time ("Step fetch, HTTP request, Done · 1.4 s"), so a keyboard
      // reaches what the drawing shows (review of oaf-ui#264).
      ariaLabel: inputs.status
        ? t("canvas.node_label_status", { name: node.id, kind: kind ? t(kind.label_key) : node.kind.slug, status: inputs.status })
        : t("canvas.node_label", { name: node.id, kind: kind ? t(kind.label_key) : node.kind.slug }),
      // The step the page shows in its panel (`current`).
      // Its meta, when the caller draws one, joins its description (`MetaIdContext`), after React Flow's own
      // keyboard instructions, which this attribute would otherwise replace.
      domAttributes:
        inputs.current || metaPrefix !== null
          ? {
              ...(inputs.current ? { "aria-current": "true" as const } : {}),
              ...(metaPrefix !== null ? { "aria-describedby": `${NODE_KEYS_DESC}-${metaPrefix} ${metaIdOf(metaPrefix, node.id)}` } : {}),
            }
          : undefined,
      data: { node, kind, problems: inputs.problems, state: inputs.state, look: inputs.look, mode: inputs.mode, unused: inputs.unused, inputs: ports.inputs, outputs: ports.outputs, status: inputs.status },
    };
    cache.set(node.id, next);
    out.push(next);
  }
  for (const id of cache.keys()) if (!seen.has(id)) cache.delete(id);
  return out;
}

/** The connections a problem is fixed on (`CONNECTION_REASONS`, oaf-ui#380), by index. */
function flaggedEdges(problems: readonly GraphProblem[] | undefined, graph: WorkflowGraph): ReadonlySet<number> {
  const out = new Set<number>();
  for (const p of problems ?? []) {
    const at = connectionOf(p, graph);
    if (at !== null) out.add(at);
  }
  return out;
}

/** The flow ids selected for the host's `selectedEdge`: that connection's, or none. */
function edgeSelection(graph: WorkflowGraph, index: number | null | undefined): ReadonlySet<string> {
  const e = typeof index === "number" ? graph.edges[index] : undefined;
  return new Set(e ? [`${index}:${edgeKey(e)}`] : []);
}

function toFlowEdges(graph: WorkflowGraph, t: Translate, edgeType: string, flagged: ReadonlySet<number>): Edge[] {
  return graph.edges.map((e, i) => ({
    id: `${i}:${edgeKey(e)}`,
    source: e.from_node,
    sourceHandle: e.from_port,
    target: e.to_node,
    targetHandle: e.to_port,
    type: edgeType,
    data: flagged.has(i) ? { index: i, problem: true } : { index: i },
    ariaLabel: t("canvas.edge_label", { from: e.from_node, from_port: portText(t, e.from_port), to: e.to_node, to_port: portText(t, e.to_port) }),
  }));
}

type EdgeLook = "idle" | "passed" | "running";

/** The arrowhead at each edge's target, in its line's colour: the direction, still, under reduced motion too. */
const ARROW: Record<EdgeLook, { type: MarkerType; color: string; width: number; height: number }> = {
  idle: { type: MarkerType.ArrowClosed, color: "var(--oaf-diagram-link-color)", width: 20, height: 20 },
  passed: { type: MarkerType.ArrowClosed, color: "var(--oaf-diagram-edge-color-passed)", width: 20, height: 20 },
  running: { type: MarkerType.ArrowClosed, color: "var(--oaf-diagram-edge-color-active)", width: 20, height: 20 },
};

/**
 * Every edge is drawn with the calm dashes, still at rest, and an arrowhead at its target: the arrowhead
 * shows the direction of the data (the diagram rule, LAYOUT.md "Diagram edges"; `canvas.css`,
 * `oaf-edge-flow`). The dashes travel from the source to the target only while the person points at or
 * focuses the edge or one of its steps (`oaf-edge-lit`), or, in run mode, while a step it feeds is working
 * or waiting for a person. Under `prefers-reduced-motion` nothing moves and the mid-edge chevron
 * (`EdgeMidChevron`) points the way too. In run mode an edge items have passed along turns the done colour
 * (its source finished and its target started), and one feeding a working step turns the activity tone,
 * heavier, with a faster flow (OpenAgenticFramework#652); a finished run has no working step, so it is still.
 * Colour is never the only sign: each node's badge says its state in words.
 */
function edgeLook(states: Readonly<Record<string, RunNodeState>> | undefined, source: string, target: string): EdgeLook {
  if (!states) return "idle";
  const from = states[source];
  const to = states[target];
  if (from !== "done" || to === undefined || to === "waiting" || to === "skipped") return "idle";
  return to === "running" || to === "waiting_for_person" ? "running" : "passed";
}

const EDGE_CLASS: Record<EdgeLook, string> = {
  idle: "oaf-edge-flow",
  passed: "oaf-edge-flow oaf-edge-passed",
  running: "oaf-edge-flow oaf-edge-running",
};

/**
 * An edge component with the mid-edge chevron added (`EdgeMidChevron`): under reduced motion it points the
 * way at the middle of whatever path the edge drew. Exported for its unit test.
 */
type EdgeComponent = NonNullable<CanvasProps["edgeComponent"]>;
export function withMidChevron(Edge: EdgeComponent): EdgeComponent {
  const WithMid = memo(function WithMid(props: ComponentProps<EdgeComponent>) {
    return (
      <>
        <Edge {...props} />
        <EdgeMidChevron />
        {props.data?.problem === true && <EdgeProblemMark {...props} />}
      </>
    );
  });
  return WithMid;
}

/**
 * A problem mark on a connection the last save found a problem on (oaf-ui#380): a circled alert at the middle of
 * the line, in the danger colour on a neutral disc (no coloured border). With a host that opens connections, it
 * is a button named for the connection, which opens it: a larger target than the line itself. Otherwise it only
 * marks the line; the step's own problem count and panel say the rest.
 */
function EdgeProblemMark(props: ComponentProps<EdgeComponent>) {
  const t = useT();
  const open = useContext(EdgeOpenContext);
  const [, x, y] = getBezierPath(props);
  const index = (props.data as { index?: number } | undefined)?.index;
  const style = { transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` };
  if (!open || typeof index !== "number")
    return (
      <EdgeLabelRenderer>
        <span aria-hidden className="oaf-edge-problem" style={style} data-testid="edge-problem">
          <CircleAlert aria-hidden />
        </span>
      </EdgeLabelRenderer>
    );
  return (
    <EdgeLabelRenderer>
      <button
        type="button"
        className="oaf-edge-problem absolute hit-target nodrag nopan"
        style={style}
        aria-label={t("canvas.edge_problem", { from: props.source, to: props.target })}
        title={t("canvas.edge_problem", { from: props.source, to: props.target })}
        onClick={() => open(index)}
        data-testid="edge-problem"
      >
        <CircleAlert aria-hidden />
      </button>
    </EdgeLabelRenderer>
  );
}

/** The canvas's own edge: React Flow's bezier, with the mid-edge chevron. */
const FLOW_EDGE = withMidChevron(BezierEdge);

/**
 * The class and arrowhead an edge is drawn with (exported for its unit test). `lit` is the step the person
 * points at or focuses with the keyboard: the edges into and out of it run the calm flow (`oaf-edge-lit`).
 */
export function edgeFlow(states: Readonly<Record<string, RunNodeState>> | undefined, source: string, target: string, lit: string | null = null) {
  const look = edgeLook(states, source, target);
  const className = lit !== null && (source === lit || target === lit) ? `${EDGE_CLASS[look]} oaf-edge-lit` : EDGE_CLASS[look];
  return { className, markerEnd: ARROW[look] };
}

/** `prev` with the selection changes in `changes` applied; the same set when none applies. */
function toggled(prev: ReadonlySet<string>, changes: readonly (NodeChange<FlowNode> | EdgeChange)[]): ReadonlySet<string> {
  const sel = changes.filter((c): c is Extract<typeof c, { type: "select" }> => c.type === "select");
  if (sel.length === 0) return prev;
  const next = new Set(prev);
  for (const c of sel) {
    if (c.selected) next.add(c.id);
    else next.delete(c.id);
  }
  return next;
}

function selectionOf(id: string | null | undefined): ReadonlySet<string> {
  return new Set(id ? [id] : []);
}

/** The click landed on a control inside a step or a connection (the step's "+", a link, a port). */
function onAControl(e: ReactMouseEvent): boolean {
  const hit = (e.target as Element | null)?.closest?.("button, a, input, select, textarea, .react-flow__handle");
  return !!hit && hit !== e.currentTarget && (e.currentTarget as Element).contains(hit);
}

function edgeKeyOf(id: string): string {
  return id.slice(id.indexOf(":") + 1);
}

function edited(result: EditResult, unchanged: WorkflowGraph): WorkflowGraph {
  return result.ok ? result.graph : unchanged;
}

function edgeIndex(id: string): number {
  return Number(id.slice(0, id.indexOf(":")));
}

export function Canvas({ ref, ...props }: CanvasProps) {
  const { graph, mode, onChange, onOpen, label, nodeComponent, nodeMeta, edgeComponent } = props;
  const t = useT();
  const editing = mode === "edit";
  const kinds = useMemo(() => indexKinds(props.kinds), [props.kinds]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => selectionOf(props.selected));
  // A new `selected` from the host replaces the selection, while rendering (no effect, no extra pass).
  const [selectedFrom, setSelectedFrom] = useState(props.selected);
  if (props.selected !== selectedFrom) {
    setSelectedFrom(props.selected);
    if (props.selected !== undefined) setSelected(selectionOf(props.selected));
  }
  const [selectedEdges, setSelectedEdges] = useState<ReadonlySet<string>>(() => edgeSelection(graph, props.selectedEdge));
  // A new `selectedEdge` from the host replaces the connections' selection, the same way.
  const [selectedEdgeFrom, setSelectedEdgeFrom] = useState(props.selectedEdge);
  if (props.selectedEdge !== selectedEdgeFrom) {
    setSelectedEdgeFrom(props.selectedEdge);
    if (props.selectedEdge !== undefined) setSelectedEdges(edgeSelection(graph, props.selectedEdge));
  }
  // A drag in progress is drawn here and reported as one change when it ends, not one per frame.
  const [drag, setDrag] = useState<Readonly<Record<string, XYPosition>>>({});
  // React Flow measures each node and needs the size back in a controlled flow.
  const [measured, setMeasured] = useState<Readonly<Record<string, { width: number; height: number }>>>({});
  // Edits from one gesture (a node and its edges deleted together) reach the host as one change.
  const [batch] = useState(() => new GraphChangeBatch(graph, onChange));
  useEffect(() => batch.sync(graph, onChange), [batch, graph, onChange]);

  // Drawn nodes by id, reused while their inputs are unchanged. A new translation function (the
  // language changed) starts a new cache, since every node's label is in it.
  const metaIds = useId();
  const metaPrefix = nodeMeta ? metaIds : null;
  const nodeCache = useMemo(() => ({ for: t, meta: metaPrefix, nodes: new Map<string, FlowNode>() }), [t, metaPrefix]);
  const { problems, states, looks, unused, current, nodeStatus } = props;
  const nodes = useMemo(
    () => toFlowNodes(graph, kinds, { problems, states, looks, mode, unused, current, nodeStatus }, t, selected, drag, measured, nodeCache.nodes, nodeCache.meta),
    [graph, kinds, problems, states, looks, mode, unused, current, nodeStatus, t, selected, drag, measured, nodeCache],
  );

  // The step the pointer is over, and the step keyboard focus is on: the edges touching either run the calm
  // flow (`edgeFlow`), so a still diagram moves only where the person is looking (LAYOUT.md "Diagram edges").
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  // A step that is gone (deleted from the keyboard or the panel) lights nothing, so a stale focus never outranks
  // the hover, and an undo does not light edges nobody points at.
  const stepIds = useMemo(() => new Set(graph.nodes.map((n) => n.id)), [graph]);
  const lit = (focused !== null && stepIds.has(focused) ? focused : null) ?? (hovered !== null && stepIds.has(hovered) ? hovered : null);
  const onNodeEnter = useCallback((_: unknown, n: Node) => setHovered(n.id), []);
  const onNodeLeave = useCallback((_: unknown, n: Node) => setHovered((h) => (h === n.id ? null : h)), []);
  const onFocusLight = useCallback((e: FocusEvent<HTMLElement>) => {
    const el = e.target;
    const step = el instanceof HTMLElement && el.classList.contains("react-flow__node") && keyboardFocus(el);
    setFocused(step ? (el.dataset.id ?? null) : null);
  }, []);
  const onBlurLight = useCallback((e: FocusEvent<HTMLElement>) => {
    if (!(e.relatedTarget instanceof Element && e.currentTarget.contains(e.relatedTarget))) setFocused(null);
  }, []);

  const flagged = useMemo(() => flaggedEdges(props.problems, graph), [props.problems, graph]);
  const flowEdges = useMemo(
    () => toFlowEdges(graph, t, edgeComponent ? "caller" : "oaf", flagged).map((e) => ({ ...e, selected: selectedEdges.has(e.id), ...edgeFlow(states, e.source, e.target) })),
    [graph, t, edgeComponent, selectedEdges, states, flagged],
  );
  // Only the edges touching the lit step get a new object, so React Flow redraws just those.
  const edges = useMemo(
    () => (lit === null ? flowEdges : flowEdges.map((e) => (e.source === lit || e.target === lit ? { ...e, ...edgeFlow(states, e.source, e.target, lit) } : e))),
    [flowEdges, lit, states],
  );
  // A caller's edge gets the mid-edge chevron too, with no change on its side.
  const edgeTypes = useMemo(() => {
    const types: Record<string, EdgeComponent> = { oaf: FLOW_EDGE };
    if (edgeComponent) types.caller = withMidChevron(edgeComponent);
    return types;
  }, [edgeComponent]);

  // What the legend lists: the roles drawn and, in a run, the states and edge marks drawn.
  const showLegend = props.legend ?? true;
  const legendRoles = useMemo(() => new Set<NodeRole>(nodes.map((n) => roleOf(n.data.kind))), [nodes]);
  // A node drawn in a finer look is listed by its look, not by its state.
  const legendStates = useMemo(
    () => (mode === "run" && states ? new Set(nodes.filter((n) => !n.data.look).map((n) => states[n.id]).filter((s): s is RunNodeState => s !== undefined)) : undefined),
    [mode, states, nodes],
  );
  const legendLooks = useMemo(() => (mode === "run" ? new Set(nodes.map((n) => n.data.look).filter((l): l is StatusLook => l !== undefined)) : undefined), [mode, nodes]);
  const legendEdges = useMemo(() => {
    if (mode !== "run" || !states) return undefined;
    const looks = new Set<LegendEdge>();
    for (const e of graph.edges) {
      const look = edgeLook(states, e.from_node, e.to_node);
      if (look !== "idle") looks.add(look);
    }
    return looks;
  }, [mode, states, graph]);

  const onNodesChange = useCallback(
    (changes: NodeChange<FlowNode>[]) => {
      const sizes: Record<string, { width: number; height: number }> = {};
      const moving: Record<string, XYPosition> = {};
      const ended: string[] = [];
      for (const c of changes) {
        if (c.type === "dimensions" && c.dimensions) sizes[c.id] = c.dimensions;
        if (c.type === "position" && c.position) {
          if (c.dragging) moving[c.id] = c.position;
          else ended.push(c.id);
        }
      }
      if (Object.keys(sizes).length) setMeasured((m) => ({ ...m, ...sizes }));
      if (Object.keys(moving).length || ended.length) {
        setDrag((d) => {
          const next = { ...d, ...moving };
          for (const id of ended) delete next[id];
          return next;
        });
      }
      setSelected((prev) => toggled(prev, changes));
      for (const c of changes) {
        if (c.type !== "remove") continue;
        setFocused((f) => (f === c.id ? null : f));
        setHovered((h) => (h === c.id ? null : h));
      }
      if (!editing || !onChange) return;
      for (const c of changes) {
        // By name: the first node with it, which is the one drawn.
        if (c.type === "position" && c.position && !c.dragging) {
          const position = c.position;
          batch.push((g) => moveNode(g, c.id, position));
        }
        if (c.type === "remove") batch.push((g) => edited(removeNode(g, c.id), g));
      }
    },
    [editing, onChange, batch],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      setSelectedEdges((prev) => toggled(prev, changes));
      if (!editing || !onChange) return;
      // By key, not index: a node removal in the same gesture may already have shifted the indexes
      // (or removed the edge with its node, which leaves nothing to do).
      for (const c of changes) if (c.type === "remove") batch.push((g) => disconnectKey(g, edgeKeyOf(c.id)));
    },
    [editing, onChange, batch],
  );

  const toEdge = (c: Connection | Edge) => ({ from_node: c.source, from_port: c.sourceHandle ?? "", to_node: c.target, to_port: c.targetHandle ?? "" });
  const isValidConnection = useCallback((c: Connection | Edge) => connect(graph, kinds, toEdge(c)).ok, [graph, kinds]);
  const onConnect = useCallback(
    (c: Connection) => {
      if (!editing || !onChange) return;
      batch.push((g) => edited(connect(g, kinds, toEdge(c)), g));
    },
    [editing, onChange, kinds, batch],
  );

  // Stable across renders: a new handler or label object on every render makes React Flow redraw
  // every node and edge wrapper, which on a large graph during a run costs more than the change did.
  const openNode = useCallback((_: unknown, n: Node) => onOpen?.({ type: "node", id: n.id }), [onOpen]);
  const openEdge = useCallback((_: unknown, e: Edge) => onOpen?.({ type: "edge", index: edgeIndex(e.id) }), [onOpen]);
  const { onNodeClick, onEdgeClick } = props;
  const startReadable = props.startReadable ?? false;
  // The step of the run that needs attention, in the flow's order (`CanvasProps.attend`).
  const order = useMemo(() => (props.attend ? readingOrder(graph).map((n) => n.id) : []), [props.attend, graph]);
  const attention = useMemo(() => (props.attend ? attentionStep(order, states) : null), [props.attend, order, states]);
  // Whether the person moved the view while a run is shown (dragged, scrolled, pinched, used a zoom control,
  // tabbed to a step, or picked a step by click or by Enter or Space): from then on, for that run, the canvas
  // does not move it for them. A move made with no run attended (while editing) counts for no run.
  const follow = useRef(newFollow());
  const attending = props.attend ?? false;
  const markMoved = useCallback(() => personMoved(follow.current, attending), [follow, attending]);
  // One click: the host's `onNodeClick` in every mode, else (nothing to drag or connect outside edit
  // mode) the read-only open. React Flow sends no click after a drag; a control inside the step keeps its own.
  // Any click on a step, its controls included, is the person's: the canvas stops following the run.
  const clickNode = useCallback(
    (e: ReactMouseEvent, n: Node) => {
      markMoved();
      if (onAControl(e)) return;
      if (onNodeClick) onNodeClick(n.id);
      else if (!editing) onOpen?.({ type: "node", id: n.id });
    },
    [onNodeClick, editing, onOpen, markMoved],
  );
  const clickEdge = useCallback(
    (e: ReactMouseEvent, edge: Edge) => {
      if (!onAControl(e)) onEdgeClick?.(edgeIndex(edge.id));
    },
    [onEdgeClick],
  );
  const ariaLabels = useMemo(() => flowLabels(t, editing), [t, editing]);
  const onMoveStart = useCallback(
    (event: unknown) => {
      // A move the canvas makes has no event behind it; the person's drag, wheel (a pan, or a zoom with Ctrl or
      // Cmd) or pinch does.
      if (event) personMoved(follow.current, attending);
    },
    [follow, attending],
  );
  const onFocusStep = useCallback(
    (e: FocusEvent<HTMLElement>) => {
      const step = e.target instanceof HTMLElement && e.target.classList.contains("react-flow__node");
      if (step && keyboardFocus(e.target)) personMoved(follow.current, attending);
    },
    [follow, attending],
  );
  // Enter or Space on a step selects it (React Flow's keys, `canvas.flow.node_help`): the keyboard's click.
  const onKeySelectStep = useCallback(
    (e: ReactKeyboardEvent<HTMLElement>) => {
      const step = e.target instanceof HTMLElement && e.target.classList.contains("react-flow__node");
      if (step && STEP_SELECT_KEYS.has(e.key)) personMoved(follow.current, attending);
    },
    [follow, attending],
  );
  // Outside edit mode Enter or Space on a step opens it, as a click does (`canvas.flow.node_help_readonly`). React
  // Flow's own keys only select it.
  const onKeyOpenStep = useCallback(
    (e: ReactKeyboardEvent<HTMLElement>) => {
      if (editing || !STEP_SELECT_KEYS.has(e.key)) return;
      const el = e.target;
      if (!(el instanceof HTMLElement) || !el.classList.contains("react-flow__node") || !el.dataset.id) return;
      e.preventDefault();
      if (onNodeClick) onNodeClick(el.dataset.id);
      else onOpen?.({ type: "node", id: el.dataset.id });
    },
    [editing, onNodeClick, onOpen],
  );
  const fitOptions = props.readableZoom ? FIT_VIEW_READABLE : FIT_VIEW;
  const rootRef = useRef<HTMLElement>(null);
  useImperativeHandle(
    ref,
    () => ({
      focusNode(id: string) {
        const el = rootRef.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"]`) ?? null;
        el?.focus();
        return el;
      },
    }),
    [],
  );

  return (
    <section
      ref={rootRef}
      onFocusCapture={props.attend ? onFocusStep : undefined}
      onKeyDownCapture={props.attend ? onKeySelectStep : undefined}
      onKeyDown={onKeyOpenStep}
      onFocus={onFocusLight}
      onBlur={onBlurLight}
      aria-label={label}
      className="oaf-canvas h-full min-h-96 w-full overflow-hidden rounded-lg border border-border bg-canvas"
      data-mode={mode}
    >
      <AppearContext.Provider value={props.appear ?? false}>
        <ContentContext.Provider value={nodeComponent}>
          <MetaContext.Provider value={nodeMeta}>
            <MetaIdContext.Provider value={metaPrefix}>
            <EdgeOpenContext.Provider value={onEdgeClick}>
            <ReactFlow<FlowNode>
              // The flow's id names React Flow's own descriptions, which a step's description joins (`NODE_KEYS_DESC`).
              id={metaIds}
              nodes={nodes}
              edges={edges}
              nodeTypes={NODE_TYPES}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              isValidConnection={isValidConnection}
              nodesDraggable={editing}
              nodesConnectable={editing}
              elementsSelectable
              nodesFocusable
              edgesFocusable
              edgesReconnectable={false}
              deleteKeyCode={editing ? ["Delete", "Backspace"] : null}
              onNodeDoubleClick={openNode}
              onNodeClick={onNodeClick || !editing ? clickNode : undefined}
              onEdgeClick={onEdgeClick ? clickEdge : undefined}
              onEdgeDoubleClick={openEdge}
              onNodeMouseEnter={onNodeEnter}
              onNodeMouseLeave={onNodeLeave}
              ariaLabelConfig={ariaLabels}
              fitView={!startReadable}
              fitViewOptions={fitOptions}
              onMoveStart={onMoveStart}
              panOnScroll
              zoomOnScroll={false}
              zoomOnPinch
              zoomActivationKeyCode={ZOOM_KEYS}
              minZoom={0.2}
              proOptions={PRO_OPTIONS}
            >
              <ViewportStart startReadable={startReadable} target={attention} follow={follow} run={props.attend ? props.attendKey : undefined} />
              {props.refit && !startReadable && <RefitOnResize options={fitOptions} follow={follow} />}
              <Background gap={24} size={1} />
              {/* With `startReadable`, "Fit" shows the whole graph however small; the button after it goes
                  back to the reading size. */}
              <Controls showInteractive={false} fitViewOptions={startReadable ? FIT_VIEW : fitOptions} onZoomIn={markMoved} onZoomOut={markMoved} onFitView={markMoved}>
                {startReadable && <ReadableStart onUse={markMoved} />}
              </Controls>
              {showLegend &&
                graph.nodes.length > 0 &&
                (props.legendTarget ? (
                  createPortal(<CanvasLegend roles={legendRoles} states={legendStates} looks={legendLooks} edges={legendEdges} stateLabels={{ waiting_for_person: t("ds.needs_you") }} placement="down" />, props.legendTarget)
                ) : (
                  <Panel position="top-right" className="oaf-legend-dock">
                    <CanvasLegend roles={legendRoles} states={legendStates} looks={legendLooks} edges={legendEdges} stateLabels={{ waiting_for_person: t("ds.needs_you") }} placement="down" />
                  </Panel>
                ))}
            </ReactFlow>
            </EdgeOpenContext.Provider>
            </MetaIdContext.Provider>
          </MetaContext.Provider>
        </ContentContext.Provider>
      </AppearContext.Provider>
    </section>
  );
}
