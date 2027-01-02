// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow page's Edit tab** (oaf-ui#114; proposal v1 section 4.8 "Edit", decisions 3, 20 and 23).
 *
 * - **The root lists the workflow's parts**: Tests (how many, and whether one failed the last time), Triggers
 *   (how many are on, or Paused; a draft's turn on when it is published: oaf-ui#125), Settings, and Memory
 *   (only when a run kept something). Each opens as a view of
 *   this tab, with a way back. Steps are not listed here: they are on the canvas (or its list).
 * - **A step opens its settings** as a view of Edit (`NodePanel`, its pinned samples, a webhook's address);
 *   **a connection opens its mapping** (`EdgeMappingPanel`), always beside the canvas, never in a modal.
 * - Read-only while this person does not hold the lock (somebody else's, or no right to edit), with the
 *   reason at the top; the head's second row says who holds it and offers Take over.
 */
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, CircleAlert, LoaderCircle, Lock, Pause } from "lucide-react";
import { useId, type ReactNode } from "react";
import { walkPages } from "../../api/paging";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { connectionProblems, kindOf, indexKinds, problemsFor } from "../../ds/canvas";
import type { GraphProblem, WorkflowGraph, WorkflowNode } from "../../ds/canvas/graph";
import type { NodeKind } from "../../ds/canvas/nodeKinds";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { TargetConnections } from "../m05/TargetConnections";
import { EdgeMappingPanel } from "./EdgeMappingPanel";
import { NodePanel } from "./NodePanel";
import { SamplesPanel } from "./SamplesPanel";
import { workflowResultsKey, workflowTestsKey, type DraftSync } from "./samples";
import { TestsPanel } from "./TestsPanel";
import { WorkflowMemory } from "./WorkflowMemory";
import { WorkflowSettingsPanel } from "./WorkflowSettingsPanel";
import { liveTriggerRows, ROW_KINDS, triggerNodeId, WorkflowTriggers } from "./WorkflowTriggers";
import { WorkflowWebhook, workflowTriggersQuery } from "./WorkflowWebhook";
import type { Workflow } from "./workflows";

addCatalogue(workflowsScreenWords);

export type EditSection = "tests" | "triggers" | "settings" | "memory";
/**
 * What Edit shows. A connection opened from a step's panel (oaf-ui#380) remembers that step (`from`): its back
 * arrow returns there, and the step's title takes the focus (`focus`), as the connection's did on the way in.
 */
export type EditView =
  | { kind: "root" }
  | { kind: "node"; id: string; part?: "webhook"; focus?: boolean }
  | { kind: "edge"; index: number; from?: string }
  | { kind: "section"; section: EditSection };
export const EDIT_ROOT: EditView = { kind: "root" };

const PAGE = 200;

/** The tests and their newest results, read under the tests panel's own keys (one cache for both). */
function useTestsSummary(workflowId: string) {
  const client = useApi();
  const tests = useQuery({
    queryKey: workflowTestsKey(workflowId),
    retry: false,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/workflows/{workflow_id}/tests", { params: { path: { workflow_id: workflowId }, query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
  const results = useQuery({
    queryKey: workflowResultsKey(workflowId),
    retry: false,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/workflows/{workflow_id}/tests/results", { params: { path: { workflow_id: workflowId }, query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
  const latest = new Map<string, boolean>();
  for (const r of results.data ?? []) if (!latest.has(r.test_id)) latest.set(r.test_id, r.passed);
  const failed = (tests.data ?? []).filter((x) => latest.get(x.id) === false).length;
  return { count: tests.data?.length ?? null, failed, ready: tests.isSuccess && results.isSuccess };
}

/** How many values the workflow's runs keep, under the memory panel's own key. */
function useMemoryCount(workflowId: string) {
  const client = useApi();
  const memory = useQuery({
    queryKey: ["workflow-memory", workflowId],
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}/memory", { params: { path: { workflow_id: workflowId } } });
      if (!data) throw error;
      return data.items;
    },
  });
  return memory.data?.length ?? 0;
}

/** The connections a saved graph's steps name, so the workflow's secrets list follows its saves. */
function stepConnections(graph: { nodes?: { settings?: unknown }[] } | null | undefined): string[] {
  return (graph?.nodes ?? []).flatMap((n) => {
    const id = (n.settings as Record<string, unknown> | undefined)?.connection_id;
    return typeof id === "string" && id !== "" ? [id] : [];
  });
}

export interface EditTabProps {
  workflow: Workflow;
  /** The graph on screen (the draft while editing). */
  graph: WorkflowGraph;
  problems: readonly GraphProblem[];
  kinds: readonly NodeKind[];
  /** This person holds the lock and may change the draft. */
  editable: boolean;
  /** `workflow.edit` from `listRoles`. */
  canEdit: boolean;
  sync: DraftSync;
  view: EditView;
  onView(view: EditView): void;
  onChange?(graph: WorkflowGraph): void;
  /** What sits at the top: why it is read-only, a lock error, discarded changes. */
  notices?: ReactNode;
  /** Somebody else holds the lock: their name. */
  heldBy?: string | null;
  /** Opening the draft (the lock is being taken). */
  opening?: boolean;
  /** A run card's "Save as test": Tests opens Add a test started from that run. */
  addTestFrom?: { runId: string; at: number };
}

export function EditTab(props: EditTabProps) {
  const { workflow, graph, view, onView, editable, canEdit, sync } = props;
  const t = useT();
  const index = indexKinds(props.kinds);
  const back = t("workflowCanvas.edit.back");
  const toRoot = () => onView(EDIT_ROOT);
  const published = workflow.state === "published";

  const top = (
    <>
      {props.notices}
      {props.heldBy && (
        <p role="status" className="flex items-start gap-2 text-sm text-fg-muted" data-testid="edit-locked">
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-blocked" />
          <span>{t("workflowCanvas.edit.locked_by", { name: props.heldBy })}</span>
        </p>
      )}
      {!canEdit && <p className="text-sm text-fg-muted">{t("workflowCanvas.edit.view_only")}</p>}
      {props.opening && (
        <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-fg" data-testid="edit-opening">
          <LoaderCircle aria-hidden className="fb-spin size-4 shrink-0 text-activity" />
          {t("workflowCanvas.edit.opening")}
        </p>
      )}
    </>
  );

  if (view.kind === "node") {
    const node = graph.nodes.find((n) => n.id === view.id);
    if (node) {
      const change = (next: WorkflowNode) => props.onChange?.({ ...graph, nodes: graph.nodes.map((n) => (n.id === next.id ? next : n)) });
      return (
        <div className="grid content-start gap-4" data-testid="edit-step">
          {top}
          <NodePanel
            key={node.id}
            node={node}
            kind={kindOf(index, node)}
            problems={problemsFor(props.problems, node.id)}
            editable={editable}
            onChange={change}
            onClose={toRoot}
            back={back}
            graph={graph}
            onOpenConnection={(at) => onView({ kind: "edge", index: at, from: node.id })}
            focusTitle={view.focus}
          />
          {published && ROW_KINDS.has(node.kind.slug) && (
            // Starting and stopping a trigger is in one place, Triggers (oaf-ui#125): the step only points there.
            <p className="text-sm text-fg-muted" data-testid="step-trigger-link">
              <button type="button" className="text-accent underline-offset-4 hover:underline" onClick={() => onView({ kind: "section", section: "triggers" })}>
                {t("workflowCanvas.edit.trigger_switch")}
              </button>
            </p>
          )}
          {published && node.kind.slug === "trigger.webhook" && <WorkflowWebhook key={`hook-${node.id}`} workflowId={workflow.id} nodeId={node.id} focusOnMount={view.part === "webhook"} />}
          <SamplesPanel workflowId={workflow.id} nodeId={node.id} canPin={canEdit} canMakeTest={editable && canEdit} sync={sync} />
        </div>
      );
    }
  }
  if (view.kind === "edge" && view.index < graph.edges.length) {
    // Opened from a step's panel: back returns to that step, if it is still in the graph.
    const from = view.from !== undefined && graph.nodes.some((n) => n.id === view.from) ? view.from : undefined;
    return (
      <div className="grid content-start gap-4" data-testid="edit-connection">
        {top}
        <EdgeMappingPanel
          key={`${view.index}:${editable}`}
          workflowId={workflow.id}
          graph={graph}
          index={view.index}
          editable={editable}
          onChange={props.onChange}
          onClose={from !== undefined ? () => onView({ kind: "node", id: from, focus: true }) : toRoot}
          back={from !== undefined ? t("workflowCanvas.edit.back_to_step", { name: from }) : back}
          problems={connectionProblems(props.problems, graph, view.index)}
          focusTitle={from !== undefined}
        />
      </div>
    );
  }
  if (view.kind === "section") {
    let body: ReactNode = null;
    if (view.section === "tests")
      body = <TestsPanel workflow={workflow} graph={graph} sync={sync} canRun={canEdit} canWrite={editable && canEdit} canPublish={false} actionsAbove problems={props.problems} addFrom={props.addTestFrom} />;
    if (view.section === "triggers")
      body = (
        <WorkflowTriggers
          workflow={workflow}
          // A published workflow's live graph (with unpublished changes the saved graph is the next version's,
          // so only the live rows are listed); a draft's own steps, which turn on when it is published.
          graph={!published ? graph : workflow.unpublished_changes === true ? null : (workflow.graph as unknown as WorkflowGraph)}
          kinds={index}
          onOpenStep={(id, part) => onView({ kind: "node", id, part })}
        />
      );
    if (view.section === "settings")
      body = (
        <>
          <WorkflowSettingsPanel workflow={workflow} editable={editable && canEdit} sync={sync} autosave />
          {/* The service reads the SAVED draft, so the list is keyed on the saved graph. */}
          <TargetConnections kind="workflow" id={workflow.id} named={stepConnections(workflow.graph as unknown as WorkflowGraph)} />
        </>
      );
    if (view.section === "memory") body = <WorkflowMemory workflowId={workflow.id} />;
    return (
      <div className="grid content-start gap-3" data-testid={`edit-${view.section}`}>
        {top}
        <Button size="sm" variant="ghost" className="w-fit" onClick={toRoot}>
          <ArrowLeft aria-hidden />
          {back}
        </Button>
        <div className="oaf-wf-bare grid gap-4">{body}</div>
      </div>
    );
  }
  return <EditRoot {...props} top={top} />;
}

/**
 * Edit root's Triggers row (oaf-ui#125): how many trigger steps there are and, on a published workflow, how
 * many are on (all off reads Paused, as the head and the ribbon say). None when there is no trigger to switch.
 */
function useTriggersSummary(workflow: Workflow, graph: WorkflowGraph): { summary: string; badge?: ReactNode } | null {
  const t = useT();
  const client = useApi();
  const actions = useMyActions();
  const published = workflow.state === "published";
  const triggers = useQuery({ ...workflowTriggersQuery(client, workflow.id), enabled: published && actions.has("trigger.read") });
  const steps = graph.nodes.filter((n) => ROW_KINDS.has(n.kind.slug));
  const rows = liveTriggerRows(triggers.data, workflow);
  if (!published) return steps.length ? { summary: t("workflowCanvas.edit.triggers_summary_draft", { count: steps.length }) } : null;
  const count = new Set([...steps.map((n) => n.id), ...rows.map(triggerNodeId)]).size;
  if (count === 0) return null;
  const on = rows.filter((tr) => tr.enabled).length;
  const total = t("workflowCanvas.edit.triggers_summary", { count });
  if (!triggers.isSuccess || rows.length === 0) return { summary: total };
  if (on === 0)
    return {
      summary: total,
      badge: (
        <Badge tone="warning" icon={Pause}>
          {t("workflowCanvas.badge_paused")}
        </Badge>
      ),
    };
  return { summary: `${total} · ${on === rows.length ? t("workflowCanvas.edit.triggers_all_on") : t("workflowCanvas.edit.triggers_some_on", { on, count: rows.length })}` };
}

function EditRoot(props: EditTabProps & { top: ReactNode }) {
  const { workflow, graph, onView } = props;
  const t = useT();
  const id = useId();
  const tests = useTestsSummary(workflow.id);
  const memory = useMemoryCount(workflow.id);
  const triggerSummary = useTriggersSummary(workflow, graph);
  const rows: { section: EditSection; title: string; summary: string; badge?: ReactNode }[] = [
    {
      section: "tests",
      title: t("workflowCanvas.edit.tests"),
      summary: tests.count ? t("workflowCanvas.edit.tests_count", { count: tests.count }) : t("workflowCanvas.edit.tests_none"),
      badge:
        tests.failed > 0 ? (
          <Badge tone="danger" icon={CircleAlert}>
            {t("workflows.tests.result_failed")}
          </Badge>
        ) : undefined,
    },
  ];
  if (triggerSummary) rows.push({ section: "triggers", title: t("workflowCanvas.edit.triggers"), ...triggerSummary });
  rows.push({ section: "settings", title: t("workflowCanvas.edit.settings"), summary: t("workflowCanvas.edit.settings_summary") });
  if (memory > 0) rows.push({ section: "memory", title: t("workflowCanvas.edit.memory"), summary: t("workflowCanvas.edit.memory_summary") });

  return (
    <div className="grid content-start gap-4" data-testid="edit-root">
      <p className="text-sm text-fg-muted">{t("workflowCanvas.edit.intro")}</p>
      {props.top}
      <nav aria-labelledby={`${id}-parts`}>
        <h2 id={`${id}-parts`} className="sr-only">
          {t("workflowCanvas.edit.parts")}
        </h2>
        <ul className="grid divide-y divide-border border-y border-border">
          {rows.map((row) => (
            <li key={row.section}>
              <button
                type="button"
                className="flex w-full items-center gap-3 py-3 text-left hover:bg-surface-hover focus-visible:bg-surface-hover"
                onClick={() => onView({ kind: "section", section: row.section })}
              >
                <span className="grid min-w-0 flex-1 gap-stack-xs">
                  <span className="text-sm font-medium text-fg">{row.title}</span>
                  <span className="text-sm text-fg-muted">{row.summary}</span>
                </span>
                {row.badge}
                <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <p className="text-sm text-fg-muted">{t("workflowCanvas.edit.steps_hint")}</p>
    </div>
  );
}
