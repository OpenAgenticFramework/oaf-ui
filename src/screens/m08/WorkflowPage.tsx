// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow page** (`/workflows/{id}`; oaf-ui#114, proposal v1 section 4.8, decisions 20–24): one workflow
 * on a full-view canvas with ONE right panel, tabs **Run · Edit · Runs · Versions** (`WorkflowCanvasPage`), as
 * the agent page has it. There is no back link (the Menu ribbon and the browser go back), no row of buttons
 * and no palette column.
 *
 * - **The head** (`PanelHeader`): the name as the h1, the badges (Published vN or Draft, Unpublished), ⋯
 *   (`WorkflowMenu`). A second row only for a draft being edited (the save state and **Publish**, the one
 *   primary, shown only when there is something to publish) or for somebody else's lock ("<name> is editing"
 *   with **Take over** for whoever `listRoles` gives `workflow.lock_takeover`). **Publish is on every tab**
 *   (oaf-ui#173): while nobody holds the lock, the head's Publish takes it (publishing needs it), opens the
 *   publish step over the tab, and gives it back when the step is cancelled; a publish gives it back by itself.
 *   Somebody else's lock keeps its line and Take over: publishing their half-made changes is not offered.
 * - **One lifecycle: draft → published → its next version** (OpenAgenticFramework#597). The lock is this
 *   page's (`useWorkflowEditLock`): a draft is taken on open; a published workflow's next version is taken
 *   **silently when Edit opens** (decision 23), never by a button. While this person holds it, the draft is
 *   read and saved by `useWorkflowDraft` (coalesced, `If-Match`, problems kept) in `DraftSession`, and every
 *   change is drawn at once; a save refused for the lock drops to the read-only view that follows the holder.
 * - **A step on the canvas opens its place**: for an editor, the step's settings (a connection: its mapping) as
 *   a view of Edit; for whoever only uses it, its read-only settings at the top of Run. The step keeps the
 *   focus it had, and closing the panel gives the focus back to it.
 * - **A run on the same canvas** (canvas design note, section 3): the run picker on the tools island (first)
 *   names the run drawn, kept in the address (`?run=`; a run named with no tab opens Runs). By default: the
 *   run the address names; with Runs open and none named, the latest; otherwise none (Run's own latest run
 *   still marks its path while Run is the tab). A picked run draws the graph it ran, read-only (`RunOverlay`);
 *   "No run" draws the editable graph again. The edit lock and the draft are never touched by it; picking a
 *   run from Edit moves the panel to Runs, and choosing Edit again puts the run away.
 * - **Below 600 px** the panel is the bottom sheet starting as its peek, and the steps show as a list first.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, FilePen, Pause, PencilLine, TriangleAlert, Undo2 } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { hasUnpublishedChanges } from "../../api/liveVersion";
import { isRunOver, type Run } from "../../api/runs";
import { useApi, useMe, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { MOBILE_QUERY } from "../../ds/components/layoutShared";
import type { RibbonFlag } from "../../ds/components/ribbon";
import { Canvas, CanvasOutline, addNode, connect, kindOf, indexKinds, portsOf, problemsFor, undisplay, useWorkflowDraft, type CanvasHandle, type NodeKindIndex, type WorkflowDraftState } from "../../ds/canvas";
import type { CanvasTarget, GraphProblem, WorkflowGraph } from "../../ds/canvas/graph";
import type { NodeKind } from "../../ds/canvas/nodeKinds";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useDismissToast, useToast } from "../../ds/components/toast";
import { Page } from "../../ds/patterns/Page";
import { Badge } from "../../ds/patterns/Badge";
import { Banner } from "../../ds/patterns/Banner";
import { Loading, Skeleton } from "../../ds/patterns/Loading";
import { LockLine } from "../../ds/patterns/LockLine";
import { RunPicker } from "../../ds/patterns/RunPicker";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/workflowCanvas.json";
import canvasScreenWords from "../../i18n/lazy/canvasScreen.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { useMemberNames } from "../m06/catalogue";
import { pickerItems, runFromUrl, runPickerLabels, useAddressMoves, useRecentRuns, useRunCheck, writeRunToUrl } from "../m09/recentRuns";
import { Link } from "../../shell/router";
import { ASSISTANT_CONVERSE } from "../m15/assistant";
import { Placement } from "../m15/placement";
import { AddAfterContext, AddStepMenu, StepMeta, StepWithAdd, offTriggers } from "./AddStepMenu";
import { EDIT_ROOT, EditTab, type EditView } from "./EditTab";
import { LOCK_CODES, useWorkflowEditLock } from "./editLock";
import { EmptyCanvas } from "./EmptyCanvas";
import { NodePanel } from "./NodePanel";
import { OlderVersionPanel, OlderVersionStage } from "./OlderVersion";
import { notReached, PausedNotice, RunTab, traceStates, type RunTrace } from "./RunTab";
import { RunOverlay } from "./RunOverlay";
import { removedSteps, restoreSteps, type RemovedSteps } from "./stepUndo";
import type { DraftSync } from "./samples";
import { SaveStatus } from "./SaveStatus";
import { PublishWithTests } from "./TestsPanel";
import { tabFromUrl, tabsFor, WorkflowCanvasPage, type WorkflowTab } from "./WorkflowCanvasPage";
import { useWorkflowVersion, versionToRead, writeVersionToUrl } from "./versionView";
import { WorkflowMenu } from "./WorkflowMenu";
import { mayShare } from "../shared/ShareAccess";
import { workflowQuery, type Loaded } from "./workflowQuery";
import { WorkflowRunsTab } from "./WorkflowRunsTab";
import { WorkflowVersions } from "./WorkflowVersions";
import { liveTriggerRows, triggerStatesByNode } from "./WorkflowTriggers";
import { workflowTriggersKey, workflowTriggersQuery } from "./WorkflowWebhook";
import { ApiDraftSource, listAllNodeKinds, NODE_KINDS_KEY, TEST_REREAD_MS, WORKFLOW_DELETE, WORKFLOW_EDIT, WORKFLOW_LOCK_TAKEOVER, WORKFLOW_PUBLISH, workflowKey, type Workflow } from "./workflows";
import { DefinitionUnavailable, isUnavailable } from "../shared/DefinitionUnavailable";

addCatalogue(words);
addCatalogue(canvasScreenWords);
addCatalogue(workflowsScreenWords);

/** How far right of the step it follows a new step goes (the canvas lays out the rest). */
export const STEP_GAP_X = 280;

/** The step's first output nothing leaves from yet, to join a new step to (none when it has no free one). */
export function firstOpenOutput(graph: WorkflowGraph, kinds: NodeKindIndex, nodeId: string | null): { node: string; port: string } | null {
  const node = nodeId ? graph.nodes.find((n) => n.id === nodeId) : undefined;
  const kind = node ? kindOf(kinds, node) : undefined;
  if (!node || !kind) return null;
  const port = portsOf(kind, node).outputs.find((p) => !graph.edges.some((e) => e.from_node === node.id && e.from_port === p));
  return port ? { node: node.id, port } : null;
}

/** The draft while this person holds the lock: what `useWorkflowDraft` gives, and the panels' `sync`. */
export type LiveDraft = WorkflowDraftState & { sync: DraftSync };

/**
 * Holds the draft's read and save while this person holds the lock (`key`ed by the lock's session, so a new
 * session reads the draft fresh), and hands them up: the page around it keeps its tabs and runs mounted.
 */
export function DraftSession({
  workflowId,
  attempt,
  saveDelayMs,
  onWorkflow,
  onDraft,
}: {
  workflowId: string;
  attempt: number;
  saveDelayMs?: number;
  onWorkflow(workflow: Workflow, etag: string | null): void;
  onDraft(draft: LiveDraft | null): void;
}) {
  const client = useApi();
  const source = useMemo(
    () => new ApiDraftSource(client, workflowId, onWorkflow),
    // `attempt`: "Load the newest" after a stale draft starts a new source, which reads it fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, workflowId, attempt],
  );
  const draft = useWorkflowDraft(source, { saveDelayMs });
  const { flush, adopt } = draft;
  // A panel's write: the pending save goes first, and afterwards the workflow is read again (its revision
  // and ETag reach the cache through `onWorkflow`) and the saver names the new revision.
  const sync = useMemo<DraftSync>(
    () => ({
      flush,
      refresh: async () => {
        const snap = await source.load();
        adopt(snap.revision);
      },
    }),
    [flush, adopt, source],
  );
  const { status, graph, kinds, problems, error, change } = draft;
  useEffect(() => {
    onDraft({ status, graph, kinds, problems, error, change, flush, adopt, sync });
  }, [status, graph, kinds, problems, error, change, flush, adopt, sync, onDraft]);
  useEffect(() => () => onDraft(null), [onDraft]);
  return null;
}

export default function WorkflowPage({ workflowId, lockRenewMs, lockPollMs, saveDelayMs }: { workflowId: string; lockRenewMs?: number; lockPollMs?: number; saveDelayMs?: number }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const me = useMe();
  const actions = useMyActions();
  const canEdit = actions.has(WORKFLOW_EDIT);
  const panelId = `oaf-workflow-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const loaded = useQuery(workflowQuery(client, workflowId));
  const kinds = useQuery({ queryKey: NODE_KINDS_KEY, staleTime: Infinity, queryFn: () => listAllNodeKinds(client) });
  const workflow = loaded.data?.workflow;
  const store = useCallback(
    (next: Workflow, etag: string | null) => {
      queryClient.setQueryData<Loaded>(workflowKey(workflowId), (old) => ({ workflow: next, etag: etag ?? old?.etag ?? null }));
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
    },
    [queryClient, workflowId],
  );
  const lock = useWorkflowEditLock(workflowId, workflow, { etag: loaded.data?.etag ?? null, store, renewMs: lockRenewMs, pollMs: lockPollMs, canEdit });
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
  const names = useMemberNames(workflow !== undefined);
  const [draft, setDraft] = useState<LiveDraft | null>(null);
  const [attempt, setAttempt] = useState(0);

  // The panel: which tab, whether open (on a phone it starts as the sheet's peek), the Edit tab's view.
  const phone = typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches;
  const [chosenTab, setChosenTab] = useState<WorkflowTab | null>(() => tabFromUrl(window.location.search));
  const [open, setOpen] = useState(() => !phone);
  const [editView, setEditView] = useState<EditView>(EDIT_ROOT);
  const [details, setDetails] = useState<string | null>(null);
  const [listView, setListView] = useState(phone);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [menuError, setMenuError] = useState<ApiErrorBody | null>(null);
  const lastNode = useRef<string | null>(null);
  // Focus goes back to the step that opened the panel through the canvas, not the page's DOM.
  const canvasRef = useRef<CanvasHandle>(null);
  // The latest run started from Run, drawn on the canvas while Run is the tab (decision 21).
  const [trace, setTrace] = useState<RunTrace | null>(null);
  // The run drawn on the canvas: `undefined` follows the default (the address's, else Runs' latest), `null`
  // is "No run" chosen, a string is a run picked.
  const [picked, setPicked] = useState<string | null | undefined>(() => runFromUrl(window.location.search) ?? undefined);
  const recent = useRecentRuns({ workflowId });
  const [drawnRun, setDrawnRun] = useState<Run | undefined>(undefined);
  // An older version opened to be read from Versions (WF-6): drawn in place of the current graph, read-only,
  // with the step opened on it. Only a role with the Versions tab opens one.
  const [openedVersion, setOpenedVersion] = useState<number | null>(() => versionToRead(window.location.search));
  const [versionStep, setVersionStep] = useState<string | null>(null);
  const viewing = canEdit ? openedVersion : null;
  // The same read as the stage's (one request): the head names a version only once the service has it.
  const versionRead = useWorkflowVersion(workflowId, viewing);
  // The address moved by history (back, forward, a link to this page with another run or tab): read the run
  // and the tab from it again. The page's own `replaceState` does not count.
  const moves = useAddressMoves();
  const [movesSeen, setMovesSeen] = useState(moves);
  if (moves !== movesSeen) {
    setMovesSeen(moves);
    setPicked(runFromUrl(window.location.search) ?? undefined);
    setChosenTab(tabFromUrl(window.location.search));
    setOpenedVersion(versionToRead(window.location.search));
    setVersionStep(null);
  }
  const [addTestFrom, setAddTestFrom] = useState<{ runId: string; at: number } | undefined>(undefined);
  // A test of the draft started from Run and not ended yet: the publish gate says it is testing rather
  // than "Last test failed" about the one before (oaf-ui#142, A11). Its end changes the workflow's
  // `last_test`, so the workflow is read again then.
  const testing = trace !== null && trace.run.test && !isRunOver(trace.run);
  const testEnded = trace !== null && trace.run.test && isRunOver(trace.run) ? trace.run.id : null;
  // The service records the test a moment after the run ends, so the first read can still carry the test
  // before: read again, with growing waits, until `last_test` is the one that just ended (test pass, WF-1).
  const recordedTest = workflow?.last_test?.run_id ?? null;
  useEffect(() => {
    if (testEnded === null || recordedTest === testEnded) return;
    const reread = () => void queryClient.invalidateQueries({ queryKey: workflowKey(workflowId) });
    reread();
    const timers = TEST_REREAD_MS.map((ms) => window.setTimeout(reread, ms));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [testEnded, recordedTest, queryClient, workflowId]);

  // Losing the lock with changes the API has not accepted drops them: say so once the view is read-only.
  const isEditing = lock.state.kind === "editing";
  const dirty = draft !== null && draft.status !== "saved" && draft.status !== "loading";
  const [unsaved, setUnsaved] = useState(false);
  if (isEditing && unsaved !== dirty) setUnsaved(dirty);
  const [discarded, setDiscarded] = useState(false);
  // A publish the service refused for the lock (oaf-ui#55): said until the next publish step opens, also once the
  // page took the lock again by itself (the Edit tab does), so the person knows the publish did not happen.
  const [publishLock, setPublishLock] = useState<"lapsed" | "taken" | null>(null);
  const [wasEditing, setWasEditing] = useState(isEditing);
  if (wasEditing !== isEditing) {
    setWasEditing(isEditing);
    if (isEditing) setDiscarded(false);
    else if (lock.state.kind === "read_only" && unsaved) setDiscarded(true);
    if (!isEditing) setUnsaved(false);
  }
  const { lost } = lock;
  // The notice takes the focus when it appears: the step it was pressed in is gone, and with it the focus.
  const publishNotice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (publishLock !== null) publishNotice.current?.focus();
  }, [publishLock]);
  const publishLockLost = useCallback(
    (code: string, holder: string | null) => {
      const lapsed = code === "workflow.lock_not_held";
      // `lock_not_held` says nobody holds it: Edit is offered at once, with no wait for the next poll.
      lost(lapsed ? null : holder, lapsed);
      setPublishLock(lapsed ? "lapsed" : "taken");
    },
    [lost],
  );
  const draftError = draft?.error ?? null;
  useEffect(() => {
    if (draftError && LOCK_CODES.has(draftError)) lost(null);
  }, [draftError, lost]);

  const published = workflow?.state === "published";
  // Paused (proposal section 4.8): published, with every trigger of the live version switched off.
  const triggers = useQuery({ ...workflowTriggersQuery(client, workflowId), enabled: published && actions.has("trigger.read") });
  const liveTriggers = liveTriggerRows(triggers.data, workflow);
  const paused = published && liveTriggers.length > 0 && liveTriggers.every((tr) => !tr.enabled);
  const [switching, setSwitching] = useState(false);
  /** Pause or start every trigger of the live version; the workflow stays published either way. */
  const switchTriggers = async (on: boolean) => {
    if (!workflow?.published_version) return;
    setSwitching(true);
    setMenuError(null);
    try {
      const { data, error: refused } = await client.POST(on ? "/v1/workflows/{workflow_id}/triggers/start" : "/v1/workflows/{workflow_id}/triggers/stop", {
        params: { path: { workflow_id: workflowId } },
        body: { version: workflow.published_version },
      });
      if (!data) throw refused;
    } catch (thrown) {
      setMenuError(asErrorBody(thrown));
    } finally {
      setSwitching(false);
    }
    await queryClient.invalidateQueries({ queryKey: workflowTriggersKey(workflowId) });
  };
  const defaultTab: WorkflowTab = canEdit && workflow?.state === "draft" ? "edit" : "run";
  // A version being read is the Versions tab's: the panel stays on its list while it is drawn.
  const tab: WorkflowTab = viewing !== null ? "versions" : chosenTab && tabsFor(canEdit).includes(chosenTab) ? chosenTab : defaultTab;
  const setTab = (next: WorkflowTab) => {
    setChosenTab(next);
    // The address says which tab is shown, so a reload or a shared link opens the same one.
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(window.history.state, "", url);
  };
  // The run named: the one picked, else Runs' latest while Runs is the tab, else none. It is drawn only once
  // read and found to be this workflow's (`useRunCheck`): another workflow's run, or an id the service does
  // not know, draws nothing and says so, and the picker stays on "No run".
  // A new run started from Run puts a picked run away (decision 21: Run's latest run marks its path while Run is
  // the tab), as a run Chat starts does on the agent page. Only a run with a new id: Run's reads of the same run
  // as it moves leave the pick alone.
  const traceId = trace?.run.id ?? null;
  const [seenTraceId, setSeenTraceId] = useState(traceId);
  if (traceId !== seenTraceId) {
    setSeenTraceId(traceId);
    if (traceId !== null && picked !== undefined) setPicked(undefined);
  }
  useEffect(() => {
    if (traceId !== null) writeRunToUrl(null);
  }, [traceId]);
  const shownRun: string | null = picked !== undefined ? picked : tab === "runs" ? (recent.data?.[0]?.id ?? null) : null;
  const check = useRunCheck(shownRun, { kind: "workflow", id: workflowId });
  // While Runs' latest (nothing picked) is a new run still being read, the run drawn so far stays on the canvas
  // instead of the canvas going to "Reading the run…" and mounting again, which lost the zoom and the pan.
  const [lastDrawn, setLastDrawn] = useState<string | null>(null);
  if (check.state === "ok" && shownRun !== lastDrawn) setLastDrawn(shownRun);
  const holding = check.state === "pending" && picked === undefined && shownRun !== null && lastDrawn !== null;
  const drawnId = check.state === "ok" ? shownRun : holding ? lastDrawn : null;
  const pickerValue = check.state === "ok" || check.state === "pending" ? shownRun : null;
  const refusedRun = shownRun !== null && (check.state === "foreign" || check.state === "missing" || check.state === "error");
  /** Picks the run drawn (or none); from Edit, the panel moves to Runs, since a run is not edited. */
  const pickRun = (runId: string | null) => {
    // A run is drawn on the current graph, so picking one (or "No run") leaves the version being read.
    if (viewing !== null) openVersion(null);
    setPicked(runId);
    writeRunToUrl(runId);
    if (runId !== null && tab === "edit") changeTab("runs");
  };
  /**
   * Opens a version to be read in place of the current graph, or (`null`) goes back to the current version. A run
   * drawn is put away, as a new run does: one thing is drawn on the stage at a time.
   */
  function openVersion(version: number | null) {
    setOpenedVersion(version);
    setVersionStep(null);
    writeVersionToUrl(version);
    if (version === null) return;
    setPicked(undefined);
    writeRunToUrl(null);
    setTab("versions");
    // On a phone the sheet would cover the graph: the banner has the way back, and focus goes to it, since the
    // View pressed goes away with the sheet.
    if (phone) {
      setOpen(false);
      window.setTimeout(() => document.querySelector<HTMLElement>('[data-testid="version-back"]')?.focus(), 150);
    }
  }
  /**
   * Back to the current version from the header's or the banner's button. The button pressed goes away with the
   * version, so focus goes where the person can carry on: that version's View in the open panel, else the h1.
   */
  function backToCurrent() {
    const was = viewing;
    const panelShowsIt = open && tab === "versions";
    openVersion(null);
    window.setTimeout(() => {
      const view = panelShowsIt && was !== null ? document.querySelector<HTMLElement>(`[data-testid="version-view-${was}"]`) : null;
      (view ?? document.querySelector<HTMLElement>(".oaf-panel-head__title"))?.focus();
    }, 0);
  }
  /** A tab chosen in the panel: leaving Edit writes what is pending; choosing Edit puts a picked run away. */
  const changeTab = (next: WorkflowTab) => {
    // Any tab but Versions leaves the version being read: the current graph is what Run, Runs and Edit are about.
    if (next !== "versions" && viewing !== null) openVersion(null);
    setTab(next);
    if (next !== "edit") setEditView(EDIT_ROOT);
    // Leaving Edit writes what is pending (section 3.4: on leaving).
    if (next !== "edit") void live?.flush();
    if (next === "edit" && picked) {
      setPicked(undefined);
      writeRunToUrl(null);
    }
  };

  // Opening Edit takes the lock silently (decision 23): a published workflow's next version, when nobody
  // holds it. Once per visit to the tab, so a refusal is not asked again in a loop.
  const freeToTake = canEdit && lock.state.kind === "read_only" && lock.state.free === true;
  const asked = useRef(false);
  const takeLock = lock.edit;
  useEffect(() => {
    if (tab !== "edit") {
      asked.current = false;
      return;
    }
    if (freeToTake && !asked.current) {
      asked.current = true;
      void takeLock();
    }
  }, [tab, freeToTake, takeLock]);

  // The lock Publish takes outside Edit (oaf-ui#173): "taking" from the press until the lock arrives, then "held"
  // until the step is cancelled (given back) or published (given back by `useWorkflowEditLock`). Set before the
  // request, so Publish and its step stay mounted however the lock's arrival and this state are rendered. Anything
  // else that ends the edit ends it too, and so does Edit: a lock Edit holds is Edit's, never given back by Publish.
  const [publishHold, setPublishHold] = useState<"taking" | "held" | null>(null);
  if (publishHold !== null && tab === "edit") setPublishHold(null);
  else if (publishHold === "taking" && isEditing) setPublishHold("held");
  else if (publishHold === "held" && !isEditing) setPublishHold(null);
  const takeToPublish = async () => {
    setPublishHold("taking");
    const took = await takeLock();
    if (!took) setPublishHold(null);
    return took;
  };
  const giveBackAfterPublish = () => {
    if (publishHold !== "held") return;
    setPublishHold(null);
    lock.release();
  };

  // What is drawn (`Placement`: steps written with no position are laid out, display only).
  const [placement] = useState(() => new Placement());
  const live = isEditing && draft?.graph ? draft : null;
  const raw = (live ? live.graph : (workflow?.graph as unknown as WorkflowGraph | undefined)) ?? null;
  const graph = useMemo(() => (raw ? placement.draw(raw) : null), [placement, raw]);
  const problems = (live ? live.problems : ((workflow?.problems ?? []) as GraphProblem[])) as readonly GraphProblem[];
  const change = live?.change;
  // Remove step goes through at once and offers Undo (WF-10): one change from the canvas or the outline, and the
  // toast keeps what it took (Ctrl+Z or Cmd+Z presses the same Undo while the notice is on screen). Undo reads the
  // draft as it is then, through these refs, so later edits stay.
  const toast = useToast();
  const dismissToast = useDismissToast();
  const latest = useRef({ raw, change });
  useEffect(() => {
    latest.current = { raw, change };
  });
  // An Undo notice belongs to this workflow's page: it goes when the page closes or shows another workflow, so
  // its button never saves into a draft that is gone and then claims the step is back.
  const offers = useRef(new Set<number>());
  useEffect(
    () => () => {
      for (const id of offers.current) dismissToast(id);
      offers.current.clear();
    },
    [workflowId, dismissToast],
  );
  /** Focuses step `id` on the canvas once it is drawn (a few short tries); nothing in the list view. */
  const focusWhenDrawn = useCallback((id: string) => {
    const attempt = (tries: number) =>
      window.setTimeout(() => {
        if (!canvasRef.current?.focusNode(id) && tries > 1) attempt(tries - 1);
      }, 50);
    attempt(5);
  }, []);
  const offerUndo = useCallback(
    (gone: RemovedSteps) => {
      const one = gone.nodes.length === 1 ? gone.nodes[0].node.id : null;
      const id = toast({
        title: one ? t("workflowCanvas.undo.removed_one", { name: one }) : t("workflowCanvas.undo.removed_other", { count: gone.nodes.length }),
        // The shortcut is named as the composer names its own: both keys, whatever the platform.
        body: [gone.edges.length > 0 ? t("workflowCanvas.undo.removed_body") : null, t("workflowCanvas.undo.shortcut_hint")].filter(Boolean).join(" "),
        action: {
          label: t("workflowCanvas.undo.undo"),
          // Ctrl+Z or Cmd+Z presses Undo while this notice is on screen, outside text fields (the toast's rule).
          modKey: "z",
          altText: one ? t("workflowCanvas.undo.undo_named", { name: one }) : t("workflowCanvas.undo.undo_many", { count: gone.nodes.length }),
          onPress: () => {
            const { raw: now, change: apply } = latest.current;
            if (!now || !apply) return toast({ title: t("workflowCanvas.undo.closed"), tone: "danger" });
            const back = restoreSteps(now, gone);
            if (!back.ok) return toast({ title: t("workflowCanvas.undo.taken", { names: back.taken.join(", ") }), tone: "danger" });
            apply(back.graph);
            toast({ title: one ? t("workflowCanvas.undo.restored_one", { name: one }) : t("workflowCanvas.undo.restored_other", { count: gone.nodes.length }) });
            // Focus goes to the step that came back (one step; on the canvas), once it is drawn again.
            if (one) focusWhenDrawn(one);
          },
        },
      });
      offers.current.add(id);
    },
    [toast, t, focusWhenDrawn],
  );
  const onChange = useMemo(
    () =>
      change && graph && raw
        ? (next: WorkflowGraph) => {
            const edited = undisplay(next, graph, raw);
            change(edited);
            const gone = removedSteps(raw, edited);
            if (gone) offerUndo(gone);
          }
        : undefined,
    [change, graph, raw, offerUndo],
  );
  const editable = live !== null;

  const openTarget = (target: CanvasTarget) => {
    if (target.type === "node") lastNode.current = target.id;
    if (canEdit) {
      changeTab("edit");
      setEditView(target.type === "node" ? { kind: "node", id: target.id } : { kind: "edge", index: target.index });
    } else if (target.type === "node") {
      setTab("run");
      setDetails(target.id);
    }
    setOpen(true);
  };

  /**
   * Enter or Space on a step or connection of the canvas opens it, as a click does (test pass, WF-3): the
   * canvas selects it on those keys but tells the page nothing. Focus then goes into the panel, whose close
   * returns it to the step.
   */
  const openFromKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const el = e.target as HTMLElement;
    let target: CanvasTarget | null = null;
    if (el.classList.contains("react-flow__node") && el.dataset.id) target = { type: "node", id: el.dataset.id };
    else if (editable && el.classList.contains("react-flow__edge")) {
      const index = Number((el.dataset.id ?? "").split(":")[0]);
      if (Number.isInteger(index)) target = { type: "edge", index };
    }
    if (!target) return;
    e.preventDefault();
    openTarget(target);
    const opened = ["edit-step", "edit-connection", "node-panel"].map((id) => `#${panelId} [data-testid="${id}"] :is(button, input, select, textarea)`).join(", ");
    window.setTimeout(() => document.querySelector<HTMLElement>(opened)?.focus(), 150);
  };

  /**
   * Adds a step and opens it in Edit (decision 22): after `from` (the "+" on an output), else after the
   * selected step, else at the end; joined to that step's output when the kinds allow it.
   */
  const add = (kind: NodeKind, from?: { node: string; port: string }) => {
    if (!live?.graph) return;
    const index = indexKinds(live.kinds.length ? live.kinds : (kinds.data ?? []));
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
  // Add step while nobody holds the lock yet: open Edit (which takes it silently), and add once the draft is here.
  const pendingAdd = useRef<NodeKind | null>(null);
  const addOrTake = (kind: NodeKind) => {
    if (live) add(kind);
    else {
      pendingAdd.current = kind;
      changeTab("edit");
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

  // Not there, or not this person's to open: one screen for both, which tells neither.
  if (loaded.isError && isUnavailable("workflow", loaded.error)) return <DefinitionUnavailable kind="workflow" />;
  if (loaded.isError || kinds.isError) {
    return (
      <Page width="content">
        <ApiErrorBanner
          error={asErrorBody(loaded.error ?? kinds.error)}
          onRetry={() => {
            if (loaded.isError) void loaded.refetch();
            if (kinds.isError) void kinds.refetch();
          }}
        />
      </Page>
    );
  }
  // Loading A: nothing for 300 ms, then the bar, "Loading the workflow" and the shape of its head and canvas.
  if (!workflow || !kinds.data || !graph)
    return (
      <Page width="full">
        <Loading
          data-testid="workflow-loading"
          thing={t("workflowCanvas.loading_workflow")}
          skeleton={
            <div className="grid gap-stack-md">
              <Skeleton className="h-8 w-1/3" />
              <Skeleton className="h-4 w-1/4" />
              <Skeleton className="h-96 w-full" />
            </div>
          }
        />
      </Page>
    );

  const kindList: readonly NodeKind[] = live?.kinds.length ? live.kinds : kinds.data;
  const heldByOther = lock.state.kind === "read_only" && !lock.state.free;
  const holder = lock.state.kind === "read_only" ? lock.state.holder : null;
  const holderName = holder === null ? null : holder === me.user_id ? me.name : (names.data?.get(holder) ?? null);
  const unpublished = hasUnpublishedChanges(workflow);
  const reread = () => queryClient.invalidateQueries({ queryKey: workflowKey(workflowId) });
  const sync: DraftSync = live?.sync ?? { flush: async () => workflow.revision, refresh: reread };

  // ---- the head -------------------------------------------------------------------------------------------
  const badges = (
    <>
      {published ? (
        <Badge tone="ok" icon={CheckCircle2} data-testid="workflow-status">
          {t("workflowCanvas.badge_published", { version: workflow.published_version ?? "" })}
        </Badge>
      ) : (
        <Badge icon={FilePen} data-testid="workflow-status">
          {t("workflowCanvas.badge_draft")}
        </Badge>
      )}
      {unpublished && (
        // Warning, as the ribbon's Unpublished flag (and Paused): one tone for unpublished changes everywhere.
        <Badge tone="warning" icon={PencilLine} data-testid="unpublished-changes">
          {t("workflowCanvas.badge_unpublished")}
        </Badge>
      )}
      {/* Warning, as the ribbon's Paused flag: its triggers start nothing until started again. */}
      {paused && (
        <Badge tone="warning" icon={Pause} data-testid="paused-badge">
          {t("workflowCanvas.badge_paused")}
        </Badge>
      )}
    </>
  );
  const somethingToPublish = graph.nodes.length > 0 && (!published || unpublished || dirty);
  // Publish outside Edit (oaf-ui#173): the head offers it while nobody holds the lock, and takes the lock first.
  const canPublish = canEdit && somethingToPublish;
  const publishFree = canPublish && published && freeToTake && tab !== "edit";
  // No row at all when there is nothing to show in it (a published workflow with nothing to publish).
  const publishHere = live !== null || publishFree || (canPublish && publishHold !== null);
  const publishNode = canPublish && (
    <span className="ms-auto">
      <PublishWithTests
        workflow={workflow}
        sync={sync}
        ready
        problems={problems}
        testing={testing}
        graph={graph}
        className=""
        beforeAsk={live === null ? takeToPublish : undefined}
        onDismiss={giveBackAfterPublish}
        onLockLost={publishLockLost}
        onAsk={() => setPublishLock(null)}
      />
    </span>
  );
  let below: ReactNode = undefined;
  if (viewing !== null) {
    // An older version is being read: the head says so, with the way back, in place of the draft's save state,
    // Publish and the lock line. Those are about the current version and come back with it.
    below = (
      <>
        {!versionRead.isError && (
          <span className="text-sm font-medium text-fg" data-testid="version-header-line">
            {t("versions.header_reading", { version: viewing })}
          </span>
        )}
        {/* The draft still saves in the background while a version is read: a save that failed says so here too. */}
        {live?.status === "error" && <SaveStatus status={live.status} error={live.error} onReload={() => setAttempt((n) => n + 1)} />}
        <Button size="sm" variant="secondary" className="ms-auto" onClick={backToCurrent} data-testid="version-header-back">
          <Undo2 aria-hidden />
          {t("versions.back_to_current")}
        </Button>
      </>
    );
  } else if (publishHere) {
    // One shape for the lock taken by Edit and by Publish, so Publish stays mounted (its step open) while the
    // lock it took arrives and the draft is read.
    below = (
      <>
        {live && <SaveStatus status={live.status} error={live.error} onReload={() => setAttempt((n) => n + 1)} />}
        {live && published && !unpublished && !dirty && <span className="text-sm text-fg-muted">{t("workflowCanvas.editing_next")}</span>}
        {publishNode}
      </>
    );
  } else if (heldByOther && (canEdit || holder)) {
    below = (
      <LockLine
        data-testid="workflow-lock"
        message={t("workflowCanvas.lock_holder", { name: holderName ?? t("workflows.editor.another_member") })}
        takeOver={actions.has(WORKFLOW_LOCK_TAKEOVER) ? { label: t("workflowCanvas.take_over"), onClick: () => void takeOver(), busy: takingOver, busyLabel: t("ds.busy.taking_over") } : undefined}
      />
    );
  }

  // Outside Edit the lock is taken by choosing Edit (decision 23), so it is Edit's to keep and give back; taken here
  // directly it would be held with nothing to release it. The notice stays mounted, so the focus stays on it.
  const editAgain = () => {
    if (tab === "edit") void takeLock();
    else changeTab("edit");
    publishNotice.current?.focus();
  };
  // On every tab, in the head with Publish: the step it was said for is gone, and so may be the tab it opened on.
  const publishLockNotice = publishLock !== null && (
    <Banner
      compact
      tone="warning"
      urgent
      className="basis-full"
      ref={publishNotice}
      tabIndex={-1}
      data-testid="publish-lock-lost"
      title={t(publishLock === "lapsed" ? "workflowPage.publish.lock_lapsed" : "workflowPage.publish.lock_taken")}
      actions={
        freeToTake ? (
          <Button size="sm" variant="ghost" onClick={editAgain}>
            {t("workflowPage.publish.edit_again")}
          </Button>
        ) : undefined
      }
    >
      {isEditing ? t("workflowPage.publish.lock_again_hint") : t(publishLock === "lapsed" ? "workflowPage.publish.lock_lapsed_hint" : "workflowPage.publish.lock_taken_hint")}
    </Banner>
  );

  // Always this shape once there is anything in the row, so Publish is not mounted again (its step closed) when the
  // notice comes or goes.
  const headBelow =
    publishLockNotice || below ? (
      <>
        {publishLockNotice}
        {below}
      </>
    ) : undefined;

  const flags: RibbonFlag[] = [];
  if (!published || unpublished || dirty)
    flags.push({ id: "draft", icon: PencilLine, label: t("workflowCanvas.flag_unpublished"), description: t(published ? "workflowCanvas.flag_unpublished_long" : "workflowCanvas.flag_draft_long"), tone: "warning" });
  if (problems.length > 0)
    flags.push({ id: "problem", icon: TriangleAlert, label: t("workflowCanvas.flag_problem", { count: problems.length }), description: t("workflowCanvas.flag_problem_long"), tone: "danger" });
  if (paused) flags.push({ id: "paused", icon: Pause, label: t("workflowCanvas.flag_paused"), description: t("workflowCanvas.flag_paused_long"), tone: "warning" });

  const menu = (
    <WorkflowMenu
      workflow={workflow}
      allows={{
        share: mayShare(me, workflow.created_by),
        // Assistant and Export work on the draft, not on the version being read.
        assistant: canEdit && viewing === null && actions.has(ASSISTANT_CONVERSE),
        // Export needs the edit action, as the list's own Export does: a file carries what people typed.
        export: canEdit && viewing === null,
        // A copy is made of the current version or the draft, never of the version read: not offered while reading.
        copy: canEdit && viewing === null,
        triggers: published && liveTriggers.length > 0 && actions.has("trigger.edit") ? (paused ? "start" : "pause") : null,
        unpublish: published && actions.has(WORKFLOW_PUBLISH),
        delete: actions.has(WORKFLOW_DELETE) && !heldByOther,
      }}
      onStopped={reread}
      onTriggers={(on) => void switchTriggers(on)}
      onError={setMenuError}
    />
  );

  // ---- the tabs -------------------------------------------------------------------------------------------
  const notices = (
    <>
      {menuError && <ApiErrorMessage error={menuError} />}
      {/* Work was lost: a warning that is said at once (the lock went to somebody else; nothing broke). */}
      {discarded && <Banner tone="warning" urgent title={t("workflows.editor.changes_discarded")} />}
      {lock.state.kind === "read_only" && lock.state.error && <ApiErrorMessage error={lock.state.error} />}
      {lock.takeOverError && <ApiErrorMessage error={lock.takeOverError} />}
      {refusal && (
        <p role="alert" data-tone="danger" className="fb-enter flex items-start gap-inline-xs text-sm text-danger">
          <CircleAlert aria-hidden className="fb-pop mt-0.5 size-icon-sm shrink-0" />
          {refusal}
        </p>
      )}
    </>
  );
  const index = indexKinds(kindList);
  const detailNode = details ? graph.nodes.find((n) => n.id === details) : undefined;
  const run = (
    <RunTab
      workflow={workflow}
      graph={graph}
      kinds={kindList}
      canEdit={canEdit}
      editable={editable}
      sync={sync}
      onTrace={setTrace}
      onSaveAsTest={(runId) => {
        setAddTestFrom({ runId, at: Date.now() });
        setEditView({ kind: "section", section: "tests" });
        changeTab("edit");
      }}
      top={
        <>
          {menuError && <ApiErrorMessage error={menuError} />}
          {paused && <PausedNotice canStart={actions.has("trigger.edit")} busy={switching} onStart={() => void switchTriggers(true)} />}
          {detailNode && (
            <NodePanel node={detailNode} kind={kindOf(index, detailNode)} problems={problemsFor(problems, detailNode.id)} editable={false} onChange={() => undefined} onClose={() => setDetails(null)} />
          )}
        </>
      }
    />
  );
  const edit = (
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
      onChange={onChange}
      notices={notices}
      heldBy={heldByOther ? (holderName ?? t("workflows.editor.another_member")) : null}
      opening={canEdit && !heldByOther && !editable && (lock.state.kind === "opening" || (isEditing && !live))}
      addTestFrom={addTestFrom}
    />
  );

  // ---- the stage ------------------------------------------------------------------------------------------
  // The step open in the panel: Edit's step, or Run's read-only details of one.
  const openStep = tab === "edit" && editView.kind === "node" ? editView.id : tab === "run" ? details : null;
  // The connection open in Edit, drawn as selected whichever way it was opened (oaf-ui#380).
  const openEdge = tab === "edit" && editView.kind === "edge" ? editView.index : null;
  const triggerStates = published ? triggerStatesByNode(liveTriggers) : undefined;
  // "No run (design)" draws no run at all, Run's own latest included (as "No run" on the agent page).
  const traceShown = tab === "run" && trace && picked !== null ? traceStates(graph, trace) : undefined;
  // A step that run never reached, once it is over, reads "Not reached" (oaf-ui#175), as on the run page.
  const unreached = traceShown && trace ? notReached(traceShown, isRunOver(trace.run)) : undefined;
  const shared = {
    graph,
    kinds: kindList,
    mode: editable ? ("edit" as const) : ("readonly" as const),
    onChange: editable ? onChange : undefined,
    problems,
    onOpen: openTarget,
    label: workflow.name,
    // Run's latest run marks its path on the canvas while Run is the tab.
    states: traceShown,
    nodeComponent: StepWithAdd,
    // A trigger's Paused or Stopped, in the node and on its outline row alike; an off trigger starts nothing.
    nodeMeta: StepMeta,
    unused: offTriggers(triggerStates),
  };
  // Around both views: the step's meta reads the triggers from it in the outline too (oaf-ui#134).
  // A run named that is not drawn: another workflow's, unknown, or not readable. One line, above the graph.
  const runNotice =
    refusedRun ? (
      <div className="oaf-wf-page__runline" role="status" data-testid="canvas-run-refused" data-reason={check.state}>
        {check.state === "foreign" && (
          <>
            <span>{t("workflowCanvas.run_picker.other_workflow")}</span>
            <Link href={`/runs/${encodeURIComponent(shownRun)}`} className="text-accent underline underline-offset-4">
              {t("workflowCanvas.run_picker.open_run")}
            </Link>
          </>
        )}
        {check.state === "missing" && <span>{t("workflowCanvas.run_picker.not_found")}</span>}
        {check.state === "error" && <ApiErrorMessage error={asErrorBody(check.error)} />}
      </div>
    ) : null;
  const stage = viewing !== null ? (
    <OlderVersionStage
      workflow={workflow}
      version={viewing}
      kinds={kindList}
      listView={listView}
      canvasRef={canvasRef}
      selected={open ? versionStep : null}
      onOpenStep={(id) => {
        setVersionStep(id);
        setOpen(true);
      }}
      onBack={backToCurrent}
    />
  ) : drawnId ? (
    <RunOverlay key={drawnId} runId={drawnId} workflow={workflow} kinds={kindList} listView={listView} canvasRef={canvasRef} onRun={setDrawnRun} />
  ) : check.state === "pending" ? (
    <p className="oaf-wf-page__list text-sm text-fg-muted">{t("workflowCanvas.run_picker.reading")}</p>
  ) : (
    <AddAfterContext.Provider value={{ editable, graph, kinds: kindList, onAddAfter: add, triggers: triggerStates, paused, notReached: unreached }}>
      {runNotice}
      {listView ? (
        <div className="oaf-wf-page__list">
          {/* "Not reached" is the step's meta here; the outline's own badge would say "Waiting". */}
          <CanvasOutline {...shared} states={traceShown && unreached?.size ? Object.fromEntries(Object.entries(traceShown).filter(([id]) => !unreached.has(id))) : traceShown} />
        </div>
      ) : (
        <div className="oaf-wf-page__canvas" onKeyDown={openFromKey}>
          {/* One click opens a step (as the agent page does; the canvas sends no click after a drag), and the
              step open in the panel stays selected. A connection opens on one click while editing. */}
          <Canvas
            {...shared}
            onNodeClick={(id) => openTarget({ type: "node", id })}
            onEdgeClick={editable ? (index) => openTarget({ type: "edge", index }) : undefined}
            selected={open ? openStep : null}
            selectedEdge={open ? openEdge : null}
            ref={canvasRef}
            startReadable
            attend={traceShown !== undefined}
            attendKey={traceShown && trace ? trace.run.id : undefined}
          />
          {graph.nodes.length === 0 && <EmptyCanvas kinds={kindList} onAdd={editable ? add : undefined} />}
        </div>
      )}
    </AddAfterContext.Provider>
  );
  const drawn = drawnId !== null && drawnRun?.id === drawnId ? drawnRun : undefined;
  // With no run picked, the picker names Run's own latest run while it marks the canvas (as the agent page names
  // Chat's), so "No run" is a change the picker can make, and it puts those marks away too.
  const runTabShown = pickerValue === null && traceShown && trace ? trace.run : undefined;
  const tools = (
    <>
      <RunPicker
        className="oaf-wf-page__picker"
        runs={pickerItems(recent.data, drawn ?? runTabShown)}
        value={pickerValue ?? runTabShown?.id ?? null}
        // A refused run is named: "No run" puts the notice away.
        refused={refusedRun}
        onChange={pickRun}
        onAllRuns={() => {
          changeTab("runs");
          setOpen(true);
        }}
        labels={runPickerLabels(t, "workflowCanvas.run_picker")}
        loading={recent.isPending}
      />
      {/* A run is drawn instead of the graph being edited: Add step comes back with "No run". */}
      {canEdit && !heldByOther && pickerValue === null && viewing === null && <AddStepMenu kinds={kindList} onAdd={addOrTake} disabled={!editable && !freeToTake} />}
      <label className="flex min-h-target cursor-pointer items-center gap-2 text-sm text-fg">
        <input type="checkbox" role="switch" className="size-4 accent-accent" checked={listView} onChange={(e) => setListView(e.target.checked)} />
        {t("workflowCanvas.view_as_list")}
      </label>
    </>
  );

  return (
    <>
      {isEditing && <DraftSession key={lock.session} workflowId={workflow.id} attempt={attempt} saveDelayMs={saveDelayMs} onWorkflow={store} onDraft={setDraft} />}
      <WorkflowCanvasPage
        id={panelId}
        name={workflow.name}
        canEdit={canEdit}
        tab={tab}
        onTabChange={changeTab}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setDetails(null);
        }}
        badges={badges}
        menu={menu}
        below={headBelow}
        flags={flags}
        run={run}
        edit={edit}
        runs={
          <div className="oaf-wf-bare">
            <WorkflowRunsTab workflow={workflow} shownRun={drawnId} onShow={pickRun} />
          </div>
        }
        versions={
          <div className="oaf-wf-bare grid gap-4">
            {viewing !== null && <OlderVersionPanel workflow={workflow} version={viewing} kinds={kindList} step={versionStep} onCloseStep={() => setVersionStep(null)} />}
            <WorkflowVersions workflow={workflow} list viewing={viewing} onView={openVersion} />
          </div>
        }
        stage={stage}
        tools={tools}
        returnFocus={() => (lastNode.current ? (canvasRef.current?.focusNode(lastNode.current) ?? null) : null)}
      />
    </>
  );
}
