// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent diagram** (proposal v1 section 4.7; mockups `agent-diagram.html`): the agent page's main
 * component, read first. Four stages left to right — inputs → the agent (instructions, model, memory,
 * limits) → capabilities, and the agent → its output — in the workflow canvas's node look (kind tile,
 * name, kind line), without ports, dragging, zoom or a minimap: the stage order is the layout.
 *
 * - **Every node is a button** in reading order. It opens the right panel on Edit at its field for
 *   whoever edits, or its read-only details for whoever only uses the agent (`onOpen`). The node a
 *   panel shows stays marked (`aria-current`) until the panel closes or shows something else.
 * - **The lines are SVG drawn from the nodes' boxes** (measured, redrawn on resize), decorative for
 *   assistive technology: the order is in the stage headings and in "View as list", which shows the
 *   same nodes as four lists under headings, opening with a sentence that says the order. Pointing at
 *   or focusing a node brings its lines forward, and their calm dashes then travel from the source to the
 *   target. At rest every line is still, with an arrowhead at its target that shows the direction (the diagram
 *   rule, src/ds/LAYOUT.md "Diagram edges"); under reduced motion nothing moves and a mid-line chevron shows it too.
 * - **A draft run in Chat moves along it** (slice C3c, `run`): the edges it took stay highlighted, the one
 *   it is on now carries a faster flow, the node it works in is marked, and the edge into a failed node is
 *   red. A node the agent calls has two lines side by side (`pairPaths`), the call out and the result back:
 *   the one that is the run's moment (the call in flight, or its result until the agent's next step) is
 *   highlighted with the faster flow in its own direction, the other dim with its still dashes; both are dim
 *   when the node is not the moment, and a result that came back failed is red. Under reduced motion the live edge is a static 2 px stroke (agentPage.css). The words are
 *   Chat's (the run's status and what it is doing); the lines only show where.
 * - **Each node is drawn in its role's shape** (`NodeShape`, the canvas's roles: inputs start, the agent and
 *   sub-agents agent, tools and hosts tool, knowledge data, outputs end), and the "Legend" says what each
 *   shape means: at the end of the tools row, or, on a phone, opened from the page's More menu
 *   (`legendInMenu`). Keyboard focus follows the shape.
 * - **The tools are one row above the diagram, in the page's flow** (agent-detail-2): the page's run
 *   picker and the Diagram | List switch, then the Legend. Nothing floats over the diagram; the diagram
 *   scrolls below the row (`.oaf-ad__scroll`).
 * - **A run's marks in each node** (`run.nodes`): its state's badge and timing ("Done · 16 s", "Working · 12 s"
 *   ticking each second); once the run is over, a node it provably did not use reads "Not used" and is drawn
 *   quiet. A node the events cannot speak for (a sub-agent, the hosts) stays unmarked.
 * - **Below 960 px** the stages stack top to bottom with ONE directed connector between each pair of
 *   stages (DS-8: inputs → agent → capabilities → output), drawn by the same rule as every edge: still with an
 *   arrowhead at rest, lit while a node of either stage is pointed at or focused, flowing only while the run
 *   is on it; a connector the run has passed is marked taken and still. Under reduced motion a mid chevron
 *   points down. The diagram is the first view at every width.
 */
import {
  Bot,
  Brain,
  Braces,
  CalendarClock,
  Code,
  Eye,
  FileText,
  Gauge,
  Globe,
  Hand,
  Library,
  Mail,
  MessageSquare,
  ScrollText,
  Send,
  Webhook,
  Wrench,
  Cpu,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type ReactNode } from "react";
import { CanvasLegend, type LegendEdge } from "../../ds/canvas/CanvasLegend";
import { NodeShape } from "../../ds/canvas/NodeShape";
import { SHAPE_PADDING, type NodeRole } from "../../ds/canvas/shapes";
import { cn } from "../../ds/cn";
import { AgentRobotAvatar } from "../../ds/avatar";
import { StatusBadge, type RunNodeState, type StatusLook } from "../../ds/patterns/StatusBadge";
import type { RunStatus } from "../../api/runs";
import { useT, type Translate } from "../../i18n";
import { midChevron, pairPaths, returnsResult, type AgentDiagramData, type AgentFacet, type DiagramNode, type NodeIcon } from "./agentDiagramModel";
import { edgeKey, type EdgeRun, type NodeRun, type RunHighlight } from "./runTrace";
import "./agentPage.css";

const ICONS: Record<NodeIcon, LucideIcon> = {
  conversation: MessageSquare,
  api: Code,
  webhook: Webhook,
  schedule: CalendarClock,
  watcher: Eye,
  email: Mail,
  agent: Bot,
  instructions: ScrollText,
  model: Cpu,
  memory: Brain,
  limits: Gauge,
  tool: Wrench,
  knowledge: Library,
  child: Bot,
  hosts: Globe,
  output_text: FileText,
  output_structured: Braces,
  reply: Send,
};

/** A node or facet the diagram can open: its id, and the element to return focus to. */
export type OpenNode = { id: string; node?: DiagramNode; facet?: AgentFacet; agent?: true };

export function nodeDomId(prefix: string, id: string): string {
  return `${prefix}-${id}`;
}

interface Edge {
  from: string;
  to: string;
  d: string;
  /** Which edge of a called node's pair this is (`pairPaths`); left out on a line with no return. */
  pair?: "call" | "result";
  /**
   * A stacked connector (below 960 px) joins two stages, not two nodes: the nodes of both stages (pointing at
   * one lights it) and the node edges it stands for (the run's marks on them mark it).
   */
  joins?: { nodes: string[]; keys: string[]; /** Of `keys`, those that run against the stack (a result back up): never what makes it flow. */ up?: string[] };
}

/** The stages in their order, and the node edges a stacked connector into each stands for. */
const STACK: readonly ("inputs" | "agent" | "capabilities" | "output")[] = ["inputs", "agent", "capabilities", "output"];

/** The strongest mark among a stacked connector's node edges: failed, then live, then taken. */
/**
 * A stacked connector's mark from the node edges it stands for. Between the agent and its capabilities it stands for
 * edges both ways (calls go down, results come up, `up`): it is live, and flows down, only for a live call; a live
 * result alone draws it taken (lit and still), so its dashes never run against the data (review 313 P2-3).
 */
export function connectorRun(joins: { keys: string[]; up?: string[] }, edges: Readonly<Record<string, EdgeRun | undefined>>): EdgeRun | undefined {
  const mark = strongestRun(joins.keys.map((k) => edges[k]));
  if (mark !== "live") return mark;
  const up = new Set(joins.up ?? []);
  return joins.keys.some((k) => !up.has(k) && edges[k] === "live") ? "live" : "run";
}

export function strongestRun(marks: readonly (EdgeRun | undefined)[]): EdgeRun | undefined {
  if (marks.includes("failed")) return "failed";
  if (marks.includes("live")) return "live";
  return marks.includes("run") ? "run" : undefined;
}

/**
 * The run's mark on each stacked connector, in stage order. A connector with no mark of its own before one that
 * has a mark is taken: the run passed that way to get further down (the pair to a called node is only marked
 * while it is the moment, so the capabilities connector would otherwise go blank once the call is back).
 */
export function stackedRuns(own: readonly (EdgeRun | undefined)[]): (EdgeRun | undefined)[] {
  const out = [...own];
  for (let i = out.length - 2; i >= 0; i--) if (out[i] === undefined && out[i + 1] !== undefined) out[i] = "run";
  return out;
}

/** A duration as a person says it: under a second, seconds, minutes and seconds, then hours and minutes. */
export function runDuration(ms: number, t: Translate): string {
  if (ms < 1000) return t("agent_page.run.under_second");
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return t("agent_page.run.seconds", { count: seconds });
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const min = Math.floor((seconds % 3600) / 60);
    return min === 0 ? t("agent_page.run.hours", { count: h }) : t("agent_page.run.hours_minutes", { h, m: min });
  }
  const m = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? t("agent_page.run.minutes", { count: m }) : t("agent_page.run.minutes_seconds", { m, s: rest });
}

/**
 * The finer look of the agent node's mark from the run's own status (feedback states): Queued and Starting
 * are the system working on it (activity tone, an hourglass or a spinner), Timed out is a warning of its own.
 */
export function agentLook(mark: NodeRun | undefined, status: RunStatus | undefined): StatusLook | undefined {
  if (!mark || mark.stopped) return undefined;
  if (mark.state === "running" && (status === "queued" || status === "starting")) return status;
  if (mark.state === "failed" && status === "timed_out") return "timed_out";
  return undefined;
}

/** The word for a run's state in a node ("Working", "Done", "Stopped", "Needs you", "Queued"). */
function runWord(mark: NodeRun, t: Translate, look?: StatusLook): string {
  if (mark.stopped) return t("agent_page.run.stopped");
  if (look) return t(`status.${look}`);
  if (mark.state === "running") return t("agent_page.run.working");
  if (mark.state === "waiting_for_person") return t("agent_page.run.needs_you");
  return t(`status.${mark.state}`);
}

/** What a run did in a node: its state's badge, with the time it took or, while it works, ticking. */
function RunMark({ mark, look }: { mark: NodeRun; look?: StatusLook }) {
  const t = useT();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (mark.since === undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [mark.since]);
  const ms = mark.since !== undefined ? Math.max(0, now - mark.since) : mark.ms;
  const word = runWord(mark, t, look);
  const label = ms === null ? word : t("agent_page.run.with_time", { state: word, time: runDuration(ms, t) });
  return <StatusBadge state={mark.state} look={look} label={label} className="oaf-ad__run" />;
}

/** The legend's edge mark for each way a run took an edge. */
const EDGE_MARK: Record<EdgeRun, LegendEdge> = { run: "passed", live: "running", failed: "failed" };

/**
 * Inline padding for a node's shape: its own padding, the border it no longer draws (the shape does) and what
 * a slanted or pointed side needs.
 */
const shapePad = (role: NodeRole): CSSProperties => ({
  paddingInlineStart: `calc(var(--_pad) + var(--oaf-border-width) + ${SHAPE_PADDING[role].start}px)`,
  paddingInlineEnd: `calc(var(--_pad) + var(--oaf-border-width) + ${SHAPE_PADDING[role].end}px)`,
});

/** Whether this element has focus the browser would mark (keyboard, not a click). jsdom may not know the selector. */
function focusVisible(el: EventTarget): boolean {
  if (!(el instanceof Element)) return false;
  try {
    return el.matches(":focus-visible");
  } catch {
    return false;
  }
}

/**
 * Drawn again only when what it shows changes: typing in the Edit tab re-renders the page on every key,
 * and most keys change nothing on the diagram. `onOpen` and `toolbar` must stay current without that
 * (the page passes a stable `onOpen`; the toolbar follows `listView`).
 */
export const AgentDiagram = memo(
  AgentDiagramView,
  (a, b) =>
    a.selected === b.selected &&
    a.listView === b.listView &&
    a.idPrefix === b.idPrefix &&
    a.onOpen === b.onOpen &&
    a.runStatus === b.runStatus &&
    a.legendInMenu === b.legendInMenu &&
    a.legendOpen === b.legendOpen &&
    JSON.stringify(a.run ?? null) === JSON.stringify(b.run ?? null) &&
    JSON.stringify(a.data) === JSON.stringify(b.data),
);

function AgentDiagramView({
  data,
  idPrefix,
  selected,
  listView,
  onOpen,
  toolbar,
  run = null,
  runStatus,
  legendInMenu = false,
  legendOpen,
  onLegendOpenChange,
  legendReturnFocus,
}: {
  data: AgentDiagramData;
  /** Prefix of every node's element id, so focus can be sent back to the node that opened the panel. */
  idPrefix: string;
  selected: string | null;
  listView: boolean;
  onOpen(open: OpenNode): void;
  /** The page's tools (the run picker, Diagram | List), first in the tools row above the diagram. */
  toolbar: ReactNode;
  /** On a phone the Legend is an item of the page's More menu: no Legend button in the row, opened by `legendOpen`. */
  legendInMenu?: boolean;
  legendOpen?: boolean;
  onLegendOpenChange?(open: boolean): void;
  /** Where focus goes when the Legend opened from the menu closes (the More button). Stable. */
  legendReturnFocus?(): HTMLElement | null;
  /** Where the latest draft run is, from Chat (`runHighlight`). */
  run?: RunHighlight | null;
  /** That run's own status, for the agent node's finer look (Queued, Starting, Timed out). */
  runStatus?: RunStatus;
}) {
  const t = useT();
  // The node the pointer is over, and the node keyboard focus is on (`:focus-visible` only, as on the canvas: a
  // click focuses too and must not light the lines). Keyboard focus wins, and moving the pointer away keeps it.
  const [pointed, setPointed] = useState<string | null>(null);
  const [keyed, setKeyed] = useState<string | null>(null);
  const hover = keyed ?? pointed;
  const graphRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<{ width: number; height: number; list: Edge[] }>({ width: 0, height: 0, list: [] });

  // The lines depend on the diagram's content, not on the object it arrives in (a new one each render).
  const shape = JSON.stringify(data);
  const dataRef = useRef(data);
  useLayoutEffect(() => {
    dataRef.current = data;
  });
  const measure = useCallback(() => {
    const data = dataRef.current;
    const root = graphRef.current;
    if (!root) return;
    const lines = window.getComputedStyle(root).getPropertyValue("--oaf-ad-lines").trim();
    if (lines === "none") {
      setEdges((e) => (e.list.length === 0 ? e : { width: 0, height: 0, list: [] }));
      return;
    }
    const origin = root.getBoundingClientRect();
    const box = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left - origin.left, right: r.right - origin.left, top: r.top - origin.top, bottom: r.bottom - origin.top, mid: (r.top + r.bottom) / 2 - origin.top };
    };
    const nodeBox = (id: string) => box(root.querySelector(`[data-node-id="${CSS.escape(id)}"]`));
    if (lines === "stacked") {
      // One straight connector down the middle, from the end of a stage to the heading of the next, a little
      // short of both so the arrowhead does not touch the heading.
      const stageBox = (id: string) => box(root.querySelector(`[data-stage="${id}"]`));
      const x = Math.round(root.getBoundingClientRect().width / 2);
      const nodesOf = (id: (typeof STACK)[number]) => (id === "agent" ? ["agent"] : (id === "inputs" ? data.inputs : id === "capabilities" ? data.capabilities : data.outputs).map((n) => n.id));
      const keysInto = (id: (typeof STACK)[number]) =>
        id === "agent"
          ? data.inputs.map((n) => edgeKey(n.id, "agent"))
          : id === "capabilities"
            ? data.capabilities.flatMap((n) => [edgeKey("agent", n.id), edgeKey(n.id, "agent")])
            : data.outputs.map((n) => edgeKey("agent", n.id));
      const list: Edge[] = [];
      for (let i = 1; i < STACK.length; i++) {
        const above = stageBox(STACK[i - 1]);
        const below = stageBox(STACK[i]);
        if (!above || !below) continue;
        const y1 = Math.round(above.bottom + 4);
        const y2 = Math.round(below.top - 4);
        if (y2 - y1 < 8) continue;
        const nodes = [...nodesOf(STACK[i - 1]), ...nodesOf(STACK[i])];
        // The keys that run against the stack (a tool's result back to the agent): never what makes it flow.
        const up = STACK[i] === "capabilities" ? data.capabilities.map((n) => edgeKey(n.id, "agent")) : [];
        list.push({ from: `stage-${STACK[i - 1]}`, to: `stage-${STACK[i]}`, d: `M${x},${y1} V${y2}`, joins: { nodes, keys: keysInto(STACK[i]), up } });
      }
      const stages = box(root.querySelector(".oaf-ad__stages"));
      const next = { width: Math.ceil(stages?.right ?? 0), height: Math.ceil(stages?.bottom ?? 0), list };
      setEdges((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
      return;
    }
    const agent = nodeBox("agent");
    if (!agent) return;
    const capColumn = box(root.querySelector('[data-stage="capabilities"]'));
    const list: Edge[] = [];
    const bend = (x1: number, y1: number, x2: number, y2: number, mx: number) => {
      const r = Math.min(6, Math.abs(y2 - y1) / 2);
      if (r < 1) return `M${x1},${y1} H${x2}`;
      const dir = y2 > y1 ? 1 : -1;
      return `M${x1},${y1} H${mx - r} Q${mx},${y1} ${mx},${y1 + dir * r} V${y2 - dir * r} Q${mx},${y2} ${mx + r},${y2} H${x2}`;
    };
    for (const node of data.inputs) {
      const b = nodeBox(node.id);
      if (b) list.push({ from: node.id, to: "agent", d: bend(b.right, b.mid, agent.left - 1, agent.mid, (b.right + agent.left) / 2) });
    }
    for (const node of data.capabilities) {
      const b = nodeBox(node.id);
      if (!b) continue;
      const mx = (agent.right + b.left) / 2;
      // A node the agent calls has its call out and its result back, side by side.
      if (returnsResult(node.id)) {
        const { call, result } = pairPaths(agent.right, agent.mid, b.left, b.mid, mx);
        list.push({ from: "agent", to: node.id, d: call, pair: "call" }, { from: node.id, to: "agent", d: result, pair: "result" });
      } else list.push({ from: "agent", to: node.id, d: bend(agent.right, agent.mid, b.left - 1, b.mid, mx) });
    }
    // To the output: from the agent's name row, over the capabilities column when it is in the way.
    const startY = agent.top + 24;
    for (const node of data.outputs) {
      const b = nodeBox(node.id);
      if (!b) continue;
      const blocked = capColumn && data.capabilities.length > 0 && capColumn.top < startY && capColumn.bottom > startY;
      if (!capColumn || !blocked) {
        const mx = capColumn ? (capColumn.right + b.left) / 2 : (agent.right + b.left) / 2;
        list.push({ from: "agent", to: node.id, d: bend(agent.right, startY, b.left - 1, b.mid, mx) });
        continue;
      }
      const lane = agent.right + Math.max(8, (capColumn.left - agent.right) / 4);
      const over = capColumn.top - 12;
      const down = (capColumn.right + b.left) / 2;
      const r = 6;
      list.push({
        from: "agent",
        to: node.id,
        d: `M${agent.right},${startY} H${lane - r} Q${lane},${startY} ${lane},${startY - r} V${over + r} Q${lane},${over} ${lane + r},${over} H${down - r} Q${down},${over} ${down},${over + r} V${b.mid - r} Q${down},${b.mid} ${down + r},${b.mid} H${b.left - 1}`,
      });
    }
    // Sized from the stages, never from the graph's own scroll size: that counts this svg, so an old, wider
    // svg would keep itself (and a needless scroll of the stage) after the graph narrows.
    const stages = box(root.querySelector(".oaf-ad__stages"));
    const next = { width: Math.ceil(stages?.right ?? 0), height: Math.ceil(stages?.bottom ?? 0), list };
    setEdges((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    // `shape` stands for `data`, read through its ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape]);

  useLayoutEffect(() => {
    if (listView) return;
    measure();
    const root = graphRef.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(root);
    for (const el of root.querySelectorAll("[data-node-id]")) observer.observe(el);
    return () => observer.disconnect();
  }, [measure, listView]);

  const active = (edge: Edge) => {
    if (hover === null) return false;
    const node = hover.startsWith("facet-") ? "agent" : hover;
    if (edge.joins) return edge.joins.nodes.includes(node);
    return edge.from === hover || edge.to === hover || (node === "agent" && edge.from === "agent");
  };
  // The stacked connectors' marks, worked out together (a connector before a marked one is taken).
  const stacked = edges.list.filter((e) => e.joins);
  const stackedMarks = run ? stackedRuns(stacked.map((e) => connectorRun(e.joins!, run.edges))) : [];
  const runOf = (edge: Edge): EdgeRun | undefined => (edge.joins ? stackedMarks[stacked.indexOf(edge)] : run?.edges[edgeKey(edge.from, edge.to)]);
  /** The run's current moment is this edge: a call in flight, or a result the agent has not taken in yet. */
  const momentOf = (edge: Edge) => edge.pair !== undefined && run?.moments[edge.pair === "call" ? edge.to : edge.from] === edge.pair;
  /** A pair edge a run is shown on but that is not its moment (nor a result that failed): dim, with its still dashes. */
  const quiet = (edge: Edge) => run !== null && edge.pair !== undefined && runOf(edge) === undefined;
  const nodeRun = (id: string) => (run?.live === id ? "live" : run?.failed === id ? "failed" : undefined);
  const markOf = (id: string): NodeRun | undefined => run?.nodes[id];
  const lookOf = (id: string): StatusLook | undefined => (id === "agent" ? agentLook(markOf("agent"), runStatus) : undefined);
  /** Once a run is over, a node it provably did not use: quiet, and it says so (`RunHighlight.unused`). */
  const notUsed = (id: string) => !!run?.unused.includes(id);
  /**
   * The run's state in words for the node's button (`aria-describedby`): only the word, never the ticking time, so
   * a screen reader is not told a new description every second. `null` when the run says nothing about the node.
   */
  const runSays = (id: string): string | null => {
    const mark = markOf(id);
    if (mark) return runWord(mark, t, lookOf(id));
    return notUsed(id) ? t("agent_page.run.not_used") : null;
  };
  const describedBy = (id: string, kindId: string) => (runSays(id) === null ? kindId : `${kindId} ${nodeDomId(idPrefix, id)}-run`);
  const marks = (id: string) => {
    const mark = markOf(id);
    const says = runSays(id);
    const description = says !== null && (
      <span id={`${nodeDomId(idPrefix, id)}-run`} className="sr-only">
        {says}
      </span>
    );
    // Keyed by its start, so a new start begins its own count rather than the last one's. The visible mark is
    // hidden from assistive technology: the button's description says the same, without the seconds.
    if (mark)
      return (
        <>
          <span aria-hidden className="contents">
            <RunMark key={mark.since ?? "over"} mark={mark} look={lookOf(id)} />
          </span>
          {description}
        </>
      );
    if (says !== null)
      return (
        <>
          <span aria-hidden className="oaf-ad__not-used">
            {says}
          </span>
          {description}
        </>
      );
    return null;
  };
  const shapeOf = (id: string, role: NodeRole, status: DiagramNode["status"]) => {
    const state: RunNodeState | undefined = markOf(id)?.state;
    return (
      <NodeShape
        role={role}
        stroke={state === "running" || state === "failed" ? 2 : 1}
        state={state}
        problem={status === "problem"}
        unused={status === "off" || notUsed(id)}
        selected={selected === id}
      />
    );
  };
  const pointer = (id: string) => ({
    onPointerEnter: () => setPointed(id),
    onPointerLeave: () => setPointed((h) => (h === id ? null : h)),
    onFocus: (e: FocusEvent<HTMLElement>) => {
      if (focusVisible(e.target)) setKeyed(id);
    },
    onBlur: (e: FocusEvent<HTMLElement>) => {
      if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setKeyed((k) => (k === id ? null : k));
    },
  });

  const nodeView = (node: DiagramNode) => {
    const Icon = ICONS[node.icon];
    return (
      <div
        className="oaf-ad__node oaf-shape-focus"
        data-node-id={node.id}
        data-shape={node.role}
        data-status={selected === node.id ? "selected" : node.status}
        data-run={nodeRun(node.id)}
        data-run-used={notUsed(node.id) ? "no" : undefined}
        style={shapePad(node.role)}
        {...pointer(node.id)}
      >
        {shapeOf(node.id, node.role, node.status)}
        {node.agent ? (
          // A sub-agent is named by its own avatar, the agent node's 28 px tile, never the generic agent glyph.
          <AgentRobotAvatar agentId={node.agent.id} robotSeed={node.agent.robotSeed} pictureFileId={node.agent.pictureFileId} size={28} />
        ) : (
          <span className="oaf-ad__icon" aria-hidden>
            <Icon />
          </span>
        )}
        <div className="oaf-ad__body">
          <button
            type="button"
            id={nodeDomId(idPrefix, node.id)}
            className={cn("oaf-ad__open oaf-shape-focus-target", node.code && "font-mono")}
            aria-current={selected === node.id ? "true" : undefined}
            aria-describedby={describedBy(node.id, `${nodeDomId(idPrefix, node.id)}-kind`)}
            onClick={() => onOpen({ id: node.id, node })}
          >
            {node.title}
          </button>
          <span id={`${nodeDomId(idPrefix, node.id)}-kind`} className="oaf-ad__kind">
            {node.kind}
            {node.notes.map((note) => (
              <span key={note} className="oaf-ad__note" data-tone={node.status === "problem" ? "danger" : undefined}>
                {node.status === "problem" && <TriangleAlert aria-hidden className="oaf-ad__note-icon" />}
                {note}
              </span>
            ))}
          </span>
          {node.badge && (
            <span className="oaf-ad__badge">
              <Hand aria-hidden />
              {node.badge}
            </span>
          )}
          {marks(node.id)}
        </div>
      </div>
    );
  };

  const agentView = (
    <div
      className="oaf-ad__node oaf-ad__node--agent oaf-shape-focus"
      data-node-id="agent"
      data-shape="agent"
      data-status={selected === "agent" ? "selected" : undefined}
      data-run={nodeRun("agent")}
      style={shapePad("agent")}
      {...pointer("agent")}
    >
      {shapeOf("agent", "agent", undefined)}
      <div className="oaf-ad__head">
        {/* The agent's own avatar where the other nodes have their kind's icon: the same 28 px tile. */}
        <AgentRobotAvatar agentId={data.agent.agentId} robotSeed={data.agent.robotSeed} pictureFileId={data.agent.pictureFileId} size={28} />
        <div className="oaf-ad__body">
          <button
            type="button"
            id={nodeDomId(idPrefix, "agent")}
            className="oaf-ad__open oaf-shape-focus-target"
            aria-current={selected === "agent" ? "true" : undefined}
            aria-describedby={describedBy("agent", `${nodeDomId(idPrefix, "agent")}-kind`)}
            onClick={() => onOpen({ id: "agent", agent: true })}
          >
            {data.agent.title}
          </button>
          <span id={`${nodeDomId(idPrefix, "agent")}-kind`} className="oaf-ad__kind">
            {data.agent.kind}
          </span>
          {marks("agent")}
        </div>
      </div>
      <ul className="oaf-ad__facets">
        {data.agent.facets.map((facet) => {
          // A problem facet trades its kind's icon for the warning one and says so in its value: never a red edge.
          const problem = facet.status === "problem";
          const Icon = problem ? TriangleAlert : ICONS[facet.icon];
          const id = `facet-${facet.id}`;
          return (
            <li key={facet.id}>
              <button
                type="button"
                id={nodeDomId(idPrefix, id)}
                className="oaf-ad__facet"
                data-status={selected === id ? "selected" : facet.status}
                data-problem={problem ? "" : undefined}
                aria-current={selected === id ? "true" : undefined}
                onClick={() => onOpen({ id, facet })}
                {...pointer(id)}
              >
                <Icon aria-hidden className="oaf-ad__facet-icon" />
                <span className="oaf-ad__facet-text">
                  <span className="oaf-ad__facet-label">{facet.label}</span>
                  <span className="oaf-ad__facet-value">{facet.value}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  const stages: { id: string; title: string; count?: number; body: ReactNode }[] = [
    { id: "inputs", title: t("agent_page.stage_inputs"), count: data.inputs.length, body: data.inputs.map((n) => <li key={n.id}>{nodeView(n)}</li>) },
    { id: "agent", title: t("agent_page.stage_agent"), body: <li>{agentView}</li> },
    {
      id: "capabilities",
      title: t("agent_page.stage_capabilities"),
      count: data.capabilities.length,
      body:
        data.capabilities.length > 0 ? (
          data.capabilities.map((n) => <li key={n.id}>{nodeView(n)}</li>)
        ) : (
          <li className="oaf-ad__placeholder bg-canvas">{t("agent_page.capabilities_empty")}</li>
        ),
    },
    { id: "output", title: t("agent_page.stage_output"), count: data.outputs.length, body: data.outputs.map((n) => <li key={n.id}>{nodeView(n)}</li>) },
  ];

  const legendRoles: NodeRole[] = ["agent", ...data.inputs.map((n) => n.role), ...data.capabilities.map((n) => n.role), ...data.outputs.map((n) => n.role)];

  return (
    <section aria-label={t("agent_page.diagram")} className="oaf-ad" data-view={listView ? "list" : "diagram"}>
      <div className="oaf-ad__tools" role="group" aria-label={t("agent_page.tools")} data-legend-in-menu={legendInMenu || undefined}>
        {toolbar}
        <CanvasLegend
          className="oaf-ad__legend"
          roles={legendRoles}
          // A stopped node's badge says "Stopped", not its state's word: the legend lists the states as the nodes say them.
          states={run ? Object.values(run.nodes).filter((m) => !m.stopped).map((m) => m.state) : undefined}
          stateLabels={{ running: t("agent_page.run.working"), waiting_for_person: t("agent_page.run.needs_you") }}
          // Queued, Starting and Timed out as the agent node draws them (feedback states, run mode).
          looks={run ? [lookOf("agent")].filter((look): look is StatusLook => look !== undefined) : undefined}
          edges={run ? Object.values(run.edges).map((e) => EDGE_MARK[e]) : undefined}
          align="end"
          placement="down"
          toggle={!legendInMenu}
          open={legendOpen}
          onOpenChange={onLegendOpenChange}
          returnFocus={legendReturnFocus}
        />
      </div>
      <div className="oaf-ad__scroll">
        {listView ? (
          <div className="oaf-ad__outline">
            <p className="oaf-ad__order oaf-plate w-fit">{t("agent_page.flow_order")}</p>
            {stages.map((stage) => (
              <section key={stage.id} aria-labelledby={`${idPrefix}-list-${stage.id}`} className="oaf-ad__outline-stage">
                <h2 id={`${idPrefix}-list-${stage.id}`} className="oaf-ad__stage-title oaf-plate w-fit">
                  {stage.title}
                  {stage.count !== undefined && <span className="oaf-ad__stage-count">{stage.count}</span>}
                </h2>
                <ul className="oaf-ad__nodes">{stage.body}</ul>
              </section>
            ))}
          </div>
        ) : (
          <div className="oaf-ad__graph" ref={graphRef}>
            <svg className="oaf-ad__lines" aria-hidden width={edges.width} height={edges.height} focusable="false">
              <defs>
                <marker id={`${idPrefix}-head`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                  <path d="M0,0 L8,4 L0,8 z" className="oaf-ad__head-mark" />
                </marker>
                <marker id={`${idPrefix}-head-active`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                  <path d="M0,0 L8,4 L0,8 z" className="oaf-ad__head-mark oaf-ad__head-mark--active" />
                </marker>
                <marker id={`${idPrefix}-head-failed`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                  <path d="M0,0 L8,4 L0,8 z" className="oaf-ad__head-mark oaf-ad__head-mark--failed" />
                </marker>
              </defs>
              {/* The run's lines last, so a live or failed one is drawn over the quiet lines it shares a trunk with. */}
              {[...edges.list.filter((e) => runOf(e) === undefined), ...edges.list.filter((e) => runOf(e) !== undefined)].map((edge) => {
                const taken = runOf(edge);
                const now = momentOf(edge);
                const lit = active(edge) || taken === "run" || taken === "live";
                const head = taken === "failed" ? "-failed" : lit ? "-active" : "";
                const mid = midChevron(edge.d);
                const dim = (!active(edge) && ((hover !== null && taken === undefined) || quiet(edge))) || undefined;
                return (
                  <g key={edgeKey(edge.from, edge.to)} data-edge={edgeKey(edge.from, edge.to)} data-pair={edge.pair} data-stacked={edge.joins ? "" : undefined}>
                    <path
                      d={edge.d}
                      className="oaf-ad__line"
                      data-active={active(edge) || undefined}
                      data-run={taken}
                      data-moment={now || undefined}
                      data-dim={dim}
                      markerEnd={`url(#${idPrefix}-head${head})`}
                    />
                    {/* The run is on this edge now: dashes travel along it, in the data's direction (red for a result
                        that came back failed). */}
                    {(taken === "live" || (now && taken === "failed")) && <path d={edge.d} className="oaf-ad__flow" data-run={taken} data-testid="edge-flow" />}
                    {/* Under reduced motion the dashes stand still and this chevron, at the middle of the line's longest
                        run, points the data's way (approved; agentPage.css shows it only then). */}
                    {mid && (
                      <path
                        d="M-3,-4 L1,0 L-3,4"
                        className="oaf-ad__mid"
                        data-testid="edge-mid"
                        transform={`translate(${mid.x} ${mid.y}) rotate(${mid.angle})`}
                        data-active={active(edge) || undefined}
                        data-run={taken}
                        data-dim={dim}
                      />
                    )}
                  </g>
                );
              })}
            </svg>
            <ol className="oaf-ad__stages">
              {stages.map((stage) => (
                <li key={stage.id} className="oaf-ad__stage" data-stage={stage.id}>
                  <h2 className="oaf-ad__stage-title oaf-plate w-fit">
                    {stage.title}
                    {stage.count !== undefined && <span className="oaf-ad__stage-count">{stage.count}</span>}
                  </h2>
                  <ul className="oaf-ad__nodes">{stage.body}</ul>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
