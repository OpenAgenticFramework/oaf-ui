// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow page's Run tab** (oaf-ui#114; proposal v1 section 4.8 "Run", decisions 20, 21 and 24): the
 * workflow's Chat. It replaces Run now (a dialog, then a jump to the run page), Test run (a JSON form that pushed
 * the buttons, then the same jump) and Run tests as ways to try the workflow.
 *
 * - **The target "Published vN | Draft"** (a radio group): the live version, or the draft as it is on screen
 *   (anything pending is saved first). A workflow never published has only Draft; whoever may not edit it, only
 *   the published version. The form's frame and its "To: …" say which.
 * - **One form**, the trigger's: on the published version, **Start as** picks which trigger starts it (the
 *   entry one first, `entryTrigger`; of the starts that take input only the entry, because `startRun`
 *   names no node); a start that takes input (manual, api, called by a workflow) asks its
 *   `input_schema`'s fields and runs with `startRun`; a schedule or a feed fires its trigger once with what it
 *   gives by itself (`testTrigger` with no body); a webhook sends the JSON written here. On the draft the service
 *   starts it as its entry trigger (`startWorkflowTestRun`), with the fields given, or a sample of its own.
 * - **The run stays here**: each is a card (`LiveRunCard`) whose steps stream in order while the canvas marks
 *   the path (`onTrace`); a run that waits on a person is answered in the card itself (decision 24). A finished
 *   run offers **Save as test** (Edit › Tests, started from its input) and **Run again**; a failed one **Try
 *   again with the same input**. After a run the form folds to "Next run: … · Change input".
 * - Each attempt carries one `Idempotency-Key` per distinct input, so a double click starts one run.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, CircleCheck, CircleDashed, FilePen, Hand, ListChecks, LoaderCircle, Minus, Pause, Pencil, Play, RotateCcw, XCircle } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FILES_INPUT_FIELD, admitsFiles, fileNames, withFiles } from "../../api/attachments";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { newId } from "../../api/ids";
import { useApi, useMyActions } from "../../api/react";
import { topLevelRun, type Run, type RunEvent } from "../../api/runs";
import { AGENT_STEP_KIND, AgentStepAvatar } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { Segmented } from "../../ds/components/segmented";
import { NodeKindIcon } from "../../ds/canvas/nodeIcon";
import type { WorkflowGraph, WorkflowNode } from "../../ds/canvas/graph";
import { indexKinds, kindOf, type NodeKind } from "../../ds/canvas/nodeKinds";
import type { RunNodeState } from "../../ds/patterns/StatusBadge";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { AttachFiles } from "../../ds/patterns/AttachFiles";
import { useAttachments } from "../../ds/patterns/useAttachments";
import { Banner } from "../../ds/patterns/Banner";
import { SchemaForm } from "../../ds/patterns/SchemaForm";
import { fieldsOf, initialValues, readValues, type FieldProblem, type FieldValues, type JsonSchema } from "../../ds/patterns/schemaFormModel";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { LiveRunCard } from "../m09/LiveRun";
import { nodeStates, resolveNodes, waitingNode, workflowRunModel } from "../m09/workflowRun";
import { entryTrigger, parseObject, startMode, type StartMode } from "./runNowModel";
import type { DraftSync } from "./samples";
import { SELECT_CLASS } from "./selectClass";
import { workflowTriggersQuery } from "./WorkflowWebhook";
import { UnpublishedAgents } from "./UnpublishedAgents";
import { WorkflowRefusal } from "./WorkflowRefusal";
import { WORKFLOW_EDIT, type Workflow } from "./workflows";

addCatalogue(workflowsScreenWords);

export type RunTarget = "published" | "draft";

/** What one run card was started with, so Run again starts the same. */
interface Started {
  key: string;
  runId: string;
  target: RunTarget;
  nodeId: string | null;
  input: Record<string, unknown> | undefined;
  at: number;
  /** Read back from the tab's storage after a reload: its input is the run's own, once read. */
  restored?: boolean;
}

/**
 * The runs started here are kept for the tab (`sessionStorage`, per workflow), so a reload right after a
 * start does not say "No runs from here yet" while the run goes on (oaf-ui#142, A12). Only what finds
 * the run again is kept (its id, target, start and when); **never its input**, which the run itself
 * gives back once read. The newest `KEPT_RUNS`.
 */
export const KEPT_RUNS = 10;
const keptKey = (workflowId: string) => `oaf.workflow-run-tab.${workflowId}`;

type Kept = Pick<Started, "key" | "runId" | "target" | "nodeId" | "at">;

export function readKept(workflowId: string): Started[] {
  try {
    const raw = sessionStorage.getItem(keptKey(workflowId));
    const list: unknown = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list
      .filter((k): k is Kept => typeof k?.key === "string" && typeof k?.runId === "string" && (k?.target === "published" || k?.target === "draft") && typeof k?.at === "number")
      .slice(-KEPT_RUNS)
      .map((k) => ({ key: k.key, runId: k.runId, target: k.target, nodeId: typeof k.nodeId === "string" ? k.nodeId : null, at: k.at, input: undefined, restored: true }));
  } catch {
    return [];
  }
}

function writeKept(workflowId: string, runs: readonly Started[]): void {
  try {
    const kept: Kept[] = runs.slice(-KEPT_RUNS).map(({ key, runId, target, nodeId, at }) => ({ key, runId, target, nodeId, at }));
    sessionStorage.setItem(keptKey(workflowId), JSON.stringify(kept));
  } catch {
    // Storage refused (full, or off): the tab simply forgets on reload, as before.
  }
}

/** The latest run started here, for the canvas. */
export interface RunTrace {
  run: Run;
  events: readonly RunEvent[];
}

/**
 * Each step's state on the canvas from a run's events (oaf-ui#175). A step the run did not reach stays
 * `waiting`, which the page says as "Not reached" once the run is over (`notReached`), as the run page does;
 * "Skipped" is only a step the run skipped (`run.step.skipped`).
 */
export function traceStates(graph: WorkflowGraph, trace: RunTrace): Record<string, RunNodeState> {
  const model = workflowRunModel(trace.events);
  const views = resolveNodes(model, { nodeIds: graph.nodes.map((n) => n.id), edges: graph.edges, steps: undefined, runSucceeded: trace.run.status === "succeeded", actionStepId: null });
  return nodeStates(views);
}

/** The steps a run that is over never reached: `waiting` in `states`, said as "Not reached". */
export function notReached(states: Readonly<Record<string, RunNodeState>>, over: boolean): ReadonlySet<string> {
  return new Set(over ? Object.keys(states).filter((id) => states[id] === "waiting") : []);
}

const STATE_ICON: Record<RunNodeState, typeof CheckCircle2> = {
  waiting: CircleDashed,
  running: LoaderCircle,
  done: CheckCircle2,
  failed: XCircle,
  skipped: Minus,
  waiting_for_person: Hand,
};

/** Each step state's icon tone (feedback states): working in activity (turning), waiting on a person in its teal. */
const STATE_TONE: Record<RunNodeState, string> = {
  waiting: "text-fg-muted",
  running: "fb-spin text-activity",
  done: "text-success",
  failed: "text-danger",
  skipped: "text-fg-muted",
  waiting_for_person: "text-needs-you",
};

/**
 * The agent each step of `graph` runs, by step id: the published-agent steps that name one. A live
 * version's frozen nodes are read the same way, defensively, since their shape is only cast.
 */
export function stepAgents(graph: WorkflowGraph | null): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const node of graph?.nodes ?? []) {
    const slug = (node.kind as { slug?: unknown } | undefined)?.slug;
    const agentId = (node.settings as { agent_id?: unknown } | undefined)?.agent_id;
    if (slug === AGENT_STEP_KIND && typeof agentId === "string" && agentId !== "") out.set(node.id, agentId);
  }
  return out;
}

/**
 * The steps a run reached, in the order it reached them: the compact list inside its card. An agent
 * step names its agent by its avatar after the state icon (TOKENS.md "Agent avatars").
 */
function RunSteps({ events, agents }: { events: readonly RunEvent[]; agents: ReadonlyMap<string, string> }) {
  const t = useT();
  const model = workflowRunModel(events);
  const rows = [...model.nodes.values()];
  const owner = waitingNode(model, null);
  if (rows.length === 0) return null;
  return (
    <ol aria-label={t("workflowCanvas.run.steps")} className="grid gap-1 text-sm" data-testid="run-steps">
      {rows.map((row) => {
        const state: RunNodeState = row.nodeId === owner ? "waiting_for_person" : row.state;
        const Icon = STATE_ICON[state];
        const agentId = agents.get(row.nodeId);
        return (
          <li key={row.nodeId} className="flex items-center gap-2" data-state={state}>
            <Icon aria-hidden className={`size-4 shrink-0 ${STATE_TONE[state]}`} />
            {agentId && <AgentStepAvatar agentId={agentId} size={16} />}
            <span className="text-fg">{t("workflowCanvas.run.step_line", { name: row.nodeId, state: t(`workflowCanvas.run.state.${state}`) })}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** "Week of: Dec 7 · Send to: team@…" — what a run was given, on one line. */
function inputLine(t: ReturnType<typeof useT>, input: Record<string, unknown> | undefined): string {
  if (!input || Object.keys(input).length === 0) return t("workflowCanvas.run.no_input");
  return Object.entries(input)
    .map(([k, v]) => {
      const names = k === FILES_INPUT_FIELD ? fileNames(v) : null;
      return names !== null ? t("attach_files.sent", { names }) : `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`;
    })
    .join(" · ")
    .slice(0, 160);
}

export interface RunTabProps {
  workflow: Workflow;
  /** The graph on screen: the draft's while editing. */
  graph: WorkflowGraph;
  kinds: readonly NodeKind[];
  /** `workflow.edit`: the draft is a target. */
  canEdit: boolean;
  /** This person holds the lock: "Save as test" writes the draft's tests. */
  editable: boolean;
  sync: DraftSync;
  /** What sits above the target: a notice (paused), a step's read-only details. */
  top?: ReactNode;
  onTrace(trace: RunTrace | null): void;
  /** "Save as test": Edit › Tests with Add a test started from this run. */
  onSaveAsTest(runId: string): void;
}

export function RunTab(props: RunTabProps) {
  const { workflow, graph, canEdit, sync, onTrace } = props;
  const t = useT();
  const { i18n } = useTranslation();
  const id = useId();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const index = indexKinds(props.kinds);
  const live = workflow.state === "published" && workflow.published_version != null;
  const targets: RunTarget[] = [...(live ? (["published"] as const) : []), ...(canEdit ? (["draft"] as const) : [])];
  const [choice, setChoice] = useState<RunTarget | null>(null);
  const target: RunTarget | undefined = choice !== null && targets.includes(choice) ? choice : targets[0];

  // The live version's graph decides the published start: with unpublished changes `graph` is the draft.
  const pending = live && workflow.unpublished_changes === true;
  const liveVersion = useQuery({
    queryKey: ["workflow-version", workflow.id, workflow.published_version ?? null],
    enabled: pending,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}/versions/{version}", { params: { path: { workflow_id: workflow.id, version: workflow.published_version! } } });
      if (!data) throw error;
      return data;
    },
  });
  const liveGraph: WorkflowGraph | null = !live
    ? null
    : pending
      ? liveVersion.data
        ? ({ nodes: liveVersion.data.frozen.nodes, edges: [] } as unknown as WorkflowGraph)
        : null
      : (workflow.graph as unknown as WorkflowGraph);
  const startGraph = target === "published" ? liveGraph : graph;
  const triggersOf = (g: WorkflowGraph | null) => (g?.nodes ?? []).filter((n) => n.kind.slug.startsWith("trigger."));
  const entry = startGraph ? entryTrigger(startGraph) : undefined;
  const [startAs, setStartAs] = useState<string | null>(null);
  // What the published version can start as: its entry trigger, and the ones that start through their own
  // trigger (a schedule, a feed, a webhook). A manual, API or workflow trigger that is not the entry is not
  // offered: `startRun` (POST /v1/runs) names no node, so it always runs the entry with the input it is
  // given, and that input would be written for another trigger's schema.
  const startChoices = target === "published" ? triggersOf(liveGraph).filter((n) => startMode(n) !== "form" || n.id === entry?.id) : [];
  // The draft always starts as its entry trigger (the service picks it); the published one as chosen.
  const node: WorkflowNode | undefined = target === "published" ? (startChoices.find((n) => n.id === startAs) ?? entry) : entry;
  const mode: StartMode | null = node ? startMode(node) : null;
  const viaTrigger = target === "published" && (mode === "fire" || mode === "payload");
  const triggers = useQuery({ ...workflowTriggersQuery(client, workflow.id), enabled: live && viaTrigger && actions.has("trigger.read") });
  // Only the live version's trigger: an older version's row left behind would run an old graph.
  const rowOf = (n: WorkflowNode | undefined) => (triggers.data ?? []).find((tr) => tr.spec_view.source_node_id === n?.id && tr.target.version === workflow.published_version);
  // No row for the live version (just published): nothing to fire yet.
  const missing = viaTrigger && triggers.isSuccess && !rowOf(node);
  const allowed = target === "draft" ? canEdit : mode === "form" ? actions.has(WORKFLOW_EDIT) : viaTrigger ? actions.has("trigger.test") && actions.has("trigger.read") : true;

  const schema = (node ? ((node.settings ?? {}) as Record<string, unknown>).input_schema : null) as JsonSchema | null;
  const fields = mode === "form" ? fieldsOf(schema) : [];
  const [values, setValues] = useState<FieldValues>({});
  const [problems, setProblems] = useState<Record<string, FieldProblem>>({});
  const [payload, setPayload] = useState("{\n  \n}");
  const [tried, setTried] = useState(false);
  // The draft's entry gave no sample by itself and needs an input (`workflow.test_input_required`).
  const [askJson, setAskJson] = useState(false);
  // Only a start by this person hands files to the run: a trigger fired from here starts it as itself.
  const attachments = useAttachments({ kind: "workflow", id: workflow.id });
  const takesFiles = mode === "form" && admitsFiles(schema);
  const formKey = `${target}:${node?.id ?? ""}`;
  const [shownFor, setShownFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [runs, setRuns] = useState<Started[]>(() => readKept(workflow.id));
  // Open after a reload: the runs come back, what was typed in the form does not (oaf-ui#271).
  const [folded, setFolded] = useState(false);
  if (shownFor !== formKey) {
    setShownFor(formKey);
    setValues(initialValues(fields, schema));
    setProblems({});
    setTried(false);
    setAskJson(false);
    // Another form, emptied: open, so nobody runs it unseen.
    setFolded(false);
  }
  useEffect(() => writeKept(workflow.id, runs), [workflow.id, runs]);
  // A restored run's input, as the run gives it back (its bubble, and Run again).
  const [inputs, setInputs] = useState<Record<string, Record<string, unknown> | undefined>>({});
  const inputOf = (s: Started) => (s.restored ? inputs[s.runId] : s.input);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const keyFor = (body: unknown) => {
    const text = JSON.stringify(body ?? null);
    if (attempt.current?.body !== text) attempt.current = { body: text, key: newId() };
    return attempt.current.key;
  };

  const startNow = async (how: { target: RunTarget; node: WorkflowNode | undefined; input: Record<string, unknown> | undefined; given: boolean }): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      let runId: string;
      if (how.target === "draft") {
        if ((await sync.flush()) === null) return false;
        const { data, error: refused } = await client.POST("/v1/workflows/{workflow_id}/test-runs", {
          params: { path: { workflow_id: workflow.id } },
          body: how.given ? { input: how.input ?? {}, input_source: "given" } : {},
        });
        if (!data) throw refused;
        runId = data.run_id;
      } else {
        const m = how.node ? startMode(how.node) : null;
        if (m === "form") {
          const { data, error: refused } = await client.POST("/v1/runs", {
            headers: { "Idempotency-Key": keyFor(how.input) },
            body: topLevelRun({ definition: { kind: "workflow", id: workflow.id, version: workflow.published_version! }, ...(how.input === undefined ? {} : { input: how.input }), test: false }),
          });
          if (!data) throw refused;
          runId = data.id;
        } else {
          const trigger = rowOf(how.node);
          if (!trigger) return false;
          const { data, error: refused } = await client.POST("/v1/triggers/{trigger_id}/test", {
            params: { path: { trigger_id: trigger.id } },
            headers: { "Idempotency-Key": keyFor(how.input) },
            body: how.input === undefined ? {} : { input: how.input },
          });
          if (!data) throw refused;
          runId = data.run_id;
        }
      }
      attempt.current = null;
      // The run lists (the picker's recent runs, the Runs tab) read again, so the new run is in them at once.
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      setRuns((list) => [...list, { key: newId(), runId, target: how.target, nodeId: how.node?.id ?? null, input: how.input, at: Date.now() }]);
      setFolded(true);
      setAskJson(false);
      return true;
    } catch (thrown) {
      const body = asErrorBody(thrown);
      if (body.error.code === "workflow.test_input_required") {
        setAskJson(true);
        setFolded(false);
      } else {
        setError(body);
        // The input was refused: the field to fix is in sight.
        if (body.error.code === "request.validation") setFolded(false);
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const parsed = parseObject(payload);
  const jsonAsked = mode === "payload" || (target === "draft" && (askJson || mode === "unavailable"));
  /** What the form holds now, or `null` while a field has a problem. */
  const readForm = (): { input: Record<string, unknown> | undefined; given: boolean } | null => {
    if (jsonAsked) {
      setTried(true);
      if (parsed === null) setFolded(false);
      return parsed === null ? null : { input: parsed, given: true };
    }
    if (mode === "form" && fields.length > 0) {
      const read = readValues(fields, values);
      setProblems(read.problems);
      if (Object.keys(read.problems).length > 0) {
        setFolded(false); // The field that stops the run is in sight.
        return null;
      }
      return { input: read.value, given: true };
    }
    return { input: undefined, given: false };
  };
  /** The folded form's line: the input Run sends, which is the form's and not the last run's. Attached
   *  files are listed under it. */
  const nextInput = jsonAsked ? (parsed ?? undefined) : mode === "form" && fields.length > 0 ? readValues(fields, values).value : undefined;
  const submit = async () => {
    if (!target || busy) return;
    const read = readForm();
    if (!read) return;
    if (!takesFiles || attachments.files.length === 0) return void startNow({ target, node, ...read });
    setBusy(true);
    setError(null);
    try {
      const files = await attachments.upload();
      if (files === null) return;
      // A draft started with a file is started with what was given, not with its trigger's sample.
      const started = await startNow({ target, node, input: withFiles(read.input, files), given: true });
      // They went with that run and not the next one; its card's Run again still sends them.
      if (started) attachments.clear(files);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };
  const last = runs.at(-1);
  const again = (s: Started) => {
    const n = s.target === "published" ? (triggersOf(liveGraph).find((x) => x.id === s.nodeId) ?? entry) : entry;
    const input = inputOf(s);
    void startNow({ target: s.target, node: n, input, given: input !== undefined });
  };

  // The newest card's run is what the canvas shows.
  const lastId = last?.runId;
  const lastIdRef = useRef(lastId);
  useEffect(() => {
    lastIdRef.current = lastId;
  }, [lastId]);
  const progress = useCallback(
    (runId: string, run: Run, events: readonly RunEvent[]) => {
      if (runId === lastIdRef.current) onTrace({ run, events });
      const given = run.input ?? undefined;
      setInputs((now) => (runId in now ? now : { ...now, [runId]: given }));
    },
    [onTrace],
  );

  const date = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });
  const targetLabel = (x: RunTarget) => (x === "published" ? t("workflowCanvas.run.target_published", { version: workflow.published_version ?? "" }) : t("workflowCanvas.run.target_draft"));
  const failedReason = error?.error.code === "workflow.trigger_sample_failed" ? error.error.details?.reason : undefined;
  const kindName = (n: WorkflowNode) => {
    const kind = kindOf(index, n);
    return kind ? t(kind.label_key) : n.kind.slug;
  };

  return (
    <div className="oaf-wf-run" data-testid="workflow-run-tab">
      <div className="oaf-wf-run__head">
        {props.top}
        {/* A step's agent never published: said before the run that would fail on it (oaf-ui#142, A3). */}
        {target === "draft" && <UnpublishedAgents graph={graph} />}
        {targets.length > 1 && target && (
          <Segmented
            label={t("workflowCanvas.run.target_group")}
            data-testid="run-target"
            name={`${id}-target`}
            value={target}
            onValueChange={setChoice}
            options={targets.map((x) => ({ value: x, label: targetLabel(x), icon: x === "published" ? CircleCheck : FilePen }))}
          />
        )}
        {target && (
          <p className="text-xs text-fg-muted">
            {target === "published" ? t("workflowCanvas.run.intro_published") : !live ? t("workflowCanvas.run.intro_draft_only") : t("workflowCanvas.run.intro_draft")}
          </p>
        )}
      </div>

      <div className="oaf-wf-run__runs" data-testid="run-cards">
        {runs.length === 0 && target && <p className="text-sm text-fg-muted">{t("workflowCanvas.run.empty")}</p>}
        {runs.map((s) => (
          <div key={s.key} className="grid gap-2">
            <div className="grid justify-items-end gap-1">
              <p className="max-w-[85%] rounded-lg bg-surface-muted px-3 py-2 text-sm text-fg wrap-anywhere">{inputLine(t, inputOf(s))}</p>
              <p className="text-xs text-fg-muted">{t("workflowCanvas.run.you_started", { target: targetLabel(s.target), time: date.format(s.at) })}</p>
            </div>
            <RunCard
              started={s}
              agents={stepAgents((s.target === "published" ? liveGraph : null) ?? graph)}
              onProgress={progress}
              editable={props.editable && canEdit}
              onSaveAsTest={() => props.onSaveAsTest(s.runId)}
              onAgain={() => again(s)}
              busy={busy}
            />
          </div>
        ))}
      </div>

      <div className="oaf-wf-run__form">
        {!target || !allowed ? (
          <p className="text-sm text-fg-muted" data-testid="run-not-allowed">
            {t("workflowCanvas.run.cannot_run")}
          </p>
        ) : (
          <Form
            aria-label={t("workflowCanvas.run.form")}
            className="oaf-wf-runform"
            data-target={target}
            data-testid="run-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {folded && last ? (
              <p className="text-sm text-fg-muted wrap-anywhere">
                <span className="font-medium text-fg">{t("workflowCanvas.run.next_run")}</span> {node ? `${kindName(node)} · ` : ""}
                {inputLine(t, nextInput)}
              </p>
            ) : (
              <>
                {startChoices.length > 1 ? (
                  <Field label={t("workflowCanvas.run.start_as")}>
                    {(p) => (
                      <select {...p} className={SELECT_CLASS} value={node?.id ?? ""} onChange={(e) => setStartAs(e.target.value)}>
                        {startChoices.map((n) => (
                          <option key={n.id} value={n.id}>
                            {t("workflowCanvas.run.start_as_option", { kind: kindName(n), name: n.id })}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                ) : (
                  node && (
                    <p className="flex items-center gap-inline-sm text-sm text-fg-muted">
                      <NodeKindIcon kind={kindOf(index, node)} className="size-4" />
                      {t("workflowCanvas.run.starts_as", { name: `${kindName(node)} · ${node.id}` })}
                    </p>
                  )
                )}
                {jsonAsked ? (
                  <Field
                    label={t(mode === "payload" && target === "published" ? "workflows.run_now.payload" : "workflows.test_run.input")}
                    description={target === "draft" ? t("workflows.test_run.input_hint") : undefined}
                    error={tried && parsed === null ? t("workflows.run_now.payload_invalid") : undefined}
                    announceError
                  >
                    {(p) => <Textarea {...p} rows={4} className="font-mono" value={payload} onChange={(e) => setPayload(e.target.value)} />}
                  </Field>
                ) : mode === "form" ? (
                  fields.length > 0 && <SchemaForm fields={fields} values={values} problems={problems} onChange={setValues} disabled={busy} announceErrors />
                ) : mode === "fire" ? (
                  <p className="text-sm text-fg-muted">{t("workflowCanvas.run.fire_hint")}</p>
                ) : mode === "unavailable" && target === "published" ? (
                  <p className="text-sm text-fg-muted" id={`${id}-reason`}>
                    {t("workflows.run_now.unavailable")}
                  </p>
                ) : null}
              </>
            )}
            {/* Shown folded too: a file that Run would send is never out of sight. */}
            {takesFiles && <AttachFiles attachments={attachments} disabled={busy} />}
            {failedReason !== undefined ? (
              <p role="alert" className="flex items-start gap-inline-xs text-sm text-fg" data-testid="test-run-sample-failed">
                <CircleAlert aria-hidden className="fb-pop mt-0.5 size-4 shrink-0 text-danger" />
                {t("workflows.test_run.sample_failed", { reason: i18n.exists(`errors.${String(failedReason)}`) ? t(`errors.${String(failedReason)}`) : String(failedReason) })}
              </p>
            ) : (
              error && <WorkflowRefusal error={error} />
            )}
            {missing && (
              <p className="text-sm text-fg-muted" id={`${id}-missing`}>
                {t("workflows.run_now.missing")}
              </p>
            )}
            {triggers.isError && <ApiErrorMessage error={asErrorBody(triggers.error)} />}
            <div className="oaf-wf-runform__bar">
              {folded && last && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setFolded(false)}>
                  <Pencil aria-hidden />
                  {t("workflowCanvas.run.change_input")}
                </Button>
              )}
              <span className="oaf-wf-runform__context" data-testid="run-to">
                {t("workflowCanvas.run.to", { target: targetLabel(target) })}
              </span>
              <Button
                type="submit"
                size="sm"
                className="ms-auto"
                busy={busy}
                busyLabel={t("ds.busy.starting")}
                disabled={!allowed || !node || (target === "published" && mode === "unavailable") || missing}
                disabledReason={viaTrigger && !triggers.isSuccess && !triggers.isError ? t("workflowCanvas.run.reading_triggers") : undefined}
                aria-describedby={target === "published" && mode === "unavailable" ? `${id}-reason` : missing ? `${id}-missing` : undefined}
              >
                <Play aria-hidden />
                {t("workflowCanvas.run.run")}
              </Button>
            </div>
          </Form>
        )}
      </div>
    </div>
  );
}

function RunCard({
  started,
  agents,
  onProgress,
  editable,
  onSaveAsTest,
  onAgain,
  busy,
}: {
  started: Started;
  /** The agent each step runs, by step id (`stepAgents`). */
  agents: ReadonlyMap<string, string>;
  onProgress(runId: string, run: Run, events: readonly RunEvent[]): void;
  editable: boolean;
  onSaveAsTest(): void;
  onAgain(): void;
  busy: boolean;
}) {
  const t = useT();
  const [status, setStatus] = useState<Run["status"] | null>(null);
  const { runId } = started;
  const heard = useCallback(
    (run: Run, events: readonly RunEvent[]) => {
      setStatus(run.status);
      onProgress(runId, run, events);
    },
    [onProgress, runId],
  );
  const over = status !== null && ["succeeded", "failed", "cancelled", "timed_out"].includes(status);
  const failed = status === "failed" || status === "timed_out";
  return (
    <LiveRunCard
      runId={runId}
      onProgress={heard}
      steps={(_, events) => <RunSteps events={events} agents={agents} />}
      actions={
        over && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-2">
            {editable && status === "succeeded" && (
              <Button size="sm" variant="ghost" onClick={onSaveAsTest}>
                <ListChecks aria-hidden />
                {t("workflowCanvas.run.save_as_test")}
              </Button>
            )}
            {/* After a failure or a limit, Try again is the card's main action (approved 8). */}
            <Button size="sm" variant={failed ? "secondary" : "ghost"} onClick={onAgain} disabledReason={busy ? t("ds.disabled.busy") : undefined}>
              {failed ? <RotateCcw aria-hidden /> : <Play aria-hidden />}
              {t(failed ? "workflowCanvas.run.try_again" : "workflowCanvas.run.run_again")}
            </Button>
          </div>
        )
      }
    />
  );
}

/**
 * The notice in Run while the triggers are paused (proposal section 4.8 "Pausado"), with Start triggers. In
 * the warning tone (oaf-ui#134), as the head's Paused badge and the ribbon's flag: nothing starts it until
 * its triggers are started again. Pause stays its icon, beside the title.
 */
export function PausedNotice({ onStart, busy, canStart }: { onStart(): void; busy: boolean; canStart: boolean }) {
  const t = useT();
  return (
    <Banner
      tone="warning"
      icon={Pause}
      data-testid="paused-notice"
      title={t("workflowCanvas.run.paused_title")}
      actions={
        canStart && (
          <Button size="sm" variant="secondary" onClick={onStart} busy={busy} busyLabel={t("ds.busy.starting")}>
            <Play aria-hidden />
            {t("workflowCanvas.run.start_triggers")}
          </Button>
        )
      }
    >
      <p>{t("workflowCanvas.run.paused_body")}</p>
    </Banner>
  );
}
