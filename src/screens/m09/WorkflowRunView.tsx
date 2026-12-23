// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The live run view for a workflow** (oaf-ui#26, phase 4 Task 7), inside the run page: the run's
 * pinned graph on the canvas with each node in its state, the opened node's panel beside it, and the
 * timeline under it. A past run opens in the same view, read-only like every run; it simply stops
 * moving.
 *
 * - **The graph** is the version the run pinned (`getWorkflowVersion` with the run's `definition`), so
 *   a run drawn after the workflow changed shows what it actually ran. A test run pins a snapshot of a
 *   draft, read with `getWorkflowTestSnapshot` (OpenAgenticFramework#652), so a failed test run is
 *   drawn with its failed step marked too.
 * - **Node states** come from the events the run page already polls (`workflowRun.ts`); nothing here
 *   polls the events a second time.
 * - **Steps** (`listRunSteps`) are read with the run and again on each poll while it moves: they say
 *   when a per-item node has finished and how many items it has, and carry each step's input and
 *   output. A failed read says so, with a retry, rather than showing an empty list.
 * - **The pending action** the run waits on is read (`getPendingAction`) when the waiting event does not
 *   name its step, so only the node that owns it shows as waiting for a person.
 *
 * - **How far it has got** (feedback states, progress A): while the run moves, a bar under the title
 *   says "Step 3 of 4 · 62 %" from the steps that have settled; it is the one place the fraction is
 *   known. A run already over when the page opened shows no bar: its steps say how it ended.
 *
 * Loaded lazily: it carries the canvas, which the initial bundle does not.
 */
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import type { components } from "../../api/schema";
import type { ApiClient } from "../../api/client";
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { isRunOver, type Run, type RunEvent } from "../../api/runs";
import { indexKinds, kindOf, type WorkflowGraph } from "../../ds/canvas";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { LoadingLabel, Skeleton } from "../../ds/patterns/Loading";
import { ProgressBar } from "../../ds/patterns/ProgressBar";
import type { RunNodeState } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { listAllNodeKinds, NODE_KINDS_KEY } from "../m08/workflows";
import { Placement } from "../m15/placement";
import { NodeRunPanel } from "./NodeRunPanel";
import { RunCanvas } from "./RunCanvas";
import { useNodeTiming } from "./recentRuns";
import { RunTimeline } from "./RunTimeline";
import type { StepReveal } from "./stepReveal";
import { nodeStates, resolveNodes, stepRowOf, workflowRunModel, type StepRow } from "./workflowRun";

type FrozenWorkflow = components["schemas"]["FrozenWorkflow"];

/** `listRunSteps` pages are at most 200; fifty pages is far past any run this view draws. */
const STEPS_PAGE = 200;
const MAX_STEP_PAGES = 50;

async function listAllRunSteps(client: ApiClient, runId: string): Promise<StepRow[]> {
  const out: StepRow[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_STEP_PAGES; page++) {
    const { data, error } = await client.GET("/v1/runs/{run_id}/steps", { params: { path: { run_id: runId }, query: { limit: STEPS_PAGE, cursor } } });
    if (!data) throw error;
    out.push(...data.items.map(stepRowOf));
    if (!data.next_cursor) return out;
    cursor = data.next_cursor;
  }
  return out;
}

/** The pinned graph as the run view draws it: laid out when its saved positions overlap (`Placement`). */
export function runGraphOf(frozen: Pick<FrozenWorkflow, "nodes" | "edges">): WorkflowGraph {
  return new Placement().draw({ nodes: frozen.nodes, edges: frozen.edges } as unknown as WorkflowGraph);
}

export default function WorkflowRunView({
  run,
  events,
  pollMs,
  details,
  reveal,
}: {
  run: Run;
  events: readonly RunEvent[];
  pollMs: number;
  /** The run page's folded Details, given the timeline to hold (oaf-ui#116); the timeline on its own without it. */
  details?: (timeline: ReactNode) => ReactNode;
  /** A step to show in the timeline (a failure's "Show in timeline"): its rows are marked and the page scrolls to them. */
  reveal?: StepReveal | null;
}) {
  const t = useT();
  const client = useApi();
  const [opened, setOpened] = useState<string | null>(null);
  const over = isRunOver(run);
  const { id: workflowId, version, test_snapshot_id: snapshot } = run.definition;
  const drawable = typeof snapshot === "string" ? snapshot !== "" : typeof version === "number";

  const pinned = useQuery({
    queryKey: ["workflow-frozen", workflowId, snapshot ?? null, version ?? null],
    enabled: drawable,
    staleTime: Infinity,
    retry: false,
    queryFn: async (): Promise<FrozenWorkflow> => {
      if (snapshot) {
        const { data, error } = await client.GET("/v1/workflows/{workflow_id}/test-snapshots/{snapshot_id}", { params: { path: { workflow_id: workflowId, snapshot_id: snapshot } } });
        if (!data) throw error;
        return data;
      }
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}/versions/{version}", { params: { path: { workflow_id: workflowId, version: version! } } });
      if (!data) throw error;
      return data.frozen;
    },
  });
  const kinds = useQuery({ queryKey: NODE_KINDS_KEY, staleTime: Infinity, queryFn: () => listAllNodeKinds(client) });
  const steps = useQuery({
    queryKey: ["run-steps", run.id, over],
    retry: false,
    refetchInterval: over ? false : pollMs,
    queryFn: () => listAllRunSteps(client, run.id),
  });

  const model = useMemo(() => workflowRunModel(events), [events]);
  const wait = model.waiting;
  const action = useQuery({
    queryKey: ["pending-action", wait?.actionId ?? ""],
    enabled: wait !== null && wait.nodeId === null && wait.stepId === null,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/pending-actions/{action_id}", { params: { path: { action_id: wait!.actionId } } });
      if (!data) throw error;
      return data;
    },
  });
  // Drawn as the workflow page draws it (`Placement`): a graph whose saved positions put steps on top
  // of each other (a template's, 220 px apart for 224 px steps) is laid out, left to right, so the run
  // does not squeeze its steps into one unreadable row (oaf-ui#142, A10). Nothing here is saved.
  const graph = useMemo<WorkflowGraph | null>(() => {
    const frozen = pinned.data;
    return frozen ? runGraphOf(frozen) : null;
  }, [pinned.data]);
  const nodeIds = useMemo(() => graph?.nodes.map((n) => n.id) ?? [...model.nodes.keys()], [graph, model]);
  const actionStepId = action.data && action.data.id === wait?.actionId ? (action.data.step_id ?? null) : null;
  const views = useMemo(
    () => resolveNodes(model, { nodeIds, edges: graph?.edges ?? [], steps: steps.data, runSucceeded: run.status === "succeeded", actionStepId }),
    [model, nodeIds, graph, steps.data, run.status, actionStepId],
  );
  // A new object per poll, but each node's value only changes when its state does: the canvas redraws
  // only those nodes.
  const states = useMemo(() => nodeStates(views), [views]);
  // Each step's time, ticking while the run goes on: the canvas says it on the step ("Done · 1.4 s").
  const timing = useNodeTiming(views, model, !over);
  const stepWords = useMemo(() => ({ views, timing, over }), [views, timing, over]);
  const index = useMemo(() => indexKinds(kinds.data ?? []), [kinds.data]);

  const openedNode = opened === null ? undefined : graph?.nodes.find((n) => n.id === opened);
  const openedKind = openedNode ? kindOf(index, openedNode) : undefined;
  const dataKept = run.data_kept && !run.summary_only;
  const nodeSteps = opened === null ? [] : (steps.data ?? []).filter((s) => s.nodeId === opened);

  return (
    <div className="grid gap-4" data-testid="workflow-run" data-run-over={over || undefined}>
      {/* No card around it: the drawing is as wide as the page's column (runs step 1). */}
      <section aria-labelledby="workflow-run-steps" className="grid gap-3">
        <h2 id="workflow-run-steps" className="text-lg font-semibold text-fg">
          {t("runs.workflow.title")}
        </h2>
        {!drawable && <p className="text-sm text-fg-muted">{t("runs.workflow.no_drawing")}</p>}
        {(pinned.isError || kinds.isError) && <ApiErrorMessage error={asErrorBody(pinned.error ?? kinds.error)} />}
        {graph && <RunProgress states={states} over={over} />}
        {drawable && !pinned.isError && !kinds.isError && (!graph || !kinds.data) && (
          <div className="grid gap-stack-sm" data-testid="workflow-run-loading">
            {/* The status outside the busy part: some screen readers hold back what changes inside one. */}
            <LoadingLabel thing={t("run_page.feedback.steps")} />
            <div aria-busy="true" className="contents">
              <Skeleton className="h-48 w-full" />
            </div>
          </div>
        )}
        {/* The step's panel takes a column beside the drawing only while a step is open: until then the
            drawing has the page's whole width, and the hint is a line above it. */}
        {graph && opened === null && <p className="text-sm text-fg-muted">{t("runs.workflow.open_hint")}</p>}
        <div className={opened !== null ? "grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]" : "grid gap-4"}>
          {graph && kinds.data && (
            <div className="min-w-0">
              <RunCanvas graph={graph} kinds={kinds.data} states={states} steps={stepWords} label={t("runs.workflow.canvas_label", { name: pinned.data?.name ?? workflowId })} onOpenNode={setOpened} />
            </div>
          )}
          {opened !== null && (
            <NodeRunPanel
              key={opened}
              nodeId={opened}
              kindLabel={openedKind ? t(openedKind.label_key) : null}
              run={model.nodes.get(opened)}
              view={views[opened]}
              steps={nodeSteps}
              stepsError={steps.isError ? asErrorBody(steps.error) : null}
              onRetrySteps={() => void steps.refetch()}
              dataKept={dataKept}
              over={over}
              onClose={() => setOpened(null)}
            />
          )}
        </div>
      </section>
      {details ? details(<RunTimeline events={events} model={model} onOpenNode={setOpened} reveal={reveal} />) : <RunTimeline events={events} model={model} onOpenNode={setOpened} reveal={reveal} />}
    </div>
  );
}

/** The steps that have settled: what "Step n of m" counts as done. */
const SETTLED: ReadonlySet<RunNodeState> = new Set(["done", "failed", "skipped"]);

/**
 * "Step n of m" for a workflow run that moves while the page is open: n is the step being worked on
 * (settled + 1), the fill is the share settled. Shown from the moment the run is seen moving, and kept
 * to its end so the finish is said once; never for a run that was already over.
 */
export function RunProgress({ states, over }: { states: Readonly<Record<string, RunNodeState>>; over: boolean }) {
  const t = useT();
  const [live, setLive] = useState(!over);
  if (!over && !live) setLive(true);
  const all = Object.values(states);
  const total = all.length;
  if (!live || total === 0) return null;
  const settled = all.filter((s) => SETTLED.has(s)).length;
  const value = over ? 1 : settled / total;
  return <ProgressBar value={value} step={Math.min(settled + 1, total)} total={total} label={t("run_page.feedback.progress")} doneLabel={t("run_page.feedback.progress_done")} className="max-w-md" />;
}
