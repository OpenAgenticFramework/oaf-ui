// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Add step** (oaf-ui#114; proposal v1 section 4.8 "Edit", decision 22): the toolbar's menu that replaces the
 * palette column. A search box and the kinds that can be added (the newest version of each, never a deprecated
 * one) by group in the contract's order; a group with nothing that matches is left out. Choosing one calls
 * `onAdd`: the page adds it after the selected step, or at the end, and opens it in Edit.
 *
 * The same list opens from the "+" on a step's open output (`afterOutput`): there the triggers are left out,
 * since a trigger starts a workflow and never follows a step.
 */
import { Pause, Plus, Search, Square, TriangleAlert } from "lucide-react";
import { createContext, useContext, useId, useRef, useState, type ReactNode } from "react";
import { DefaultNodeContent, portText, type CanvasNodeContentProps } from "../../ds/canvas";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { NodeKindIcon } from "../../ds/canvas/nodeIcon";
import { addableKinds, NODE_KIND_GROUPS, portsOf, type NodeKind } from "../../ds/canvas/nodeKinds";
import { Button } from "../../ds/components/button";
import { Input } from "../../ds/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "../../ds/components/popover";
import { Badge } from "../../ds/patterns/Badge";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import canvasScreenWords from "../../i18n/lazy/canvasScreen.json";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { useReadable } from "../m09/readable";

addCatalogue(canvasScreenWords);
addCatalogue(runsScreenWords);
addCatalogue(workflowsScreenWords);

export interface AddStepListProps {
  kinds: readonly NodeKind[];
  onAdd(kind: NodeKind): void;
  /** Leave the triggers out (the "+" on an output). */
  noTriggers?: boolean;
}

/** The search and the grouped kinds: the inside of the menu. */
export function AddStepList({ kinds, onAdd, noTriggers }: AddStepListProps) {
  const t = useT();
  const id = useId();
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const q = query.trim().toLocaleLowerCase();
  const addable = addableKinds(kinds).filter((k) => !(noTriggers && k.group === "trigger"));
  const matches = (k: NodeKind) => q === "" || t(k.label_key).toLocaleLowerCase().includes(q) || k.slug.toLocaleLowerCase().includes(q);
  const groups = NODE_KIND_GROUPS.map((group) => ({
    group,
    items: addable.filter((k) => k.group === group && matches(k)),
  })).filter((g) => g.items.length > 0);
  return (
    <div className="grid gap-2" data-testid="add-step-list">
      <label className="relative block">
        <span className="sr-only">{t("workflowCanvas.add.search")}</span>
        <Search aria-hidden className="pointer-events-none absolute start-2 top-1/2 size-4 -translate-y-1/2 text-fg-muted" />
        <Input ref={search} type="search" className="ps-8" placeholder={t("workflowCanvas.add.search")} value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
      </label>
      <div className="grid max-h-80 gap-3 overflow-auto" role="group" aria-label={t("workflowCanvas.add.kinds")}>
        {groups.length === 0 && (
          <div className="grid justify-items-start gap-1">
            <p role="status" className="text-sm text-fg-muted">
              {t("workflowCanvas.add.none", { query: query.trim() })}
            </p>
            <Button
              size="sm"
              variant="link"
              className="h-auto p-0"
              onClick={() => {
                setQuery("");
                search.current?.focus();
              }}
              data-testid="add-step-clear"
            >
              {t("ds.no_match.clear_search")}
            </Button>
          </div>
        )}
        {groups.map(({ group, items }) => (
          <section key={group} aria-labelledby={`${id}-${group}`} className="grid gap-1">
            <h3 id={`${id}-${group}`} className="text-xs font-semibold tracking-wide text-fg-muted uppercase">
              {t(`canvas.group.${group}`)}
            </h3>
            <ul className="grid gap-stack-xs">
              {items.map((kind) => (
                <li key={kind.slug}>
                  <button
                    type="button"
                    onClick={() => onAdd(kind)}
                    aria-label={t("workflows.palette.add", {
                      kind: t(kind.label_key),
                    })}
                    className="flex min-h-target w-full items-center gap-2 rounded-md px-2 text-start text-sm text-fg hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                  >
                    <NodeKindIcon kind={kind} className="size-4 text-fg-muted" />
                    <span className="me-auto">{t(kind.label_key)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** The toolbar's "Add step": a popover (no dialog: the canvas stays in sight, decision 20). */
export function AddStepMenu({ kinds, onAdd, disabled, trigger }: { kinds: readonly NodeKind[]; onAdd(kind: NodeKind): void; disabled?: boolean; trigger?: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? (
          <Button size="sm" disabled={disabled} data-testid="add-step">
            <Plus aria-hidden />
            {t("workflowCanvas.add.button")}
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-80 p-3" aria-label={t("workflowCanvas.add.title")}>
        <AddStepList
          kinds={kinds}
          onAdd={(kind) => {
            setOpen(false);
            onAdd(kind);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** What the "+" on a step's open outputs needs from the page (a context: the canvas's node component is fixed). */
export interface AddAfterApi {
  /** The steps can be changed (this person holds the lock). */
  editable: boolean;
  graph: WorkflowGraph;
  kinds: readonly NodeKind[];
  onAddAfter(kind: NodeKind, from: { node: string; port: string }): void;
  /** Whether each trigger step of the live version is running (oaf-ui#125), by step; none while unpublished. */
  triggers?: ReadonlyMap<string, boolean>;
  /** Every live trigger is off: the workflow is Paused, as its head and ribbon say. */
  paused?: boolean;
  /** The steps the run on the canvas never reached, once it is over (oaf-ui#175): they read "Not reached". */
  notReached?: ReadonlySet<string>;
}
export const AddAfterContext = createContext<AddAfterApi | null>(null);

/**
 * A trigger step's state on the canvas (oaf-ui#125; mockup `workflow.html?state=paused`): nothing while it
 * runs; "Paused" when every trigger is off (the head's badge and the ribbon's flag say the same), "Stopped"
 * when only this one is, each with what that means. Switching is in Edit › Triggers.
 */
function TriggerFlag({ running, paused }: { running: boolean | undefined; paused: boolean }) {
  const t = useT();
  if (running !== false) return null;
  return (
    <div className="grid max-w-56 justify-items-start gap-1" data-testid="trigger-flag" data-state={paused ? "paused" : "stopped"}>
      <Badge tone="warning" icon={paused ? Pause : Square}>
        {t(paused ? "workflowCanvas.node.paused" : "workflowCanvas.node.stopped")}
      </Badge>
      <span className="text-xs text-fg-muted">{t(paused ? "workflowCanvas.node.paused_note" : "workflowCanvas.node.stopped_note")}</span>
    </div>
  );
}

/**
 * A step whose agent is not published yet (oaf-ui#173; mockup w3-b): one warning badge, "Agent not published".
 * Publishing the workflow is refused until the agent is published (`workflow.reference_not_published`); the
 * step's panel and the publish step say what to do. Read from the agents the person may read (`readable.ts`, the
 * same cached list the publish step uses): an agent they may not read is not claimed either way.
 */
function AgentFlag({ agentId }: { agentId: string }) {
  const t = useT();
  const readable = useReadable();
  if (!readable?.unpublishedAgents.has(agentId)) return null;
  return (
    <Badge tone="warning" icon={TriangleAlert} data-testid="agent-unpublished-flag">
      {t("workflowCanvas.node.agent_unpublished")}
    </Badge>
  );
}

/** The agent a step calls (`settings.agent_id`), else `null`. */
function agentOf(node: CanvasNodeContentProps["node"]): string | null {
  const id = (node.settings as { agent_id?: unknown } | undefined)?.agent_id;
  return typeof id === "string" && id !== "" ? id : null;
}

/**
 * The trigger steps that start nothing as things stand (`CanvasProps.unused`): each one that is off, Paused
 * or Stopped (mockup `paused:unused`). None while unpublished.
 */
export function offTriggers(triggers: ReadonlyMap<string, boolean> | undefined): ReadonlySet<string> | undefined {
  if (!triggers) return undefined;
  return new Set([...triggers].filter(([, running]) => !running).map(([id]) => id));
}

/**
 * A step's meta on the workflow page (`CanvasProps.nodeMeta`, oaf-ui#134): a trigger's state when it is off,
 * "Not reached" for a step the run on the canvas never reached once it is over (oaf-ui#175), and "Agent not
 * published" for a step whose agent is not published yet (oaf-ui#173).
 * The canvas draws it in the node and the outline on the side of the step's row, so both say the same.
 */
export function StepMeta({ node }: CanvasNodeContentProps) {
  const t = useT();
  const api = useContext(AddAfterContext);
  // A run that is over and never reached this step says so in the run page's words, not "Waiting".
  const unreached = api?.notReached?.has(node.id) === true;
  const trigger = api?.triggers && node.kind.slug.startsWith("trigger.") ? <TriggerFlag running={api.triggers.get(node.id)} paused={api.paused === true} /> : null;
  // Only a step that calls an agent reads the agents list.
  const agentId = agentOf(node);
  const agent = agentId !== null && <AgentFlag agentId={agentId} />;
  return (
    <>
      {unreached && <StatusBadge state="waiting" label={t("runs.workflow.not_reached")} />}
      {trigger}
      {agent}
    </>
  );
}

/**
 * The inside of a step on the workflow page: the canvas's own, then a "+" for each output nothing leaves from
 * yet, while editing. It opens the kinds (no triggers) and the new step is joined to that output. A trigger's
 * state is the step's meta (`StepMeta`), drawn under it by the canvas.
 */
export function StepWithAdd(props: CanvasNodeContentProps) {
  const t = useT();
  const api = useContext(AddAfterContext);
  const [openPort, setOpenPort] = useState<string | null>(null);
  const { node, kind } = props;
  const open = api && api.editable && kind && props.mode === "edit" ? portsOf(kind, node).outputs.filter((port) => !api.graph.edges.some((e) => e.from_node === node.id && e.from_port === port)) : [];
  // Not reached: the state's own badge ("Waiting") gives way to the meta's "Not reached" (`StepMeta`).
  const unreached = api?.notReached?.has(node.id) === true;
  return (
    <>
      <DefaultNodeContent {...props} state={unreached ? undefined : props.state} />
      {open.length > 0 && (
        <div className="nodrag nopan mt-2 flex flex-wrap gap-1">
          {open.map((port) => (
            <Popover key={port} open={openPort === port} onOpenChange={(next) => setOpenPort(next ? port : null)}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="inline-flex min-h-6 min-w-6 items-center justify-center gap-1 rounded-full border border-dashed border-border-strong px-inline-xs text-xs text-fg-muted hover:border-border-strong hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  aria-label={t("workflowCanvas.add.after", {
                    step: node.id,
                    port: portText(t, port),
                  })}
                  data-testid="add-after"
                >
                  <Plus aria-hidden className="size-3.5" />
                  {port !== "main" && portText(t, port)}
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" side="bottom" className="w-80 p-3" aria-label={t("workflowCanvas.add.title")}>
                <AddStepList
                  kinds={api!.kinds}
                  noTriggers
                  onAdd={(k) => {
                    setOpenPort(null);
                    api!.onAddAfter(k, { node: node.id, port });
                  }}
                />
              </PopoverContent>
            </Popover>
          ))}
        </div>
      )}
    </>
  );
}
