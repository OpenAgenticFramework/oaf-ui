// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow builder** (`/workflows/build/<conversation>`; oaf-ui#120, proposal v1 §4.8 "Constructor (W6)"
 * and §3.5, decisions 8, 20, 22, 23 and 27; mockup `workflow-builder.html`): the workflow page's canvas, with
 * ONE right panel **Assistant · Edit · Steps · History**, as the agent builder has it (#101). The three columns
 * it had (chat · log · the workflow editor embedded) are gone.
 *
 * - **The canvas fills the view** (the workflow page's stage, `m08/workflowPage.css`) and grows while the
 *   assistant works: its new steps are laid out (`Placement`) and animate in. **Each step not in the live
 *   version says "New"** (a build's every step, until it is published), so the publish card's "the steps
 *   marked New" can be checked on the canvas. Connections show which way items go through the ds Canvas (always: arrowhead and flow).
 *   **Add step** and each open output's "+" add a step by hand, as on the workflow page (decision 22).
 * - **The panel's head is the page header**: the name ("New workflow" until the assistant makes one), Draft or
 *   Published vN, Unpublished, "Needs you" while a request waits, ⋯ (Edit by hand: the workflow page's Edit tab); its second row is
 *   the save state and **Publish**, which asks the assistant, so publishing waits for its card. While a card is
 *   up, Approve is the one primary and Publish steps aside. Somebody else's lock is the second row's LockLine.
 * - **Assistant**: the model line and the act-without-asking banner at its head, the last step (it opens
 *   Steps), the conversation, and the requests **pinned above the box** (also on a phone).
 * - **Approvals** (decision 8): draft changes and tests are the platform's to wave through (approval rules,
 *   act without asking); a request that does come is a card answered **once, on the card**, with
 *   no second confirm dialog. A publish card lists the external effects it would let loose, one per line.
 * - **Edit** is the workflow page's own Edit tab (`m08/EditTab`): the workflow's parts, a step's settings, a
 *   connection's mapping. It is held (`BusyPanel`) while the assistant works on the draft or waits for an
 *   answer (#624), and the canvas is read-only then. Opening Edit takes the lock of a published workflow's next
 *   version silently (decision 23), as on the workflow page.
 * - **Steps**: what the assistant did, each line with Show on canvas when it changed a step still there, and
 *   the changes with Undo (`BuilderLog`). **History**: the person's conversations about this workflow.
 * - **Phone (< 600 px)**: the steps as a list first, the panel as the bottom sheet at its peek.
 * - Decision 20: nothing here is a modal.
 *
 * Which workflow: the conversation's target (`change_workflow`), else the one its `createWorkflow` made.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bot, CheckCircle2, Ellipsis, FilePen, Hand, History, List, Pencil, PencilLine, Plus, Rocket, Trash2, Workflow as WorkflowIcon } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { asErrorBody } from "../../api/errors";
import { hasUnpublishedChanges } from "../../api/liveVersion";
import { useLiveRun } from "../../api/poll";
import { useApi, useMe, useMyActions } from "../../api/react";
import { Canvas, CanvasOutline, addNode, connect, indexKinds, portsOf, undisplay, type CanvasNodeContentProps } from "../../ds/canvas";
import type { CanvasTarget, GraphProblem, WorkflowGraph } from "../../ds/canvas/graph";
import type { NodeKind } from "../../ds/canvas/nodeKinds";
import { Button } from "../../ds/components/button";
import { MOBILE_QUERY, useMediaQuery } from "../../ds/components/layoutShared";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../../ds/components/menu";
import type { RibbonFlag } from "../../ds/components/ribbon";
import { PanelHeader, RightPanel, type PanelTab } from "../../ds/components/rightPanel";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Loading } from "../../ds/patterns/Loading";
import { LockLine } from "../../ds/patterns/LockLine";
import { Page, PageHeader, usePageTitle } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import builderCanvasWords from "../../i18n/lazy/builderCanvas.json";
import builderWords from "../../i18n/lazy/builderWords.json";
import waitingWords from "../../i18n/lazy/waitingForYou.json";
import workflowBuilderWords from "../../i18n/lazy/workflowBuilder.json";
import workflowCanvasWords from "../../i18n/lazy/workflowCanvas.json";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import canvasScreenWords from "../../i18n/lazy/canvasScreen.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { Link, navigate } from "../../shell/router";
import { connectionsQuery } from "../m05/data";
import { useMemberNames, useTools } from "../m06/catalogue";
import { AddAfterContext, AddStepMenu, StepMeta, StepWithAdd } from "../m08/AddStepMenu";
import { EDIT_ROOT, EditTab, type EditView } from "../m08/EditTab";
import { LOCK_CODES, useWorkflowEditLock } from "../m08/editLock";
import type { DraftSync } from "../m08/samples";
import { SaveStatus } from "../m08/SaveStatus";
import { DraftSession, firstOpenOutput, STEP_GAP_X, type LiveDraft } from "../m08/WorkflowPage";
import { workflowQuery, type Loaded } from "../m08/workflowQuery";
import { listAllNodeKinds, NODE_KINDS_KEY, revisionTag, testGateOf, WORKFLOW_DELETE, WORKFLOW_EDIT, WORKFLOW_LOCK_TAKEOVER, workflowKey, type Workflow } from "../m08/workflows";
import "../m08/workflowPage.css";
import { connectionKindOf } from "../m09/connectionForm";
import { PENDING_KEY, type PendingAction } from "../m09/PendingActions";
import { ActWithoutAskingBanner } from "./actWithoutAsking";
import { ApprovalCard } from "./ApprovalCard";
import { AssistantChat } from "./AssistantChat";
import { ASSISTANT_CONVERSE, approvalRulesOf, BUILD_WORKFLOW_PATH, turnsKey, type Conversation } from "./assistant";
import { BuilderHistory } from "./BuilderHistory";
import { BUILDER_LOG_TITLE_ID, BuilderLog, logLinesOf, type LogLine } from "./BuilderLog";
import { listAllChanges, workflowOf } from "./builderChanges";
import { BuilderModelLine } from "./BuilderModelLine";
import { discardMenuKey, discardOffer, DiscardBuild } from "./DiscardBuild";
import { LastStep, RequestsDock } from "./builderPanelParts";
import { BuildWithoutAskingSwitch } from "./buildWithoutAsking";
import { BusyPanel, useBusyState } from "./BusyPanel";
import { AssistantWorking, AssistantWorkingMark } from "./AssistantWorking";
import { externalEffects } from "./externalEffects";
import InlineConnectionSetup from "./InlineConnectionSetup";
import { modelFailureOf } from "./modelFailure";
import { Placement } from "./placement";
import { useRunPendingActions } from "./runPendingActions";
import { WaitingForYou } from "./WaitingForYou";

// The builders' words, the panel's, the workflow page's (its Edit tab and canvas) and this page's: all load
// with the builder, not with the first page.
addCatalogue(builderWords);
addCatalogue(builderCanvasWords);
addCatalogue(waitingWords);
addCatalogue(workflowCanvasWords);
addCatalogue(workflowBuilderWords);
addCatalogue(assistantScreenWords);
addCatalogue(canvasScreenWords);
addCatalogue(workflowsScreenWords);

const conversationKey = (id: string) => ["assistant", "conversation", id] as const;
const changesKey = (id: string) => ["assistant", "changes", id] as const;

type TabId = "assistant" | "edit" | "steps" | "history";

/**
 * How often the workflow is read again while a publish card about it shows "No passing test"
 * (OpenAgenticFramework#779): a test ends without moving the draft revision, so nothing else reads it again.
 */
const GATE_POLL_MS = 3_000;

/** The workflow page, on one of its tabs: where ⋯ "Edit by hand" goes. */
const workflowPagePath = (id: string, tab: "edit" | "run") => `/workflows/${encodeURIComponent(id)}?tab=${tab}`;

export interface WorkflowBuilderProps {
  conversationId: string;
  pollMs?: number;
  pendingPollMs?: number;
  gatePollMs?: number;
  saveDelayMs?: number;
  lockRenewMs?: number;
  lockPollMs?: number;
}

/** `/workflows/build/<conversation>`: the builder's canvas. */
export default function WorkflowBuilderPage(props: WorkflowBuilderProps) {
  const t = useT();
  const client = useApi();
  const { conversationId } = props;
  const conversation = useQuery({
    queryKey: conversationKey(conversationId),
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/assistant/conversations/{conversation_id}", { params: { path: { conversation_id: conversationId } } });
      if (!data) throw error;
      return data;
    },
  });
  if (conversation.isError)
    return (
      <Page width="content">
        <div className="grid gap-stack-xs">
          <Link href="/workflows" className="inline-flex w-fit items-center gap-inline-xs text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline">
            <ArrowLeft aria-hidden className="size-icon-sm" />
            {t("workflows.editor.back")}
          </Link>
          <PageHeader title={t("assistant.workflow_builder.title")} />
        </div>
        <ApiErrorMessage error={asErrorBody(conversation.error)} />
      </Page>
    );
  if (!conversation.data) return <Loading className="p-inset-lg" />;
  return <BuilderCanvas key={conversation.data.id} {...props} conversation={conversation.data} />;
}

/** The steps not in the live version: each says "New" on the canvas (the inside of a step reads it). */
const NewStepsContext = createContext<ReadonlySet<string>>(new Set());

/**
 * A step's meta on the builder (`CanvasProps.nodeMeta`): the workflow page's own, and "New" when it is. The
 * canvas draws it in the node and the outline on the side of the step's row (oaf-ui#134).
 */
function BuilderStepMeta(props: CanvasNodeContentProps) {
  const t = useT();
  const isNew = useContext(NewStepsContext).has(props.node.id);
  return (
    <>
      <StepMeta {...props} />
      {isNew && (
        <Badge tone="ok" icon={Plus} data-testid="step-new" title={t("workflow_builder_canvas.step_new_long")}>
          {t("workflow_builder_canvas.step_new")}
        </Badge>
      )}
    </>
  );
}

/**
 * The step a line of the log changed, by the names its request gives (`node_id`, or the step a connection
 * goes to), or null. Only steps still on the canvas are offered (the caller checks).
 */
function nodeOfLine(line: LogLine): string | null {
  const request = line.request ?? {};
  const body = (typeof request.body === "object" && request.body !== null ? request.body : {}) as Record<string, unknown>;
  for (const key of ["node_id", "to_node", "to"]) {
    const value = body[key];
    if (typeof value === "string" && value !== "") return value;
  }
  return null;
}

function BuilderCanvas({
  conversation,
  pollMs,
  pendingPollMs,
  gatePollMs = GATE_POLL_MS,
  saveDelayMs,
  lockRenewMs,
  lockPollMs,
}: WorkflowBuilderProps & { conversation: Conversation }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const me = useMe();
  const actions = useMyActions();
  const canEdit = actions.has(WORKFLOW_EDIT);
  const phone = useMediaQuery(MOBILE_QUERY);

  // ---- the assistant: its run, its log, its changes and its requests ----------------------------------------
  // Followed on the run's event stream, with the poll as the fallback: while a request waits for the
  // person nothing moves, and the stream says when something does.
  const { events, error: runError, stopped, transport } = useLiveRun(conversation.run_id, { intervalMs: pollMs });
  const lines = useMemo(() => logLinesOf(events), [events]);
  const approvalRules = useMemo(() => approvalRulesOf(events), [events]);
  const modelFailure = useMemo(() => modelFailureOf(events), [events]);
  const [undone, setUndone] = useState(0);
  // Every new call the assistant made, and every undo, may have changed the draft.
  const moved = lines.length + undone;
  const changes = useQuery({
    queryKey: [...changesKey(conversation.id), moved],
    placeholderData: (previous) => previous,
    queryFn: () => listAllChanges(client, conversation.id),
  });
  // Read again on every pending-action event and on a timer while the run goes on (oaf-ui#116).
  const pending = useRunPendingActions(conversation.run_id, { events, moved, stopped, streaming: transport === "stream", pollMs: pendingPollMs });
  const workflowId = workflowOf(conversation, changes.data ?? []);
  useEffect(() => {
    if (stopped) void queryClient.invalidateQueries({ queryKey: conversationKey(conversation.id) });
  }, [stopped, queryClient, conversation.id]);
  useEffect(() => {
    // The assistant also wrote into the conversation, and maybe into the workflow: read both again.
    void queryClient.invalidateQueries({ queryKey: turnsKey(conversation.id) });
    if (workflowId) void queryClient.invalidateQueries({ queryKey: workflowKey(workflowId) });
  }, [moved, queryClient, conversation.id, workflowId]);

  const open = pending.data ?? [];
  const connection = open.find((a) => connectionKindOf(a) !== null);
  const requests = open.filter((a) => connectionKindOf(a) === null);
  const waiting = open.length > 0;
  // The assistant is working on a turn, or a request waits for the person (#624): hand edits wait.
  const busy = useBusyState(conversation, waiting);
  const ended = conversation.state === "closed";
  const maySend = conversation.user_id === me.user_id && actions.has(ASSISTANT_CONVERSE);

  // ---- the workflow: read, its lock, its draft ------------------------------------------------------------
  // While a publish card about it is open and the read says no passing test, it is read again on a timer, so
  // the card follows the platform once the test's result is recorded (#779).
  const publishAsked = open.some((a) => a.confirms?.operation_id === "publishWorkflow" && a.confirms.target_id === workflowId);
  const loaded = useQuery({
    ...workflowQuery(client, workflowId ?? ""),
    enabled: workflowId !== null,
    refetchInterval: (query) => (publishAsked && query.state.data !== undefined && testGateOf(query.state.data.workflow) !== null ? gatePollMs : false),
  });
  const kinds = useQuery({ queryKey: NODE_KINDS_KEY, staleTime: Infinity, enabled: workflowId !== null, queryFn: () => listAllNodeKinds(client) });
  // A read that says the workflow is gone wins over the last good copy, which TanStack Query keeps when a
  // refetch fails: once it is deleted (Discard, even with its conversation's close refused) it no longer shows.
  const workflowGone = loaded.isError && asErrorBody(loaded.error).error.code === "workflow.not_found";
  const workflow = workflowGone ? undefined : loaded.data?.workflow;
  const store = useCallback(
    (next: Workflow, etag: string | null) => {
      queryClient.setQueryData<Loaded>(workflowKey(next.id), (old) => ({ workflow: next, etag: etag ?? old?.etag ?? null }));
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
    },
    [queryClient],
  );
  const lock = useWorkflowEditLock(workflowId ?? "", workflow, { etag: loaded.data?.etag ?? null, store, renewMs: lockRenewMs, pollMs: lockPollMs, canEdit });
  const names = useMemberNames(workflow !== undefined);
  const [draft, setDraft] = useState<LiveDraft | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The assistant's writes move the draft under this person's own lock: the draft is read again, but only
  // once nothing on screen is unsaved, so a hand edit in flight is never dropped.
  const [reloaded, setReloaded] = useState(moved);
  if (moved !== reloaded && (draft === null || draft.status === "saved")) setReloaded(moved);
  const isEditing = lock.state.kind === "editing";
  // Take over is busy while it is on its way, so a double click takes over once.
  const [takingOver, setTakingOver] = useState(false);
  const takeOver = async () => {
    if (takingOver) return;
    setTakingOver(true);
    try {
      await lock.takeOver();
    } finally {
      setTakingOver(false);
    }
  };
  const { lost } = lock;
  const draftError = draft?.error ?? null;
  useEffect(() => {
    if (draftError && LOCK_CODES.has(draftError)) lost(null);
  }, [draftError, lost]);

  const published = workflow?.state === "published";
  const unpublished = workflow ? hasUnpublishedChanges(workflow) : false;
  const liveVersion = workflow?.published_version ?? null;
  // The live version's steps: what "New" is measured against (none before the first publish).
  const liveSteps = useQuery({
    queryKey: ["workflow-version-steps", workflowId, liveVersion],
    enabled: workflowId !== null && liveVersion !== null,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}/versions/{version}", { params: { path: { workflow_id: workflowId!, version: liveVersion! } } });
      if (!data) throw error;
      return new Set(data.frozen.nodes.map((n) => n.id));
    },
  });

  // ---- the panel ------------------------------------------------------------------------------------------
  const [tab, setTabState] = useState<TabId>("assistant");
  // Steps and History mount the first time they are shown (their reads with them), then stay.
  const [visited, setVisited] = useState<ReadonlySet<TabId>>(() => new Set(["assistant", "edit"]));
  if (!visited.has(tab)) setVisited(new Set([...visited, tab]));
  const [panelOpen, setPanelOpen] = useState(() => !window.matchMedia(MOBILE_QUERY).matches);
  const [wide, setWide] = useState(false);
  const [peek, setPeek] = useState(0);
  const [listView, setListView] = useState(phone);
  const [editView, setEditView] = useState<EditView>(EDIT_ROOT);
  // The step shown by Steps' "Show on canvas" (selected on the canvas while Edit shows nothing of its own).
  const [shown, setShown] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const lastNode = useRef<string | null>(null);
  const prefix = `oaf-wfb-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const panelId = `${prefix}-panel`;
  const setTab = (next: TabId) => {
    setTabState(next);
    if (next !== "edit") {
      setEditView(EDIT_ROOT);
      // Leaving Edit writes what is pending (proposal §3.4: on leaving).
      void draft?.flush();
    }
  };

  // Opening Edit takes a published workflow's next version silently (decision 23), once per visit to the tab.
  const freeToTake = canEdit && lock.state.kind === "read_only" && lock.state.free === true;
  const asked = useRef(false);
  const takeLock = lock.edit;
  useEffect(() => {
    if (tab !== "edit") {
      asked.current = false;
      return;
    }
    if (freeToTake && !asked.current && busy === null) {
      asked.current = true;
      void takeLock();
    }
  }, [tab, freeToTake, takeLock, busy]);

  // ---- what is drawn --------------------------------------------------------------------------------------
  const [placement] = useState(() => new Placement());
  const live = isEditing && draft?.graph ? draft : null;
  const raw = (live ? live.graph : (workflow?.graph as unknown as WorkflowGraph | undefined)) ?? null;
  const graph = useMemo(() => (raw ? placement.draw(raw) : null), [placement, raw]);
  const problems = (live ? live.problems : ((workflow?.problems ?? []) as GraphProblem[])) as readonly GraphProblem[];
  const change = live?.change;
  const onChange = useMemo(() => (change && graph && raw ? (next: WorkflowGraph) => change(undisplay(next, graph, raw)) : undefined), [change, graph, raw]);
  // Hand edits wait while the assistant works on the draft or a request waits for the person (#624).
  const editable = live !== null && canEdit && busy === null;
  const kindList: readonly NodeKind[] = live?.kinds.length ? live.kinds : (kinds.data ?? []);
  const newSteps = useMemo<ReadonlySet<string>>(() => {
    if (!graph) return new Set();
    if (liveVersion === null) return new Set(graph.nodes.map((n) => n.id));
    if (!liveSteps.data) return new Set();
    return new Set(graph.nodes.filter((n) => !liveSteps.data.has(n.id)).map((n) => n.id));
  }, [graph, liveVersion, liveSteps.data]);

  const openTarget = (target: CanvasTarget) => {
    if (target.type === "node") lastNode.current = target.id;
    setShown(null);
    setTab("edit");
    setEditView(target.type === "node" ? { kind: "node", id: target.id } : { kind: "edge", index: target.index });
    setPanelOpen(true);
  };
  /** Adds a step and opens it in Edit (decision 22), as the workflow page does. */
  const add = (kind: NodeKind, from?: { node: string; port: string }) => {
    if (!live?.graph || !editable) return;
    const index = indexKinds(kindList);
    const after = from ?? firstOpenOutput(live.graph, index, lastNode.current);
    const prev = after ? live.graph.nodes.find((n) => n.id === after.node) : undefined;
    const result = addNode(live.graph, kind, prev ? { position: { x: prev.position.x + STEP_GAP_X, y: prev.position.y } } : {});
    if (!result.ok) {
      setRefusal(t(`canvas.refused.${result.reason}`));
      return;
    }
    setRefusal(null);
    const added = result.graph.nodes[result.graph.nodes.length - 1];
    let next = result.graph;
    const input = kind.group === "trigger" ? undefined : portsOf(kind, added).inputs[0];
    if (after && input) {
      const joined = connect(next, index, { from_node: after.node, from_port: after.port, to_node: added.id, to_port: input });
      if (joined.ok) next = joined.graph;
    }
    live.change(next);
    openTarget({ type: "node", id: added.id });
  };
  // Add step while nobody holds the lock yet (a published workflow): open Edit, which takes it, then add.
  const pendingAdd = useRef<NodeKind | null>(null);
  const addOrTake = (kind: NodeKind) => {
    if (live) add(kind);
    else {
      pendingAdd.current = kind;
      setTab("edit");
      setPanelOpen(true);
    }
  };
  // Dropped as soon as it cannot be added any more (#153): the take was refused, the lock went to somebody
  // else, or the person left Edit. A draft that arrives later (Take over, a new Edit) then adds nothing.
  const addCancelled = tab !== "edit" || (lock.state.kind === "read_only" && !lock.state.free);
  useEffect(() => {
    if (addCancelled) pendingAdd.current = null;
  }, [addCancelled]);
  const draftHere = live !== null;
  useEffect(() => {
    const kind = pendingAdd.current;
    if (!draftHere || !kind) return;
    pendingAdd.current = null;
    add(kind);
    // Only when the draft arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftHere]);

  // ---- what the page asks of the chat ---------------------------------------------------------------------
  const [draftMessage, setDraftMessage] = useState<{ text: string; key: number } | undefined>(undefined);
  const [outbox, setOutbox] = useState<{ text: string; key: number } | undefined>(undefined);
  const [stepsFocus, setStepsFocus] = useState(0);
  const toAssistant = () => {
    setTab("assistant");
    setPanelOpen(true);
  };
  const showSteps = () => {
    setTab("steps");
    setPanelOpen(true);
    setStepsFocus((n) => n + 1);
  };
  useEffect(() => {
    if (stepsFocus === 0) return;
    const frame = requestAnimationFrame(() => document.getElementById(BUILDER_LOG_TITLE_ID)?.focus());
    return () => cancelAnimationFrame(frame);
  }, [stepsFocus]);
  const ask = (text: string) => {
    toAssistant();
    setDraftMessage((d) => ({ text, key: (d?.key ?? 0) + 1 }));
  };
  const publish = () => {
    toAssistant();
    setOutbox((o) => ({ text: t("workflow_builder_canvas.publish_message"), key: (o?.key ?? 0) + 1 }));
  };
  // Steps' "Show on canvas": the step selected and focused on the canvas; on a phone the sheet folds to show it.
  const showOnCanvas = (nodeId: string) => {
    setShown(nodeId);
    setListView(false);
    lastNode.current = nodeId;
    if (phone) setPanelOpen(false);
    requestAnimationFrame(() => requestAnimationFrame(() => stepElement(nodeId)?.focus()));
  };
  const stepElement = (id: string) => document.querySelector<HTMLElement>(`#${CSS.escape(prefix)} .react-flow__node[data-id="${CSS.escape(id)}"]`);

  // ---- the requests ---------------------------------------------------------------------------------------
  const isStale = (action: PendingAction) =>
    workflow !== undefined && action.confirms?.target_kind === "workflow" && action.confirms.target_id === workflow.id && action.confirms.revision !== workflow.revision;
  // A publish request about a draft with no passing latest test (#628): the card says so, and the person may
  // publish it themselves with a reason, under their own session.
  const publishGate = (action: PendingAction) =>
    workflow !== undefined && action.confirms?.operation_id === "publishWorkflow" && action.confirms.target_id === workflow.id ? testGateOf(workflow) : null;
  const publishAnyway = async (reason: string): Promise<number | null> => {
    if (workflow === undefined) return null;
    const { data, error } = await client.POST("/v1/workflows/{workflow_id}/publish", {
      params: { path: { workflow_id: workflow.id }, header: { "if-match": revisionTag(workflow.revision) } },
      body: { override_failing_tests: { reason } },
    });
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: workflowKey(workflow.id) });
    await queryClient.invalidateQueries({ queryKey: PENDING_KEY });
    return data?.version ?? null;
  };
  const askAgain = async () => {
    const { error } = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", {
      params: { path: { conversation_id: conversation.id } },
      body: { text: t("assistant.workflow_builder.ask_again_message") },
    });
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: turnsKey(conversation.id) });
  };
  const answered = () => void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
  // What a publish would let loose outside the draft, read from its steps (the card lists it).
  const toolCatalogue = useTools(publishAsked);
  const connections = useQuery({ ...connectionsQuery(client), enabled: publishAsked });
  const effectsOf = (action: PendingAction) =>
    graph && action.confirms?.operation_id === "publishWorkflow"
      ? externalEffects(
          graph,
          {
            connections: new Map((connections.data ?? []).map((c) => [c.id, c.name])),
            tools: new Map((toolCatalogue.data ?? []).map((x) => [x.tool_id, { name: x.name, effect: x.effect }])),
          },
          t,
        )
      : undefined;

  const cards = connection ? (
    <InlineConnectionSetup key={connection.id} action={connection} onAnswered={answered} level={2} />
  ) : (
    requests.map((action) => (
      <ApprovalCard
        key={action.id}
        action={action}
        stale={isStale(action)}
        gate={publishGate(action)}
        onPublishAnyway={isStale(action) ? undefined : publishAnyway}
        onAskAgain={askAgain}
        onAnswered={answered}
        stickyActions
        effects={effectsOf(action)}
      />
    ))
  );
  // The requests sit above the box, in every size (proposal §3.5: "the approval over the composer").
  const pinned = waiting && (
    <RequestsDock ids={connection ? [connection.id] : requests.map((a) => a.id)}>{cards}</RequestsDock>
  );

  // ---- the head -------------------------------------------------------------------------------------------
  const name = workflow?.name ?? t("workflow_builder_canvas.new_workflow");
  usePageTitle(name);
  const heldByOther = lock.state.kind === "read_only" && !lock.state.free;
  const holder = lock.state.kind === "read_only" ? lock.state.holder : null;
  const holderName = holder === null ? null : holder === me.user_id ? me.name : (names.data?.get(holder) ?? null);
  const dirty = draft !== null && draft.status !== "saved" && draft.status !== "loading";
  // Publish asks the assistant, so it needs the box: not while a card is up (Approve is the primary then), not
  // while a turn runs, not when there is nothing new to publish.
  const offerPublish = workflow !== undefined && graph !== null && graph.nodes.length > 0 && maySend && !ended && !waiting && (!published || unpublished || dirty);
  const badges = (
    <>
      {published ? (
        <Badge tone="ok" icon={CheckCircle2} data-testid="workflow-status">
          {t("workflowCanvas.badge_published", { version: liveVersion ?? "" })}
        </Badge>
      ) : (
        <Badge icon={FilePen} data-testid="workflow-status">
          {t("workflowCanvas.badge_draft")}
        </Badge>
      )}
      {published && unpublished && (
        <Badge tone="warning" icon={PencilLine} data-testid="unpublished-changes">
          {t("workflowCanvas.badge_unpublished")}
        </Badge>
      )}
      {waiting && (
        <span data-testid="needs-you">
          <Badge tone="needs-you">{t("builder_canvas.needs_you")}</Badge>
        </span>
      )}
    </>
  );
  const below = heldByOther ? (
    <LockLine
      data-testid="workflow-lock"
      message={t("workflowCanvas.lock_holder", { name: holderName ?? t("workflows.editor.another_member") })}
      takeOver={actions.has(WORKFLOW_LOCK_TAKEOVER) ? { label: t("workflowCanvas.take_over"), onClick: () => void takeOver(), busy: takingOver, busyLabel: t("ds.busy.taking_over") } : undefined}
    />
  ) : workflow ? (
    <>
      {/* While the assistant works the draft is its, not a save of the person's: the assistant-at-work
          line, never "Saving". Otherwise the editor's own save state. */}
      {busy === "working" ? (
        <AssistantWorking data-testid="save-status" data-status="working" />
      ) : (
        <SaveStatus status={live?.status ?? "saved"} error={live?.error ?? null} onReload={() => setAttempt((n) => n + 1)} />
      )}
      {offerPublish && (
        <div className="ms-auto">
          <Button data-testid="builder-publish" onClick={publish} disabledReason={busy === "working" ? t("builder_busy.publish_wait") : undefined} title={t("builder_canvas.publish_hint")}>
            <Rocket aria-hidden />
            {t("builder_canvas.publish")}
          </Button>
        </div>
      )}
    </>
  ) : undefined;
  const flags: RibbonFlag[] = waiting ? [{ id: "needs-you", icon: Hand, label: t("builder_canvas.needs_you"), description: t("builder_canvas.needs_you_long"), tone: "needs-you" }] : [];
  // Discard: a true draft goes and its conversation ends (DiscardBuild, `discardOffer`). Nothing is offered
  // until the builder knows what it builds; a published or stopped workflow is never a draft here.
  const closeConversation = maySend && !ended;
  const discardTarget = discardOffer({
    kind: "workflow",
    changesKnown: changes.data !== undefined,
    changesFailed: changes.isError,
    id: workflowId,
    item: workflowGone ? null : workflow,
    readFailed: loaded.isError,
    mayDelete: actions.has(WORKFLOW_DELETE),
    mayClose: closeConversation,
    ended,
  });
  const [discarding, setDiscarding] = useState(false);
  // "Edit by hand" (#153): the pending change is saved before the builder closes (closing drops a save
  // that has not left yet), and the page's Edit takes the lock once this builder's release has landed.
  // A refused save keeps the person here, where the save status says why, rather than lose the edit.
  const editByHand = async (id: string) => {
    if (draft && (await draft.flush()) === null) return;
    navigate(workflowPagePath(id, "edit"));
  };
  // The ⋯ trigger: focus goes back to it when Discard's dialog closes (its menu item is gone by then).
  const moreRef = useRef<HTMLButtonElement>(null);
  const menu = (workflow || discardTarget) && (
    <Menu modal={false}>
      <MenuTrigger asChild>
        <Button ref={moreRef} variant="ghost" size="icon" aria-label={t("workflowCanvas.more")}>
          <Ellipsis aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        {workflow && (
          <MenuItem onSelect={() => void editByHand(workflow.id)}>
            <Pencil aria-hidden />
            {t("builder_canvas.edit_by_hand")}
          </MenuItem>
        )}
        {discardTarget && (
          <>
            {workflow && <MenuSeparator />}
            <MenuItem onSelect={() => setDiscarding(true)} className="text-danger">
              <Trash2 aria-hidden />
              {t(discardMenuKey(discardTarget))}
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );

  // ---- the tabs -------------------------------------------------------------------------------------------
  const assistantTab = (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4">
      <BuilderModelLine />
      <ActWithoutAskingBanner />
      {runError && <ApiErrorMessage error={runError} />}
      {changes.isError && <ApiErrorMessage error={asErrorBody(changes.error)} />}
      {pending.isError && <ApiErrorMessage error={asErrorBody(pending.error)} />}
      <LastStep lines={lines} approvalRules={approvalRules} working={busy === "working"} onShow={showSteps} />
      <div className="flex min-h-0 flex-1 flex-col">
        <AssistantChat
          conversation={conversation}
          draft={draftMessage}
          outbox={outbox}
          onNew={() => navigate(conversation.target_id ? `/workflows/${encodeURIComponent(conversation.target_id)}` : BUILD_WORKFLOW_PATH)}
          onShowSteps={showSteps}
          approvalRules={approvalRules}
          besideSend={<BuildWithoutAskingSwitch conversation={conversation} />}
          modelFailure={modelFailure}
          built={changes.data === undefined ? undefined : workflowId === null ? null : { kind: "workflow", id: workflowId }}
          waitingForYou={waiting ? <WaitingForYou actions={connection ? [connection] : requests} /> : undefined}
          pinned={pinned || undefined}
          pinnedKey={connection ? connection.id : requests.map((a) => a.id).join(" ")}
        />
      </div>
    </div>
  );

  const heldBy = heldByOther ? (holderName ?? t("workflows.editor.another_member")) : null;
  const sync: DraftSync = live?.sync ?? { flush: async () => workflow?.revision ?? 0, refresh: () => queryClient.invalidateQueries({ queryKey: workflowKey(workflowId ?? "") }) };
  const editTab = (
    <div className="grid content-start gap-4 p-4" data-testid="builder-edit">
      {workflow && graph && kinds.data ? (
        <BusyPanel state={busy}>
          <EditTab
            workflow={workflow}
            graph={graph}
            problems={problems}
            kinds={kindList}
            editable={editable}
            canEdit={canEdit}
            sync={sync}
            view={editView}
            onView={setEditView}
            onChange={editable ? onChange : undefined}
            heldBy={heldBy}
            opening={canEdit && !heldByOther && busy === null && !live && (lock.state.kind === "opening" || isEditing)}
            notices={
              <>
                {lock.state.kind === "read_only" && lock.state.error && <ApiErrorMessage error={lock.state.error} />}
                {lock.takeOverError && <ApiErrorMessage error={lock.takeOverError} />}
                {refusal && (
                  <p role="alert" className="text-sm text-danger">
                    {refusal}
                  </p>
                )}
              </>
            }
          />
        </BusyPanel>
      ) : (
        workflowId ? <Loading /> : <p className="text-sm text-fg-muted">{t("workflow_builder_canvas.edit_nothing")}</p>
      )}
    </div>
  );
  const onStage = graph ? new Set(graph.nodes.map((n) => n.id)) : new Set<string>();
  const stepsTab = visited.has("steps") && (
    <div className="flex h-full min-h-0 flex-col p-4" data-testid="builder-steps">
      <BuilderLog
        lines={lines}
        changes={changes.data ?? []}
        onUndone={() => setUndone((n) => n + 1)}
        onAsk={ask}
        approvalRules={approvalRules}
        description={t("builder_canvas.steps_body")}
        showOnCanvas={{
          nodeOf: (line) => {
            const id = nodeOfLine(line);
            return id !== null && onStage.has(id) ? id : null;
          },
          onShow: showOnCanvas,
        }}
      />
    </div>
  );
  const historyTab = visited.has("history") && (
    <div className="p-4">
      <BuilderHistory kind="workflow" agentId={workflowId} current={conversation.id} />
    </div>
  );
  const tabs: PanelTab[] = [
    { value: "assistant", label: t("builder_canvas.tab_assistant"), icon: Bot, shortcut: "A", content: assistantTab },
    { value: "edit", label: t("builder_canvas.tab_edit"), icon: Pencil, shortcut: "E", content: editTab },
    { value: "steps", label: t("builder_canvas.tab_steps"), icon: List, shortcut: "S", content: stepsTab },
    { value: "history", label: t("builder_canvas.tab_history"), icon: History, shortcut: "H", content: historyTab },
  ];
  const tabLabel = tabs.find((x) => x.value === tab)?.label ?? tabs[0].label;

  // ---- the stage ------------------------------------------------------------------------------------------
  const openStep = tab === "edit" && editView.kind === "node" ? editView.id : shown;
  const openEdge = tab === "edit" && editView.kind === "edge" ? editView.index : null;
  let stage;
  if (loaded.isError || kinds.isError) {
    stage = (
      <div className="p-6">
        <ApiErrorMessage error={asErrorBody(loaded.error ?? kinds.error)} />
      </div>
    );
  } else if (!graph || !kinds.data) {
    stage = <EmptyStage working={busy === "working"} loading={workflowId !== null} />;
  } else {
    const shared = {
      graph,
      kinds: kindList,
      mode: editable ? ("edit" as const) : ("readonly" as const),
      onChange: editable ? onChange : undefined,
      problems,
      onOpen: openTarget,
      label: name,
      nodeComponent: StepWithAdd,
      nodeMeta: BuilderStepMeta,
    };
    // Around both views: the outline reads "New" from them too (oaf-ui#134).
    stage = (
      <NewStepsContext.Provider value={newSteps}>
        <AddAfterContext.Provider value={{ editable, graph, kinds: kindList, onAddAfter: add }}>
          {listView ? (
            <div className="oaf-wf-page__list">
              <CanvasOutline {...shared} />
            </div>
          ) : (
            <div className="oaf-wf-page__canvas">
              <Canvas
                {...shared}
                appear
                onNodeClick={(id) => openTarget({ type: "node", id })}
                onEdgeClick={editable ? (index) => openTarget({ type: "edge", index }) : undefined}
                selected={panelOpen || shown ? openStep : null}
                selectedEdge={panelOpen ? openEdge : null}
              />
            </div>
          )}
        </AddAfterContext.Provider>
      </NewStepsContext.Provider>
    );
  }
  const tools = graph && kinds.data && (
    <>
      {canEdit && !heldByOther && <AddStepMenu kinds={kindList} onAdd={addOrTake} disabled={busy !== null || (!editable && !freeToTake)} />}
      <label className="flex min-h-target cursor-pointer items-center gap-2 text-sm text-fg">
        <input type="checkbox" role="switch" className="size-4 accent-accent" checked={listView} onChange={(e) => setListView(e.target.checked)} />
        {t("workflowCanvas.view_as_list")}
      </label>
    </>
  );

  return (
    <>
      {workflow && isEditing && (
        <DraftSession key={`${workflow.id}:${lock.session}`} workflowId={workflow.id} attempt={attempt + reloaded} saveDelayMs={saveDelayMs} onWorkflow={store} onDraft={setDraft} />
      )}
      <div id={prefix} className="oaf-wf-page" data-canvas-page="" data-testid="builder-canvas" data-busy={busy ?? "no"} style={{ ["--oaf-wf-peek" as string]: `${peek}px` }}>
        {/* The panel comes first: its head is the page header, so the h1 is the first heading. */}
        <RightPanel
          id={panelId}
          label={t("builder_canvas.panel")}
          tabs={tabs}
          value={tab}
          onValueChange={(next) => setTab(next as TabId)}
          open={panelOpen}
          onOpenChange={(next) => {
            setPanelOpen(next);
            if (!next) setShown(null);
          }}
          wide={wide}
          onWideChange={setWide}
          onPeekHeightChange={setPeek}
          labels={{ close: t("workflowCanvas.close_panel"), wide: t("workflowCanvas.wide_panel"), tabList: t("builder_canvas.views"), expand: t("workflowCanvas.open_tab", { tab: tabLabel }) }}
          ribbon={{ flags }}
          returnFocus={() => (lastNode.current ? stepElement(lastNode.current) : null)}
          header={<PanelHeader title={name} badges={badges} actions={menu || undefined} below={below} />}
        />
        <div className="oaf-wf-page__stage">
          {tools && (
            <div role="group" aria-label={t("workflowCanvas.toolbar")} className="oaf-wf-page__tools">
              {tools}
            </div>
          )}
          {stage}
        </div>
      </div>
      {discarding && discardTarget && (
        <DiscardBuild
          target={discardTarget}
          conversationId={closeConversation ? conversation.id : null}
          onClose={() => setDiscarding(false)}
          onRetry={() => {
            void changes.refetch();
            void loaded.refetch();
          }}
          returnFocus={moreRef}
        />
      )}
    </>
  );
}

/** Before the assistant has made the workflow, the canvas says where it will appear. */
function EmptyStage({ working, loading }: { working: boolean; loading: boolean }) {
  const t = useT();
  if (loading) return <Loading className="p-inset-lg" />;
  return (
    <div data-testid="builder-empty" className="mx-auto grid max-w-md justify-items-center gap-stack-sm px-inset-md pt-stack-2xl text-center">
      {working ? <AssistantWorkingMark /> : <WorkflowIcon aria-hidden className="size-8 text-fg-muted" />}
      <h2 className="text-lg font-semibold text-fg">{t("workflow_builder_canvas.diagram_empty_title")}</h2>
      <p className="text-sm text-fg-muted">{t("workflow_builder_canvas.diagram_empty")}</p>
    </div>
  );
}
