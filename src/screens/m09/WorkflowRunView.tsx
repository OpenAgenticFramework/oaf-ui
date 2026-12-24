// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow run on its workbench** (oaf-ui#26, phase 4 Task 7; runs step 2, mockup ph3), inside the run page:
 *
 * - **Main pane**: the run's pinned graph on the canvas with each step in its state and time (`RunCanvas`), or the
 *   same as a list.
 * - **Right panel**: the run summary while nothing is chosen (`summary`, what is shown nowhere else), or the chosen
 *   step (`WorkflowStepPanel`): its head, facts, and its one Input | Output box.
 * - **Bottom panel**: "Timeline and logs" (`RunDock`): the timeline (`StepTimeline`) and the log (`RunTimeline`).
 *
 * One selection for the page (`useRunSelection`, `?step=`): a node on the drawing or in the list, a timeline row
 * and a step name in the log choose the same step, and each place marks it (`aria-current`). An older link's
 * `?step=<step id>` (a failure's "Show in timeline") chooses the node that step belongs to.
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
 * - **The clock** (each working step's time, every second) lives in the steps' provider (`RunStepsProvider`), not
 *   here: a tick redraws the working steps, their head's badge and the timeline, never the panels.
 *
 * Loaded lazily: it carries the canvas, which the initial bundle does not.
 */
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { components } from "../../api/schema";
import type { ApiClient } from "../../api/client";
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { isRunOver, type Run, type RunEvent } from "../../api/runs";
import { indexKinds, kindOf, readingOrder, type WorkflowGraph } from "../../ds/canvas";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { LoadingLabel, Skeleton } from "../../ds/patterns/Loading";
import { ProgressBar } from "../../ds/patterns/ProgressBar";
import type { RunNodeState } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { listAllNodeKinds, NODE_KINDS_KEY } from "../m08/workflows";
import { Placement } from "../m15/placement";
import { RunCanvas } from "./RunCanvas";
import { downloadText, RunDock } from "./RunDock";
import { useRunSelection } from "./runSelection";
import { RunStepsProvider } from "./runStepWords";
import { nodeOf, RunTimeline } from "./RunTimeline";
import { RunWorkbench } from "./RunWorkbench";
import { StepTimeline } from "./StepTimeline";
import type { StepReveal } from "./stepReveal";
import { WorkflowStepPanel } from "./WorkflowStepPanel";
import { RunSummaryPanel } from "./RunSummaryPanel";
import { Fact, FACTS_CLASS } from "./StepPanelHead";
import { nodeStates, nodeTotals, resolveNodes, stepRowOf, workflowRunModel, type StepRow } from "./workflowRun";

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
  summary,
  reveal,
}: {
  run: Run;
  events: readonly RunEvent[];
  pollMs: number;
  /** The run summary's own parts (its files, the run's id), shown while no step is chosen. */
  summary?: ReactNode;
  /** A step to show in the log (a failure's "Show in timeline"): it is chosen, and its rows are marked. */
  reveal?: StepReveal | null;
}) {
  const t = useT();
  const client = useApi();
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
  // The steps in the order the workflow runs (triggers first): the timeline's rows, Previous and Next.
  const nodeIds = useMemo(() => (graph ? readingOrder(graph).map((n) => n.id) : [...model.nodes.keys()]), [graph, model]);
  const actionStepId = action.data && action.data.id === wait?.actionId ? (action.data.step_id ?? null) : null;
  const views = useMemo(
    () => resolveNodes(model, { nodeIds, edges: graph?.edges ?? [], steps: steps.data, runSucceeded: run.status === "succeeded", actionStepId }),
    [model, nodeIds, graph, steps.data, run.status, actionStepId],
  );
  // A new object per poll, but each node's value only changes when its state does: the canvas redraws
  // only those nodes.
  const states = useMemo(() => nodeStates(views), [views]);
  const stepSource = useMemo(() => ({ views, over }), [views, over]);
  const clock = useMemo(() => ({ model, ticking: !over }), [model, over]);
  const index = useMemo(() => indexKinds(kinds.data ?? []), [kinds.data]);

  // The one selection: `?step=` names a node, or (an older link) one of its step ids.
  const selection = useRunSelection();
  const known = (id: string) => nodeIds.includes(id) || model.nodes.has(id);
  const asked = selection.step;
  const selected = asked === null ? null : known(asked) ? asked : (model.nodeOfStep.get(asked) ?? null);

  // Focus follows the person: into the panel's heading when a step is chosen, back to what chose it when they go
  // back to the summary (ph3 section 5).
  const opener = useRef<HTMLElement | null>(null);
  const focusPanel = useRef(false);
  const focusBack = useRef(false);
  const choose = useCallback(
    (id: string) => {
      if (selection.step === null && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
      focusPanel.current = true;
      selection.select(id);
    },
    [selection],
  );
  const back = useCallback(() => {
    focusBack.current = true;
    selection.clear();
  }, [selection]);
  const headingOf = (id: string) => `step-${id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  useEffect(() => {
    if (selected !== null && focusPanel.current) {
      focusPanel.current = false;
      document.getElementById(headingOf(selected))?.focus();
    } else if (selected === null && focusBack.current) {
      focusBack.current = false;
      if (opener.current?.isConnected) opener.current.focus();
    }
  }, [selected]);

  // The bottom panel's state: its tab while narrow, and the log's tools.
  const [dockTab, setDockTab] = useState("timeline");
  const [only, setOnly] = useState(false);
  const [wrap, setWrap] = useState(true);
  // "Show in timeline": choose the step, and show its rows in the log.
  const revealN = reveal ? `${reveal.step}:${reveal.n}` : null;
  // A new request opens the log, while rendering (no effect, no extra pass).
  const [revealSeen, setRevealSeen] = useState<string | null>(null);
  if (revealN !== revealSeen) {
    setRevealSeen(revealN);
    if (revealN !== null) setDockTab("logs");
  }
  useEffect(() => {
    if (!reveal) return;
    const node = model.nodeOfStep.get(reveal.step) ?? (known(reveal.step) ? reveal.step : null);
    if (node !== null) selection.select(node);
    // Only on a new request; the model fills in as events arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealN, model.nodeOfStep.size]);
  const showLog = () => {
    setOnly(true);
    setDockTab("logs");
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-testid=workflow-timeline]")?.closest<HTMLElement>(".oaf-bench-scroll")?.focus());
  };

  const selectedNode = selected === null ? undefined : graph?.nodes.find((n) => n.id === selected);
  const selectedKind = selectedNode ? kindOf(index, selectedNode) : undefined;
  const dataKept = run.data_kept && !run.summary_only;
  const nodeSteps = selected === null ? [] : (steps.data ?? []).filter((s) => s.nodeId === selected);
  const at = selected === null ? -1 : nodeIds.indexOf(selected);
  const logCount = selected === null ? 0 : events.filter((e) => nodeOf(e, model) === selected).length;
  const title = t("runs.workflow.title");

  const main = (
    <section aria-labelledby="workflow-run-steps" className="flex min-h-0 flex-1 flex-col" data-testid="workflow-run" data-run-over={over || undefined}>
      {graph && kinds.data ? (
        <RunCanvas
          graph={graph}
          kinds={kinds.data}
          states={states}
          label={t("runs.workflow.canvas_label", { name: pinned.data?.name ?? workflowId })}
          onOpenNode={choose}
          current={selected}
          heading={
            <h2 id="workflow-run-steps" tabIndex={-1} data-pane-stop="" className="text-lg font-semibold text-fg">
              {title}
            </h2>
          }
        />
      ) : (
        <div className="grid gap-3 p-inset-md">
          <h2 id="workflow-run-steps" tabIndex={-1} data-pane-stop="" className="text-lg font-semibold text-fg">
            {title}
          </h2>
          {!drawable && <p className="text-sm text-fg-muted">{t("runs.workflow.no_drawing")}</p>}
          {(pinned.isError || kinds.isError) && <ApiErrorMessage error={asErrorBody(pinned.error ?? kinds.error)} />}
          {drawable && !pinned.isError && !kinds.isError && (
            <div className="grid gap-stack-sm" data-testid="workflow-run-loading">
              {/* The status outside the busy part: some screen readers hold back what changes inside one. */}
              <LoadingLabel thing={t("run_page.feedback.steps")} />
              <div aria-busy="true" className="contents">
                <Skeleton className="h-48 w-full" />
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );

  const side =
    selected !== null ? (
      <div className="oaf-bench-scroll">
        <WorkflowStepPanel
          key={selected}
          nodeId={selected}
          kindLabel={selectedKind ? t(selectedKind.label_key) : null}
          index={Math.max(0, at)}
          total={nodeIds.length}
          run={model.nodes.get(selected)}
          view={views[selected]}
          steps={nodeSteps}
          stepsError={steps.isError ? asErrorBody(steps.error) : null}
          onRetrySteps={() => void steps.refetch()}
          dataKept={dataKept}
          over={over}
          io={selection.io}
          onIo={selection.setIo}
          onBack={back}
          onMove={(by) => {
            const next = nodeIds[at + by];
            if (next !== undefined) {
              focusPanel.current = true;
              selection.select(next);
            }
          }}
          logCount={logCount}
          onShowLog={showLog}
        />
      </div>
    ) : (
      <RunSummaryPanel hint={t("run_page.summary.hint_workflow")} name={pinned.data?.name ?? null}>
        <WorkflowTotals model={model} />
        {graph && <RunIoPointers graph={graph} onSelect={choose} />}
        {summary}
      </RunSummaryPanel>
    );

  const dockTitle = t("run_page.dock.timeline_and_logs");
  return (
    <RunStepsProvider source={stepSource} clock={clock}>
      {graph && <RunProgress states={states} over={over} />}
      <RunWorkbench
        main={main}
        side={side}
        pushed={selected !== null}
        onEscape={back}
        dockLabel={dockTitle}
        dock={(fold) => (
          <RunDock
            title={dockTitle}
            tab={dockTab}
            onTab={setDockTab}
            fold={fold}
            tools={{
              only: only && selected !== null,
              onOnly: setOnly,
              canOnly: selected !== null,
              wrap,
              onWrap: setWrap,
              onDownload: () => downloadText(`run-log.txt`, logText(events, model)),
            }}
            parts={[
              { id: "timeline", label: t("run_page.timeline.title"), content: <StepTimeline nodeIds={nodeIds} model={model} runStartedAt={run.started_at ?? null} runEndedAt={run.ended_at ?? null} selected={selected} onSelect={choose} /> },
              { id: "logs", label: t("run_page.dock.logs"), count: events.length, content: <RunTimeline events={events} model={model} onOpenNode={choose} reveal={reveal} selected={selected} only={only} wrap={wrap} /> },
            ]}
          />
        )}
      />
    </RunStepsProvider>
  );
}

/** The log as text to download: one line per event, its time, type, step and words. */
function logText(events: readonly RunEvent[], model: ReturnType<typeof workflowRunModel>): string {
  return events
    .map((e) => {
      const p = (e.payload ?? {}) as Record<string, unknown>;
      const line = typeof p.line === "string" ? p.line : typeof p.message === "string" ? p.message : "";
      return [e.time, e.type, nodeOf(e, model) ?? "", line].filter((x) => x !== "").join("  ");
    })
    .join("\n");
}

/**
 * Where the run's input and result are (ph3, "Run input and result"): pointers, not copies. The input is what its
 * first step (the trigger) put out; the result is what its last step puts out.
 */
function RunIoPointers({ graph, onSelect }: { graph: WorkflowGraph; onSelect(id: string): void }) {
  const t = useT();
  const order = readingOrder(graph);
  const feeds = new Set(graph.edges.map((e) => e.from_node));
  const first = order[0]?.id;
  const last = [...order].reverse().find((n) => !feeds.has(n.id))?.id;
  if (!first || !last) return null;
  const link = (id: string) => (
    <button type="button" onClick={() => onSelect(id)} className="font-medium text-accent underline-offset-4 hover:underline" data-testid={`run-pointer-${id}`}>
      {id}
    </button>
  );
  return (
    <section aria-labelledby="run-io-pointers" className="grid gap-2" data-testid="run-io-pointers">
      <h3 id="run-io-pointers" className="text-sm font-semibold text-fg">
        {t("run_page.summary.io_title")}
      </h3>
      <p className="text-sm text-fg">
        {t("run_page.summary.input_is")} {link(first)}. {t("run_page.summary.result_is")} {link(last)}.
      </p>
    </section>
  );
}

/** The run's totals so far, from its steps (ph3: only what no other place says). */
function WorkflowTotals({ model }: { model: ReturnType<typeof workflowRunModel> }) {
  const t = useT();
  let tokens: number | null = null;
  let retries = 0;
  for (const node of model.nodes.values()) {
    const n = nodeTotals(node);
    if (n.tokens !== null) tokens = (tokens ?? 0) + n.tokens;
    retries += n.retries;
  }
  return (
    <section aria-labelledby="run-totals" className="grid gap-2" data-testid="run-totals">
      <h3 id="run-totals" className="text-sm font-semibold text-fg">
        {t("run_page.summary.totals")}
      </h3>
      <dl className={FACTS_CLASS}>
        <Fact label={t("runs.workflow.panel.tokens")} testId="run-total-tokens">
          {tokens === null ? t("runs.workflow.panel.no_tokens") : t("runs.workflow.panel.tokens_value", { count: tokens })}
        </Fact>
        <Fact label={t("runs.workflow.panel.retries")} testId="run-total-retries">
          {retries}
        </Fact>
      </dl>
    </section>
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
