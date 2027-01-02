// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * M16's outline view (ADR 0008 point 5): the same workflow as an ordered list of steps with their
 * connections, problems and states. It is the keyboard path for every edit the canvas offers by
 * pointer — add a step, move it, connect an output port to an input port, disconnect, remove, open a
 * step's or a connection's panel — and the screen-reader path, since a drawn graph is hard to follow by ear.
 *
 * It takes the same props as `Canvas`, so a host shows either or both over one draft. A step's meta
 * (`nodeMeta`: Paused, Stopped, New) is on the side of its row, as the mockup's `.oaf-list__side`, and a step
 * that starts nothing (`unused`) has its title muted, as on the canvas (oaf-ui#134).
 */
import { useTranslation } from "react-i18next";
import { CircleAlert } from "lucide-react";
import { createElement, useEffect, useId, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import canvasScreenWords from "../../i18n/lazy/canvasScreen.json";
import { Button } from "../components/button";
import { Input } from "../components/input";
import { cn } from "../cn";
import { StatusBadge, type RunNodeState, type StatusLook } from "../patterns/StatusBadge";
import { portText } from "./portText";
import { addNode, connect, disconnect, edgeKey, moveNode, outlineEntries, readingOrder, removeNode, type EditRefusal, type NodePosition, type OutlineEntry, type WorkflowGraph, type WorkflowNode } from "./graph";
import { NodeKindIcon } from "./nodeIcon";
import { AgentStepAvatar, agentStepId } from "../avatar/AgentStep";
import { CanvasLegend } from "./CanvasLegend";
import { ShapeGlyph } from "./NodeShape";
import { roleOf, type NodeRole } from "./shapes";
import { NODE_KIND_GROUPS, addableKinds, indexKinds, kindOf, portsOf, type NodeKindIndex } from "./nodeKinds";
import { ProblemList, generalProblems, problemsFor } from "./problems";
import type { CanvasProps } from "./types";

addCatalogue(canvasScreenWords);

// A native select cannot carry the ::after hit region, so it is drawn 44 px tall (TOKENS.md "Sizes").
const SELECT =
  "h-control-lg w-full min-w-0 rounded-md border border-border-strong bg-surface px-2 text-sm text-fg disabled:opacity-60";

/** How far one press of a move button moves a step, in canvas units. */
export const MOVE_STEP = 40;

/**
 * A DOM id for a step's heading: node names are `[a-z0-9_]`, so they are safe in an id. A duplicate
 * name (the save reports it) is told apart by its index.
 */
function headingId(base: string, nodeId: string, duplicateIndex?: number) {
  return duplicateIndex === undefined ? `${base}-node-${nodeId}` : `${base}-node-${nodeId}--${duplicateIndex}`;
}

function entryHeading(base: string, entry: OutlineEntry) {
  return headingId(base, entry.node.id, entry.duplicate ? entry.index : undefined);
}

export function CanvasOutline(props: CanvasProps) {
  const { graph, mode, onChange, onOpen, label, problems } = props;
  const t = useT();
  const base = useId().replace(/:/g, "");
  const editing = mode === "edit" && !!onChange;
  const kinds = useMemo(() => indexKinds(props.kinds), [props.kinds]);
  const entries = useMemo(() => outlineEntries(graph), [graph]);
  const [announcement, setAnnouncement] = useState("");
  const [refusal, setRefusal] = useState<string | null>(null);
  // Where focus goes after the edit that is being drawn: a step's heading, or the add form.
  const focusNext = useRef<string | null>(null);
  const addKindRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    if (target === "add") addKindRef.current?.focus();
    else document.getElementById(target)?.focus();
  });

  const apply = (result: { ok: true; graph: WorkflowGraph } | { ok: false; reason: EditRefusal }, said: string, focus?: string) => {
    if (!result.ok) {
      setRefusal(t(`canvas.refused.${result.reason}`));
      return false;
    }
    setRefusal(null);
    setAnnouncement(said);
    if (focus) focusNext.current = focus;
    onChange?.(result.graph);
    return true;
  };

  // A problem no step owns goes above the list.
  const general = generalProblems(problems, graph);
  // The legend: the shapes of the steps listed and, in a run, their states (the list draws no edges).
  const legendRoles = useMemo(() => new Set<NodeRole>(graph.nodes.map((n) => roleOf(kindOf(kinds, n)))), [graph, kinds]);
  const { states, looks } = props;
  // A step listed in a finer look is in the legend by its look, not by its state (as on the canvas).
  const legendStates = useMemo(
    () => (mode === "run" && states ? new Set(graph.nodes.filter((n) => !looks?.[n.id]).map((n) => states[n.id]).filter((s): s is RunNodeState => s !== undefined)) : undefined),
    [mode, states, looks, graph],
  );
  const legendLooks = useMemo(
    () => (mode === "run" && states && looks ? new Set(graph.nodes.filter((n) => states[n.id]).map((n) => looks[n.id]).filter((l): l is StatusLook => l !== undefined)) : undefined),
    [mode, states, looks, graph],
  );

  return (
    <section aria-labelledby={`${base}-title`} className="grid gap-4" data-mode={mode}>
      <h2 id={`${base}-title`} className="text-base font-semibold text-fg">
        {t("canvas.outline.title", { name: label })}
      </h2>
      {(props.legend ?? true) && entries.length > 0 && <CanvasLegend roles={legendRoles} states={legendStates} looks={legendLooks} stateLabels={{ waiting_for_person: t("ds.needs_you") }} align="start" placement="inline" />}
      <ProblemList problems={general} />
      {entries.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("canvas.outline.empty")}</p>
      ) : (
        <ol className="grid gap-3" aria-label={t("canvas.outline.steps")}>
          {entries.map((entry, position) => {
            const { node } = entry;
            const hid = entryHeading(base, entry);
            return (
              <OutlineStep
                key={hid}
                headingId={hid}
                base={base}
                entry={entry}
                position={position}
                props={props}
                kinds={kinds}
                editing={editing}
                onOpen={onOpen}
                onRemove={() => {
                  const after = entries[position + 1] ?? entries[position - 1];
                  let focus = "add";
                  if (after) {
                    // A duplicate's heading carries its index, which shifts when an earlier node goes.
                    const shifted = after.duplicate && after.index > entry.index ? { ...after, index: after.index - 1 } : after;
                    focus = entryHeading(base, shifted);
                  }
                  apply(removeNode(graph, { index: entry.index }), t("canvas.announce.removed", { name: node.id }), focus);
                }}
                onMove={(to) =>
                  apply({ ok: true, graph: moveNode(graph, { index: entry.index }, to) }, t("canvas.announce.moved", { name: node.id, x: to.x, y: to.y }))
                }
                onDisconnect={(index) => {
                  const e = graph.edges[index];
                  apply(
                    disconnect(graph, index),
                    t("canvas.announce.disconnected", { from: e.from_node, from_port: portText(t, e.from_port), to: e.to_node, to_port: portText(t, e.to_port) }),
                    hid,
                  );
                }}
                onConnect={(fromPort, toNode, toPort) =>
                  apply(
                    connect(graph, kinds, { from_node: node.id, from_port: fromPort, to_node: toNode, to_port: toPort }),
                    t("canvas.announce.connected", { from: node.id, from_port: portText(t, fromPort), to: toNode, to_port: portText(t, toPort) }),
                    // The Connect button can disable itself (no input left), which would drop focus.
                    hid,
                  )
                }
              />
            );
          })}
        </ol>
      )}
      {editing && (
        <AddStep
          base={base}
          kinds={props.kinds}
          hasTrigger={graph.nodes.some((n) => kindOf(kinds, n)?.group === "trigger")}
          kindRef={addKindRef}
          onAdd={(slug, version, name) => {
            const kind = kinds.get(`${slug}@${version}`);
            if (!kind) return false;
            const r = addNode(graph, kind, name ? { id: name } : {});
            const id = r.ok ? r.graph.nodes[r.graph.nodes.length - 1].id : "";
            return apply(r, t("canvas.announce.added", { name: id }), r.ok ? headingId(base, id) : undefined);
          }}
        />
      )}
      {refusal && (
        <p role="alert" className="flex items-start gap-inline-sm text-sm text-danger">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{refusal}</span>
        </p>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  );
}

interface StepProps {
  base: string;
  headingId: string;
  entry: OutlineEntry;
  position: number;
  props: CanvasProps;
  kinds: NodeKindIndex;
  editing: boolean;
  onOpen: CanvasProps["onOpen"];
  onRemove(): void;
  onMove(to: NodePosition): void;
  onDisconnect(index: number): void;
  onConnect(fromPort: string, toNode: string, toPort: string): boolean;
}

function OutlineStep({ base, headingId: hid, entry, position, props, kinds, editing, onOpen, onRemove, onMove, onDisconnect, onConnect }: StepProps) {
  const t = useT();
  const { graph, states, nodeMeta } = props;
  const { node, duplicate } = entry;
  const kind = kindOf(kinds, node);
  const agentId = agentStepId(node);
  const kindName = kind ? t(kind.label_key) : t("canvas.kind_unknown", { kind: `${node.kind.slug}@${node.kind.version}` });
  // A duplicate shows its name's problems, duplicate_node_id among them, which is what flags it.
  const problems = problemsFor(props.problems, node.id);
  const state = states?.[node.id];
  const look = state ? props.looks?.[node.id] : undefined;
  // As on the canvas, a run's state wins over "starts nothing".
  const unused = !state && (props.unused?.has(node.id) ?? false);
  const outgoing = graph.edges.map((e, index) => ({ e, index })).filter(({ e }) => e.from_node === node.id);
  const incoming = graph.edges.map((e, index) => ({ e, index })).filter(({ e }) => e.to_node === node.id);

  return (
    <li
      aria-labelledby={hid}
      aria-current={props.current === node.id ? "true" : undefined}
      className="grid gap-2 rounded-lg border border-border bg-surface p-3 aria-[current=true]:border-border-strong aria-[current=true]:bg-selected forced-colors:aria-[current=true]:border-[Highlight]"
      data-node={node.id}
      data-duplicate={duplicate || undefined}
      data-status={unused ? "unused" : undefined}
    >
      <div className="flex flex-wrap items-start gap-2">
        {/* The role's shape beside the icon, as on the canvas; decorative, the heading names the kind. */}
        <ShapeGlyph role={roleOf(kind)} className="mt-0.5" />
        {/* An agent step shows its agent's avatar, as on the drawn node; every other step its kind's icon. */}
        {agentId ? <AgentStepAvatar agentId={agentId} size={20} className="shrink-0" /> : <NodeKindIcon kind={kind} className="mt-0.5 size-4 shrink-0 text-fg-muted" />}
        <h3 id={hid} tabIndex={-1} className={cn("text-sm", unused ? "font-normal text-fg-muted" : "font-semibold text-fg")}>
          {t("canvas.outline.step_heading", { n: position + 1, name: node.id, kind: kindName })}
        </h3>
        {duplicate && <span className="text-xs font-medium text-danger">{t("canvas.outline.duplicate")}</span>}
        {state && <StatusBadge state={state} look={look} label={state === "waiting_for_person" && !look ? t("ds.needs_you") : undefined} />}
        {/* The step's meta, from the same component and data as the drawn node's (the mockup's list side). */}
        {nodeMeta && (
          <div className="ms-auto grid max-w-72 justify-items-start gap-1 empty:hidden" data-testid="outline-meta">
            {createElement(nodeMeta, { node, kind, problems, state, look, mode: props.mode, unused })}
          </div>
        )}
      </div>
      <ProblemList problems={problems} />
      {incoming.length > 0 && (
        <p className="text-sm text-fg-muted">
          {t("canvas.outline.receives_from", {
            list: incoming.map(({ e }) => t("canvas.outline.port_of", { port: portText(t, e.from_port), name: e.from_node })).join(", "),
          })}
        </p>
      )}
      <div className="grid gap-1">
        <h4 className="text-xs font-medium text-fg-muted">{t("canvas.outline.connections")}</h4>
        {outgoing.length === 0 ? (
          <p className="text-sm text-fg-muted">{t("canvas.outline.no_connections")}</p>
        ) : (
          <ul className="grid gap-1">
            {outgoing.map(({ e, index }) => {
              const text = t("canvas.edge_label", { from: e.from_node, from_port: portText(t, e.from_port), to: e.to_node, to_port: portText(t, e.to_port) });
              return (
                <li key={`${index}:${edgeKey(e)}`} className="flex min-h-target flex-wrap items-center gap-x-2 text-sm text-fg">
                  <span>{text}</span>
                  {onOpen && (
                    <Button variant="link" size="sm" className="h-auto px-0" aria-label={t("canvas.outline.open_connection_named", { connection: text })} onClick={() => onOpen({ type: "edge", index })}>
                      {t("canvas.outline.open_connection")}
                    </Button>
                  )}
                  {editing && (
                    <Button variant="secondary" size="sm" aria-label={t("canvas.outline.disconnect_named", { connection: text })} onClick={() => onDisconnect(index)}>
                      {t("canvas.outline.disconnect")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {editing && kind && !duplicate && <ConnectForm base={base} node={node} graph={graph} kinds={kinds} onConnect={onConnect} />}
      {editing && <MoveStep base={base} entry={entry} onMove={onMove} />}
      {/* `hit-gap-sm` from the buttons above and between wrapped rows: their 44 px regions touch, never overlap. */}
      <div className={cn("flex flex-wrap gap-x-2 gap-y-hit-sm", editing && "pt-2")}>
        {onOpen && !duplicate && (
          <Button variant="secondary" size="sm" data-open-step="" aria-label={t("canvas.outline.open_step_named", { name: node.id })} onClick={() => onOpen({ type: "node", id: node.id })}>
            {t("canvas.outline.open_step")}
          </Button>
        )}
        {editing && (
          <Button
            variant="danger"
            size="sm"
            aria-label={duplicate ? t("canvas.outline.remove_duplicate_named", { name: node.id, n: position + 1 }) : t("canvas.outline.remove_named", { name: node.id })}
            onClick={onRemove}
          >
            {t("canvas.outline.remove")}
          </Button>
        )}
      </div>
    </li>
  );
}

/** Moves a step by a grid step per press, or to coordinates typed in: the canvas drag, by keyboard. */
function MoveStep({ base, entry, onMove }: { base: string; entry: OutlineEntry; onMove(to: NodePosition): void }) {
  const t = useT();
  const { node, index } = entry;
  const at = node.position;
  const [x, setX] = useState(String(Math.round(at.x)));
  const [y, setY] = useState(String(Math.round(at.y)));
  const [shown, setShown] = useState(at);
  // Follow moves made elsewhere (the canvas, the buttons) unless the person is typing.
  if (shown.x !== at.x || shown.y !== at.y) {
    setShown(at);
    setX(String(Math.round(at.x)));
    setY(String(Math.round(at.y)));
  }
  const xid = `${base}-${index}-x`;
  const yid = `${base}-${index}-y`;
  const by = (dx: number, dy: number) => onMove({ x: Math.round(at.x) + dx, y: Math.round(at.y) + dy });
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const nx = Number(x);
    const ny = Number(y);
    if (x.trim() === "" || y.trim() === "" || !Number.isFinite(nx) || !Number.isFinite(ny)) return;
    onMove({ x: Math.round(nx), y: Math.round(ny) });
  };
  const moves: [string, number, number][] = [
    ["left", -MOVE_STEP, 0],
    ["right", MOVE_STEP, 0],
    ["up", 0, -MOVE_STEP],
    ["down", 0, MOVE_STEP],
  ];
  return (
    <form onSubmit={submit} className="grid gap-2" aria-label={t("canvas.outline.move_form", { name: node.id })}>
      <p className="text-xs font-medium text-fg-muted">{t("canvas.outline.position", { x: Math.round(at.x), y: Math.round(at.y) })}</p>
      <div className="flex flex-wrap items-end gap-x-2 gap-y-hit-sm">
        {moves.map(([dir, dx, dy]) => (
          <Button key={dir} type="button" variant="secondary" size="sm" aria-label={t(`canvas.outline.move_${dir}_named`, { name: node.id })} onClick={() => by(dx, dy)}>
            {t(`canvas.outline.move_${dir}`)}
          </Button>
        ))}
        <label className="grid gap-1 text-xs font-medium text-fg-muted" htmlFor={xid}>
          {t("canvas.outline.x")}
          <Input id={xid} inputMode="numeric" className="w-24" value={x} onChange={(e) => setX(e.target.value)} />
        </label>
        <label className="grid gap-1 text-xs font-medium text-fg-muted" htmlFor={yid}>
          {t("canvas.outline.y")}
          <Input id={yid} inputMode="numeric" className="w-24" value={y} onChange={(e) => setY(e.target.value)} />
        </label>
        <Button type="submit" variant="secondary" size="sm" aria-label={t("canvas.outline.set_position_named", { name: node.id })}>
          {t("canvas.outline.set_position")}
        </Button>
      </div>
    </form>
  );
}

function ConnectForm({
  base,
  node,
  graph,
  kinds,
  onConnect,
}: {
  base: string;
  node: WorkflowNode;
  graph: WorkflowGraph;
  kinds: NodeKindIndex;
  onConnect: StepProps["onConnect"];
}) {
  const t = useT();
  const kind = kindOf(kinds, node)!;
  const outputs = portsOf(kind, node).outputs;
  const [fromPort, setFromPort] = useState(outputs[0] ?? "");
  const port = outputs.includes(fromPort) ? fromPort : (outputs[0] ?? "");
  const taken = new Set(graph.edges.filter((e) => e.from_node === node.id && e.from_port === port).map((e) => `${e.to_node}\u0000${e.to_port}`));
  const targets = readingOrder(graph)
    .filter((n) => n.id !== node.id)
    .flatMap((n) => {
      const k = kindOf(kinds, n);
      return k ? portsOf(k, n).inputs.map((p) => ({ node: n.id, port: p })) : [];
    })
    .filter((x) => !taken.has(`${x.node}\u0000${x.port}`));
  const [target, setTarget] = useState("");
  const chosen = targets.some((x) => `${x.node}\u0000${x.port}` === target) ? target : targets[0] ? `${targets[0].node}\u0000${targets[0].port}` : "";
  if (outputs.length === 0) return null;
  const fid = `${base}-${node.id}-from`;
  const tid = `${base}-${node.id}-to`;

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (!chosen) return;
    const [toNode, toPort] = chosen.split("\u0000");
    onConnect(port, toNode, toPort);
  };

  return (
    <form onSubmit={submit} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto] sm:items-end" aria-label={t("canvas.outline.connect_form", { name: node.id })}>
      <label className="grid gap-1 text-xs font-medium text-fg-muted" htmlFor={fid}>
        {t("canvas.outline.from_port")}
        <select id={fid} className={SELECT} value={port} onChange={(e) => setFromPort(e.target.value)}>
          {outputs.map((p) => (
            <option key={p} value={p}>
              {portText(t, p)}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-xs font-medium text-fg-muted" htmlFor={tid}>
        {t("canvas.outline.to_input")}
        <select id={tid} className={SELECT} value={chosen} disabled={targets.length === 0} onChange={(e) => setTarget(e.target.value)}>
          {targets.length === 0 && <option value="">{t("canvas.outline.no_targets")}</option>}
          {targets.map((x) => (
            <option key={`${x.node}:${x.port}`} value={`${x.node}\u0000${x.port}`}>
              {t("canvas.outline.port_of", { port: portText(t, x.port), name: x.node })}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" size="sm" variant="secondary" disabled={!chosen} aria-label={t("canvas.outline.connect_named", { name: node.id })}>
        {t("canvas.outline.connect")}
      </Button>
    </form>
  );
}

function AddStep({
  base,
  kinds,
  hasTrigger,
  kindRef,
  onAdd,
}: {
  base: string;
  kinds: CanvasProps["kinds"];
  /** Whether the graph has a trigger already: without one, the form starts on a trigger, as the empty text asks for. */
  hasTrigger: boolean;
  kindRef: RefObject<HTMLSelectElement | null>;
  onAdd(slug: string, version: number, name: string): boolean;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const addable = useMemo(() => addableKinds(kinds), [kinds]);
  // What the person picked; until then (or if it is gone), the default. The catalogue lists kinds by slug, which puts
  // `agent.*` before `trigger.*`, so the default follows the form's group order instead.
  const [picked, setPicked] = useState("");
  const inOrder = useMemo(() => NODE_KIND_GROUPS.flatMap((group) => addable.filter((k) => k.group === group)), [addable]);
  const first = (!hasTrigger ? inOrder.find((k) => k.group === "trigger") : undefined) ?? inOrder[0];
  const choice = inOrder.some((k) => `${k.slug}@${k.version}` === picked) ? picked : first ? `${first.slug}@${first.version}` : "";
  const [name, setName] = useState("");
  const kid = `${base}-add-kind`;
  const nid = `${base}-add-name`;
  const hint = `${base}-add-name-hint`;

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const at = choice.lastIndexOf("@");
    if (at < 0) return;
    if (onAdd(choice.slice(0, at), Number(choice.slice(at + 1)), name.trim())) setName("");
  };

  return (
    <form onSubmit={submit} className="grid gap-2 rounded-lg border border-border bg-surface p-3" aria-labelledby={`${base}-add-title`}>
      <h3 id={`${base}-add-title`} className="text-sm font-semibold text-fg">
        {t("canvas.outline.add_title")}
      </h3>
      <div className="grid gap-2 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
        <label className="grid gap-1 text-xs font-medium text-fg-muted" htmlFor={kid}>
          {t("canvas.outline.kind")}
          <select id={kid} ref={kindRef} className={SELECT} value={choice} onChange={(e) => setPicked(e.target.value)}>
            {NODE_KIND_GROUPS.map((group) => {
              const inGroup = addable.filter((k) => k.group === group);
              if (inGroup.length === 0) return null;
              return (
                <optgroup key={group} label={t(`canvas.group.${group}`)}>
                  {inGroup.map((k) => (
                    <option key={k.slug} value={`${k.slug}@${k.version}`}>
                      {i18n.exists(k.label_key) ? t(k.label_key) : k.slug}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-fg-muted" htmlFor={nid}>
          {t("canvas.outline.name")}
          <Input id={nid} value={name} aria-describedby={hint} autoComplete="off" spellCheck={false} onChange={(e) => setName(e.target.value)} className={cn("font-mono")} />
        </label>
        <Button type="submit" size="sm">
          {t("canvas.outline.add")}
        </Button>
      </div>
      <p id={hint} className="text-xs text-fg-muted">
        {t("canvas.outline.name_hint")}
      </p>
    </form>
  );
}
