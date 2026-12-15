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
 *   or focusing a node brings its lines forward. Every line always carries a calm flow from its source to
 *   its target and an arrowhead at the target (the diagram rule, src/ds/LAYOUT.md "Canvas"); under reduced
 *   motion the line is still and the arrowhead shows the direction.
 * - **A draft run in Chat moves along it** (slice C3c, `run`): the edges it took stay highlighted, the one
 *   it is on now carries a faster flow, the node it works in is marked, and the edge into a failed node is
 *   red. Under reduced motion the live edge is a static 2 px stroke (agentPage.css). The words are
 *   Chat's (the run's status and what it is doing); the lines only show where.
 * - **Below 960 px** the stages stack top to bottom without lines; below 600 px the list is first.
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
  type LucideIcon,
} from "lucide-react";
import { memo, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import type { AgentDiagramData, AgentFacet, DiagramNode, NodeIcon } from "./agentDiagramModel";
import { edgeKey, type RunHighlight } from "./runTrace";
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
}: {
  data: AgentDiagramData;
  /** Prefix of every node's element id, so focus can be sent back to the node that opened the panel. */
  idPrefix: string;
  selected: string | null;
  listView: boolean;
  onOpen(open: OpenNode): void;
  /** The "View as list" switch, drawn in the floating island at the bottom start. */
  toolbar: ReactNode;
  /** Where the latest draft run is, from Chat (`runHighlight`). */
  run?: RunHighlight | null;
}) {
  const t = useT();
  const [hover, setHover] = useState<string | null>(null);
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
    if (window.getComputedStyle(root).getPropertyValue("--oaf-ad-lines").trim() === "none") {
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
      if (b) list.push({ from: "agent", to: node.id, d: bend(agent.right, agent.mid, b.left - 1, b.mid, (agent.right + b.left) / 2) });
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

  const active = (edge: Edge) => hover !== null && (edge.from === hover || edge.to === hover || (hover.startsWith("facet-") && edge.from === "agent"));
  const runOf = (edge: Edge) => run?.edges[edgeKey(edge.from, edge.to)];
  const nodeRun = (id: string) => (run?.live === id ? "live" : run?.failed === id ? "failed" : undefined);
  const pointer = (id: string) => ({
    onPointerEnter: () => setHover(id),
    onPointerLeave: () => setHover((h) => (h === id ? null : h)),
    onFocus: () => setHover(id),
    onBlur: () => setHover((h) => (h === id ? null : h)),
  });

  const nodeView = (node: DiagramNode) => {
    const Icon = ICONS[node.icon];
    return (
      <div className="oaf-ad__node" data-node-id={node.id} data-status={selected === node.id ? "selected" : node.status} data-run={nodeRun(node.id)} {...pointer(node.id)}>
        <span className="oaf-ad__icon" aria-hidden>
          <Icon />
        </span>
        <div className="oaf-ad__body">
          <button
            type="button"
            id={nodeDomId(idPrefix, node.id)}
            className={cn("oaf-ad__open", node.code && "font-mono")}
            aria-current={selected === node.id ? "true" : undefined}
            aria-describedby={`${nodeDomId(idPrefix, node.id)}-kind`}
            onClick={() => onOpen({ id: node.id, node })}
          >
            {node.title}
          </button>
          <span id={`${nodeDomId(idPrefix, node.id)}-kind`} className="oaf-ad__kind">
            {node.kind}
            {node.notes.map((note) => (
              <span key={note} className="oaf-ad__note" data-tone={node.status === "problem" ? "danger" : undefined}>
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
        </div>
      </div>
    );
  };

  const agentView = (
    <div className="oaf-ad__node oaf-ad__node--agent" data-node-id="agent" data-status={selected === "agent" ? "selected" : undefined} data-run={nodeRun("agent")} {...pointer("agent")}>
      <div className="oaf-ad__head">
        <span className="oaf-ad__icon" aria-hidden>
          <Bot />
        </span>
        <div className="oaf-ad__body">
          <button type="button" id={nodeDomId(idPrefix, "agent")} className="oaf-ad__open" aria-current={selected === "agent" ? "true" : undefined} onClick={() => onOpen({ id: "agent", agent: true })}>
            {data.agent.title}
          </button>
          <span className="oaf-ad__kind">{data.agent.kind}</span>
        </div>
      </div>
      <ul className="oaf-ad__facets">
        {data.agent.facets.map((facet) => {
          const Icon = ICONS[facet.icon];
          const id = `facet-${facet.id}`;
          return (
            <li key={facet.id}>
              <button
                type="button"
                id={nodeDomId(idPrefix, id)}
                className="oaf-ad__facet"
                data-status={selected === id ? "selected" : facet.status}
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
          <li className="oaf-ad__placeholder">{t("agent_page.capabilities_empty")}</li>
        ),
    },
    { id: "output", title: t("agent_page.stage_output"), count: data.outputs.length, body: data.outputs.map((n) => <li key={n.id}>{nodeView(n)}</li>) },
  ];

  return (
    <section aria-label={t("agent_page.diagram")} className="oaf-ad" data-view={listView ? "list" : "diagram"}>
      {listView ? (
        <div className="oaf-ad__outline">
          <p className="oaf-ad__order">{t("agent_page.flow_order")}</p>
          {stages.map((stage) => (
            <section key={stage.id} aria-labelledby={`${idPrefix}-list-${stage.id}`} className="oaf-ad__outline-stage">
              <h2 id={`${idPrefix}-list-${stage.id}`} className="oaf-ad__stage-title">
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
            {edges.list.map((edge) => {
              const taken = runOf(edge);
              const lit = active(edge) || taken === "run" || taken === "live";
              const head = taken === "failed" ? "-failed" : lit ? "-active" : "";
              return (
                <g key={edgeKey(edge.from, edge.to)}>
                  <path
                    d={edge.d}
                    className="oaf-ad__line"
                    data-active={active(edge) || undefined}
                    data-run={taken}
                    data-dim={(hover !== null && !active(edge) && taken === undefined) || undefined}
                    markerEnd={`url(#${idPrefix}-head${head})`}
                  />
                  {/* The run is on this edge now: dashes travel along it, in the data's direction. */}
                  {taken === "live" && <path d={edge.d} className="oaf-ad__flow" data-testid="edge-flow" />}
                </g>
              );
            })}
          </svg>
          <ol className="oaf-ad__stages">
            {stages.map((stage) => (
              <li key={stage.id} className="oaf-ad__stage" data-stage={stage.id}>
                <h2 className="oaf-ad__stage-title">
                  {stage.title}
                  {stage.count !== undefined && <span className="oaf-ad__stage-count">{stage.count}</span>}
                </h2>
                <ul className="oaf-ad__nodes">{stage.body}</ul>
              </li>
            ))}
          </ol>
        </div>
      )}
      <div className="oaf-ad__tools">{toolbar}</div>
    </section>
  );
}
