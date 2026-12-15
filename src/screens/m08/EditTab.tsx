// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow page's Edit tab** (oaf-ui#114; proposal v1 section 4.8 "Edit", decisions 3, 20 and 23).
 *
 * - **The root lists the workflow's parts**: Tests (how many, and whether one failed the last time), Triggers
 *   (a published workflow's), Settings, and Memory (only when a run kept something). Each opens as a view of
 *   this tab, with a way back. Steps are not listed here: they are on the canvas (or its list).
 * - **A step opens its settings** as a view of Edit (`NodePanel`, its pinned samples, a webhook's address);
 *   **a connection opens its mapping** (`EdgeMappingPanel`), always beside the canvas, never in a modal.
 * - Read-only while this person does not hold the lock (somebody else's, or no right to edit), with the
 *   reason at the top; the head's second row says who holds it and offers Take over.
 */
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, CircleAlert, Lock } from "lucide-react";
import { useId, type ReactNode } from "react";
import { walkPages } from "../../api/paging";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { kindOf, indexKinds, problemsFor } from "../../ds/canvas";
import type { GraphProblem, WorkflowGraph, WorkflowNode } from "../../ds/canvas/graph";
import type { NodeKind } from "../../ds/canvas/nodeKinds";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import { TargetConnections } from "../m05/TargetConnections";
import { EdgeMappingPanel } from "./EdgeMappingPanel";
import { NodePanel } from "./NodePanel";
import { SamplesPanel } from "./SamplesPanel";
import { workflowResultsKey, workflowTestsKey, type DraftSync } from "./samples";
import { TestsPanel } from "./TestsPanel";
import { WorkflowMemory } from "./WorkflowMemory";
import { WorkflowSettingsPanel } from "./WorkflowSettingsPanel";
import { WorkflowTriggers } from "./WorkflowTriggers";
import { WorkflowWebhook } from "./WorkflowWebhook";
import type { Workflow } from "./workflows";

export type EditSection = "tests" | "triggers" | "settings" | "memory";
export type EditView = { kind: "root" } | { kind: "node"; id: string } | { kind: "edge"; index: number } | { kind: "section"; section: EditSection };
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

const TRIGGER_ROWS = new Set(["trigger.webhook", "trigger.schedule", "trigger.watcher", "trigger.email"]);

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
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{t("workflowCanvas.edit.locked_by", { name: props.heldBy })}</span>
        </p>
      )}
      {!canEdit && <p className="text-sm text-fg-muted">{t("workflowCanvas.edit.view_only")}</p>}
      {props.opening && (
        <p role="status" className="text-sm text-fg-muted">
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
          <NodePanel key={node.id} node={node} kind={kindOf(index, node)} problems={problemsFor(props.problems, node.id)} editable={editable} onChange={change} onClose={toRoot} back={back} />
          {published && node.kind.slug === "trigger.webhook" && <WorkflowWebhook key={`hook-${node.id}`} workflowId={workflow.id} nodeId={node.id} />}
          <SamplesPanel workflowId={workflow.id} nodeId={node.id} canPin={canEdit} canMakeTest={editable && canEdit} sync={sync} />
        </div>
      );
    }
  }
  if (view.kind === "edge" && view.index < graph.edges.length) {
    return (
      <div className="grid content-start gap-4" data-testid="edit-connection">
        {top}
        <EdgeMappingPanel key={`${view.index}:${editable}`} workflowId={workflow.id} graph={graph} index={view.index} editable={editable} onChange={props.onChange} onClose={toRoot} back={back} />
      </div>
    );
  }
  if (view.kind === "section") {
    let body: ReactNode = null;
    if (view.section === "tests")
      body = <TestsPanel workflow={workflow} graph={graph} sync={sync} canRun={canEdit} canWrite={editable && canEdit} canPublish={false} actionsAbove problems={props.problems} addFrom={props.addTestFrom} />;
    if (view.section === "triggers") body = <WorkflowTriggers workflow={workflow} graph={workflow.unpublished_changes === true ? null : (workflow.graph as unknown as WorkflowGraph)} />;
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

function EditRoot(props: EditTabProps & { top: ReactNode }) {
  const { workflow, graph, onView } = props;
  const t = useT();
  const id = useId();
  const tests = useTestsSummary(workflow.id);
  const memory = useMemoryCount(workflow.id);
  const published = workflow.state === "published";
  const triggerCount = graph.nodes.filter((n) => n.kind.slug.startsWith("trigger.")).length;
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
  if (published && graph.nodes.some((n) => TRIGGER_ROWS.has(n.kind.slug)))
    rows.push({ section: "triggers", title: t("workflowCanvas.edit.triggers"), summary: t("workflowCanvas.edit.triggers_summary", { count: triggerCount }) });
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
                <span className="grid min-w-0 flex-1 gap-0.5">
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
