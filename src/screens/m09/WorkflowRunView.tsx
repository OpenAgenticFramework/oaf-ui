// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow run on its workbench** (oaf-ui#26, phase 4 Task 7; runs step 2, mockup ph3), inside the run page:
 *
 * - **Main pane**: the run's pinned graph on the canvas with each step in its state and time (`RunCanvas`), or the
 *   same as a list.
 * - **Right panel** ("This run", `RunSidePanel`; wave 2 C4b): three tabs drawn as a segmented control. Summary (what
 *   is shown nowhere else, `summary`), or Step while a step is chosen (`WorkflowStepPanel`: its facts and its one
 *   Input | Output box, under its head); Timeline (`StepTimeline`); Logs (`RunTimeline`). The tools head the tab they
 *   act on. Choosing a step opens its Step tab; "Show in timeline" and "Show only these" open Logs.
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
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { isRunOver, type Run, type RunEvent } from "../../api/runs";
import { indexKinds, kindOf, readingOrder, type WorkflowGraph } from "../../ds/canvas";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { LoadingLabel, Skeleton } from "../../ds/patterns/Loading";
import { ProgressBar } from "../../ds/patterns/ProgressBar";
import type { RunNodeState } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { listAllNodeKinds, NODE_KINDS_KEY } from "../m08/workflows";
import { Placement } from "../m15/placement";
import { RunCanvas } from "./RunCanvas";
import { downloadText, LogTools, PanelTitle, RunSidePanel } from "./RunSidePanel";
import { announce } from "./runAnnounce";
import { focusStepOrigin, movedByHistory, useRunSelection } from "./runSelection";
import { clockTicks, RunStepsProvider } from "./runStepWords";
import { nodeOf, RunTimeline } from "./RunTimeline";
import { RunWorkbench } from "./RunWorkbench";
import { agentStepId } from "../../ds/avatar/AgentStep";
import { StepTimeline } from "./StepTimeline";
import type { StepReveal } from "./stepReveal";
import { stepHeadingId, TokensWords, WorkflowStepHead, WorkflowStepPanel } from "./WorkflowStepPanel";
import { listAllRunSteps } from "./parentStep";
import { InHeader, isEmptyValue, oneLine, RunIoRows, TITLE_CHARS, type IoRow, type IoRowLink } from "./RunIoRows";
import { RunSummaryPanel } from "./RunSummaryPanel";
import { Fact, FACTS_CLASS } from "./StepPanelHead";
import { useStepAsk } from "./stepAsk";
import { callsModel, nodeStates, nodeTotals, resolveNodes, workflowRunModel, type StepRow } from "./workflowRun";

addCatalogue(runsScreenWords);

type FrozenWorkflow = components["schemas"]["FrozenWorkflow"];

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
  openStep,
  onStepOpened,
}: {
  run: Run;
  events: readonly RunEvent[];
  pollMs: number;
  /** The run summary's own parts (its files, the run's id), shown while no step is chosen. */
  summary?: ReactNode;
  /** A step to show in the log (a failure's "Show in timeline"): it is chosen, and its rows are marked. */
  reveal?: StepReveal | null;
  /**
   * A step to open from outside the diagram ("Open the step" in the run page's request, oaf-ui#157 review): chosen the
   * way a click on its node chooses it, so focus goes to its panel's heading. `n` counts the presses, so a second acts.
   */
  openStep?: { nodeId: string; n: number } | null;
  /** Said once a press of `openStep` was acted on, so the page drops it and a later draw does not act on it again. */
  onStepOpened?(n: number): void;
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
  // An agent step asking for approval on its own run reads Needs you, as the run's status does (oaf-ui#157).
  const stepAsk = useStepAsk(run, events, model);
  const askNode = stepAsk?.nodeId ?? null;
  const askAction = stepAsk?.actionId ?? null;
  const views = useMemo(
    () =>
      resolveNodes(model, {
        nodeIds,
        edges: graph?.edges ?? [],
        steps: steps.data,
        runSucceeded: run.status === "succeeded",
        actionStepId,
        childAsk: askNode !== null && askAction !== null ? { nodeId: askNode, actionId: askAction } : null,
      }),
    [model, nodeIds, graph, steps.data, run.status, actionStepId, askNode, askAction],
  );
  // A new object per poll, but each node's value only changes when its state does: the canvas redraws
  // only those nodes.
  const states = useMemo(() => nodeStates(views), [views]);
  const stepSource = useMemo(() => ({ views, over }), [views, over]);
  // Each step's time is its rows' own timing once they are read (review #285 P2-C).
  const clock = useMemo(() => ({ model, ticking: clockTicks(model, over), steps: steps.data }), [model, over, steps.data]);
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
  // The right panel's tab: a step chosen opens its Step tab (the first); "Show in timeline" and "Show only these" open
  // Logs.
  const [panelTab, setPanelTab] = useState("summary");
  // The tab a step was chosen from: Back goes back to it, where focus returns to the row that chose it.
  const fromTab = useRef("summary");
  const choose = useCallback(
    (id: string) => {
      if (selection.step === null) {
        if (document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
        fromTab.current = panelTab;
      }
      focusPanel.current = true;
      setPanelTab("summary");
      selection.select(id);
    },
    [selection, panelTab],
  );
  // A step chosen from outside the diagram: as a click on it, and when it is already chosen, said again with its heading
  // focused.
  const openFromOutside = useCallback(
    (id: string) => {
      if (id === selected) {
        // The step already chosen: nothing changes, so the page says it again and its heading takes focus
        // (review #280 P3-2).
        announce(t("run_page.announce.step", { name: id, n: nodeIds.indexOf(id) + 1, total: nodeIds.length }));
        setPanelTab("summary");
        document.getElementById(stepHeadingId(id))?.focus();
        return;
      }
      choose(id);
    },
    [choose, selected, t, nodeIds],
  );
  // A header link (ph3b): the step it names, on its Output tab.
  const followFromHeader = useCallback(
    (id: string) => {
      selection.setIo("output");
      openFromOutside(id);
    },
    [selection, openFromOutside],
  );
  // "Open the step" in the run page's request: each press once, as the node's own click.
  // A press made before this view's code had loaded is acted on once it is drawn (#416b P3-1): never a press lost. Once
  // acted on, the page drops it (`onStepOpened`), so drawing this view again never acts on it twice (#416c P2-1).
  const opened = useRef(0);
  useEffect(() => {
    if (!openStep || openStep.n === opened.current) return;
    opened.current = openStep.n;
    openFromOutside(openStep.nodeId);
    onStepOpened?.(openStep.n);
  }, [openStep, openFromOutside, onStepOpened]);
  const back = useCallback(() => {
    focusBack.current = true;
    selection.clear();
  }, [selection]);
  const headingOf = stepHeadingId;
  // What was shown before, to say the change and to find what opened it after the browser's Back.
  const shown = useRef(selected);
  // Arriving with a step in the address ("Back to step" on its agent run, a shared link): the step is said and its
  // heading takes focus once its panel is drawn (ph3b notes, "Back to step").
  useEffect(() => {
    const arrived = shown.current;
    if (arrived === null) return;
    announce(t("run_page.announce.step", { name: arrived, n: nodeIds.indexOf(arrived) + 1, total: nodeIds.length }));
    let frame = 0;
    let tries = 0;
    const focus = () => {
      // Something on the page took focus on purpose (the failed row "Show in timeline" reveals): it keeps it.
      const active = document.activeElement;
      if (active && active !== document.body && active.tagName !== "H1") return;
      const heading = document.getElementById(headingOf(arrived));
      if (heading) heading.focus();
      else if (tries++ < 120) frame = requestAnimationFrame(focus);
    };
    frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
    // Once, on arriving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const was = shown.current;
    shown.current = selected;
    if (selected === was) return;
    if (selected !== null) {
      announce(t("run_page.announce.step", { name: selected, n: nodeIds.indexOf(selected) + 1, total: nodeIds.length }));
      if (focusPanel.current || movedByHistory()) document.getElementById(headingOf(selected))?.focus();
      focusPanel.current = false;
      return;
    }
    announce(t("run_page.announce.summary"));
    setPanelTab(fromTab.current);
    fromTab.current = "summary";
    if (focusBack.current || movedByHistory()) {
      // What opened the step, by the page's Back or the browser's; the step's own node or row when it is gone (a
      // pushed view on a phone, a drawing drawn anew).
      if (was !== null) focusStepOrigin(was, opener.current);
      else opener.current?.focus();
      opener.current = null;
    }
    focusBack.current = false;
    // Only on a change of the chosen step; the words are read then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  // The log's tools.
  const [only, setOnly] = useState(false);
  const [wrap, setWrap] = useState(true);
  // "Show in timeline": choose the step, and show its rows in the log.
  const revealN = reveal ? `${reveal.step}:${reveal.n}` : null;
  // A new request opens the Logs tab: one pressed on this page, or an address naming a step's id (a "Show in
  // timeline" link from another page). An address naming a node is a step to show: its Step tab.
  // Decided once per request, while rendering, as soon as the model knows what the step names.
  const [revealTabbed, setRevealTabbed] = useState<string | null>(null);
  if (reveal && revealN !== revealTabbed && (model.nodeOfStep.has(reveal.step) || known(reveal.step))) {
    setRevealTabbed(revealN);
    if (reveal.pressed || model.nodeOfStep.has(reveal.step)) setPanelTab("logs");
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
    if (selected !== null) announce(t("run_page.announce.only_lines", { count: logCount, name: selected }));
    setPanelTab("logs");
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-testid=workflow-timeline]")?.closest<HTMLElement>(".oaf-bench-scroll")?.focus());
  };

  const selectedNode = selected === null ? undefined : graph?.nodes.find((n) => n.id === selected);
  const selectedKind = selectedNode ? kindOf(index, selectedNode) : undefined;
  // Each agent step's agent, for its avatar on the Timeline's rows.
  const agentsOf = useMemo(() => new Map((graph?.nodes ?? []).flatMap((n) => {
    const id = agentStepId(n);
    return id ? [[n.id, id] as const] : [];
  })), [graph]);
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

  const tools = (tab: "timeline" | "logs") => (
    <LogTools
      tab={tab}
      only={only && selected !== null}
      onOnly={setOnly}
      canOnly={selected !== null}
      wrap={wrap}
      onWrap={tab === "logs" ? setWrap : undefined}
      onDownload={() => downloadText(`run-log.txt`, logText(events, model))}
    />
  );
  const panelHeading = selected !== null ? headingOf(selected) : "run-panel-title";
  const side = (
    <RunSidePanel
      headingId={panelHeading}
      head={
        selected !== null ? (
          <WorkflowStepHead
            key={selected}
            nodeId={selected}
            kindLabel={selectedKind ? t(selectedKind.label_key) : null}
            agentId={selectedNode ? agentStepId(selectedNode) : null}
            index={Math.max(0, at)}
            total={nodeIds.length}
            state={views[selected]?.state ?? model.nodes.get(selected)?.state ?? "waiting"}
            onBack={back}
            onMove={(by) => {
              const next = nodeIds[at + by];
              if (next !== undefined) {
                focusPanel.current = true;
                selection.select(next);
              }
            }}
          />
        ) : (
          <PanelTitle id={panelHeading} />
        )
      }
      tab={panelTab}
      onTab={setPanelTab}
      testId={selected !== null ? "node-run-panel" : undefined}
      node={selected ?? undefined}
      tabs={[
        selected !== null
          ? {
              id: "summary",
              label: t("run_page.panel.step"),
              content: (
                <WorkflowStepPanel
                  key={selected}
                  nodeId={selected}
                  callsModel={selectedNode ? callsModel(selectedNode.kind.slug) : false}
                  run={model.nodes.get(selected)}
                  view={views[selected]}
                  steps={nodeSteps}
                  stepsError={steps.isError ? asErrorBody(steps.error) : null}
                  onRetrySteps={() => void steps.refetch()}
                  dataKept={dataKept}
                  over={over}
                  io={selection.io}
                  onIo={selection.setIo}
                  logCount={logCount}
                  onShowLog={showLog}
                />
              ),
            }
          : {
              id: "summary",
              label: t("run_page.panel.summary"),
              content: (
                <RunSummaryPanel hint={t("run_page.summary.hint_workflow")}>
                  <WorkflowTotals model={model} over={over} callsModel={graph ? graph.nodes.some((n) => callsModel(n.kind.slug)) : true} />
                  {summary}
                </RunSummaryPanel>
              ),
            },
        {
          id: "timeline",
          label: t("run_page.timeline.title"),
          tools: tools("timeline"),
          content: (
            <StepTimeline
              nodeIds={only && selected !== null ? [selected] : nodeIds}
              agents={agentsOf}
              model={model}
              runStartedAt={run.started_at ?? null}
              runEndedAt={run.ended_at ?? null}
              selected={selected}
              onSelect={choose}
            />
          ),
        },
        {
          id: "logs",
          label: t("run_page.log.logs"),
          count: events.length,
          tools: tools("logs"),
          content: <RunTimeline events={events} model={model} onOpenNode={choose} reveal={reveal} selected={selected} only={only} wrap={wrap} />,
        },
      ]}
    />
  );

  return (
    <RunStepsProvider source={stepSource} clock={clock}>
      {graph && (
        <InHeader which="progress">
          <RunProgress states={states} over={over} />
        </InHeader>
      )}
      <InHeader which="io">
        {graph ? (
          <WorkflowIoRows run={run} graph={graph} model={model} states={states} over={over} stepRows={steps.data ?? []} selected={selected} onFollow={followFromHeader} />
        ) : (
          // The pinned version cannot be read (a deleted workflow): the run's own input and output, with no step to
          // link to (review #280 P2-1). While the version loads this shows too, and the linked rows replace it.
          <PlainIoRows run={run} over={over} />
        )}
      </InHeader>
      <RunWorkbench main={main} side={side} pushed={selected !== null} onEscape={back} />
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
 * The steps whose output is the run's input and its result: its first step (the trigger), and its last one: the last
 * step in reading order that feeds no other and was not skipped (a branch not taken holds no result).
 */
function ioSteps(graph: WorkflowGraph, states: Readonly<Record<string, RunNodeState>>): { first: string; last: string } | null {
  const order = readingOrder(graph);
  const feeds = new Set(graph.edges.map((e) => e.from_node));
  const first = order[0]?.id;
  const ends = [...order].reverse().filter((n) => !feeds.has(n.id));
  const last = (ends.find((n) => states[n.id] !== "skipped") ?? ends[0])?.id;
  return first && last ? { first, last } : null;
}

/** What a step put out last: its last attempt's output, from the events or from its kept step rows. */
function outputOf(model: ReturnType<typeof workflowRunModel>, stepRows: readonly StepRow[], node: string): unknown {
  const attempt = model.nodes.get(node)?.attempts.at(-1);
  if (attempt?.output !== undefined) return attempt.output;
  return stepRows.filter((r) => r.nodeId === node && r.hasOutput).at(-1)?.output;
}

/**
 * **The workflow run's Input and Result rows** in the header (ph3b, user answer 4): the input's words and a link to
 * the first step, whose output it is; the result's words and a link to the last step once it has ended, a note
 * that says when it will appear before that. Each link chooses its step on the Output tab, in place.
 */
function WorkflowIoRows(props: {
  run: Run;
  graph: WorkflowGraph;
  model: ReturnType<typeof workflowRunModel>;
  states: Readonly<Record<string, RunNodeState>>;
  over: boolean;
  stepRows: readonly StepRow[];
  selected: string | null;
  onFollow(node: string): void;
}) {
  const t = useT();
  const steps = ioSteps(props.graph, props.states);
  if (!steps) return null;
  const { first, last } = steps;
  const link = (node: string, which: "input" | "result"): IoRowLink => ({
    name: node,
    label: t(`run_page.io_rows.${which}_link`, { step: node }),
    href: `?step=${encodeURIComponent(node)}&io=output`,
    onFollow: () => props.onFollow(node),
    current: props.selected === node,
    testId: `run-io-${which}-link`,
  });
  const given = isEmptyValue(props.run.input) ? outputOf(props.model, props.stepRows, first) : props.run.input;
  const inputWords = oneLine(given);
  const input: IoRow = { value: inputWords ?? t(isEmptyValue(given) ? "run_page.io_rows.no_input" : "run_page.io_rows.no_words"), full: oneLine(given, TITLE_CHARS) ?? undefined, link: link(first, "input") };
  const lastState = props.states[last];
  let result: IoRow;
  if (lastState === "done") {
    const output = outputOf(props.model, props.stepRows, last);
    const words = oneLine(output);
    result = { value: words ?? t(isEmptyValue(output) ? "run_page.io_rows.no_output" : "run_page.io_rows.no_words"), full: oneLine(output, TITLE_CHARS) ?? undefined, link: link(last, "result") };
  } else if (props.over && lastState === "failed") {
    // The last step itself failed: that is why there is no result (review #280 P3-1).
    result = { wait: t("run_page.io_rows.last_failed", { step: last }) };
  } else if (props.over) {
    result = { wait: t("run_page.io_rows.no_result", { step: last }) };
  } else {
    result = { wait: t("run_page.io_rows.appears", { step: last }) };
  }
  return <RunIoRows input={input} result={result} />;
}

/** The Input and Result rows of a workflow run without its graph: its own input and output, no links. */
function PlainIoRows({ run, over }: { run: Run; over: boolean }) {
  const t = useT();
  const given = run.input;
  const input: IoRow = { value: oneLine(given) ?? t(isEmptyValue(given) ? "run_page.io_rows.no_input" : "run_page.io_rows.no_words"), full: oneLine(given, TITLE_CHARS) ?? undefined };
  let result: IoRow;
  if (!over) result = { wait: t("run_page.io_rows.appears_run") };
  else {
    const output = run.output;
    result = { value: oneLine(output) ?? t(isEmptyValue(output) ? "run_page.io_rows.no_output" : "run_page.io_rows.no_words"), full: oneLine(output, TITLE_CHARS) ?? undefined };
  }
  return <RunIoRows input={input} result={result} />;
}

/**
 * The run's totals so far, from its steps (ph3: only what no other place says). Its tokens are not summed: the service
 * reports none on a step (review #285 P2-C), and each agent run says its own.
 */
function WorkflowTotals({ model, over, callsModel }: { model: ReturnType<typeof workflowRunModel>; over: boolean; callsModel: boolean }) {
  const t = useT();
  let retries = 0;
  for (const node of model.nodes.values()) retries += nodeTotals(node).retries;
  return (
    <section aria-labelledby="run-totals" className="grid gap-2" data-testid="run-totals">
      <h3 id="run-totals" className="text-sm font-semibold text-fg">
        {over ? t("run_page.summary.totals_final") : t("run_page.summary.totals")}
      </h3>
      <dl className={FACTS_CLASS}>
        <Fact label={t("runs.workflow.panel.tokens")} testId="run-total-tokens">
          <TokensWords callsModel={callsModel} />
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
