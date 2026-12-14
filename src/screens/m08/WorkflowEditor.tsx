// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow editor** (`/workflows/{id}`, Phase 4 Task 6, slice 1): one workflow on the canvas,
 * with its outline, the node palette and a panel for the opened step.
 *
 * - **One lifecycle: draft → published → its next version** (OpenAgenticFramework#597). A draft is
 *   edited while this person holds its edit lock (`useWorkflowEditLock`); every change is shown at
 *   once and saved by `useWorkflowDraft` (coalesced, `If-Match`, problems kept, P4S-22) through
 *   `ApiDraftSource`. A published workflow opens viewed, and **Edit next version** takes the lock on
 *   the draft of its next version while the live version keeps serving; publishing it makes version
 *   N+1 live. "Published, with unpublished changes" says the draft differs from the live version.
 * - **The header's action row carries every action, in every state** (#597): Edit (when the draft
 *   is not being edited by this person), Change with the assistant, Unpublish (`stopWorkflow`),
 *   Copy and Delete. The lock's status box only informs. The versions, with the live one marked
 *   and roll back, are under the canvas (`WorkflowVersions`), and then what it remembers between
 *   its runs, when it keeps anything (`WorkflowMemory`).
 * - **Somebody else's lock** shows "<name> is editing" over a read-only canvas that follows their
 *   saves (a 2–3 s poll), with **Take over** for whoever `listRoles` gives `workflow.lock_takeover`.
 *   A save refused for the lock (`workflow.locked`, `workflow.lock_not_held`) drops to that view; a
 *   stale draft (`workflow.stale_draft`) offers to load the newest revision.
 * - **What this person's role allows** (`listRoles`) decides what is offered: editing at all, Copy
 *   (`workflow.edit`), Unpublish and roll back (`workflow.publish`), Delete (`workflow.delete`), Take
 *   over. The service decides every call.
 *
 * - **A connection opens its mapping panel** (`EdgeMappingPanel`, Task 6b); an opened step shows its
 *   pinned samples (`SamplesPanel`) under its panel; the workflow's tests, and Publish with the
 *   override reason failing tests ask for, are under the canvas (`TestsPanel`).
 * - **The workflow's own settings** — allowed hosts, the error workflow, a run's time limit,
 *   summary-only runs and the variables — are under the canvas too (`WorkflowSettingsPanel`,
 *   oaf-ui#59), saved on Save through the same `sync` as the other panels' writes.
 *
 * **Embedded** (`embedding`, the builder's split view, oaf-ui#28): the same editor without the page
 * around it (no back link, no page title, no versions; of the actions, Edit only). Somebody else's change to the draft
 * — the assistant's, made as this person — is read again when `reloadKey` moves, but only once
 * nothing on screen is unsaved, so a hand edit in flight is never thrown away; and the canvas draws
 * the graph through `display`, which is where the builder lays out the assistant's new nodes.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, CircleAlert, FilePen, LoaderCircle, Pencil } from "lucide-react";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { hasUnpublishedChanges } from "../../api/liveVersion";
import { useApi, useMe, useMyActions } from "../../api/react";
import { lazyRoute } from "../../lazyRoute";
// Export this one workflow (oaf-ui#73): a link to the export screen, with the words it needs.
const ExportOne = lazyRoute(() => import("../portability/ExportOne"));
import { Button } from "../../ds/components/button";
import { Canvas, OutlineDisclosure, addNode, kindOf, indexKinds, problemsFor, undisplay, useWorkflowDraft } from "../../ds/canvas";
import type { CanvasTarget, GraphProblem, WorkflowGraph, WorkflowNode } from "../../ds/canvas/graph";
import type { NodeKind } from "../../ds/canvas/nodeKinds";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { EditLockBanner } from "../../ds/patterns/EditLockBanner";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { useMemberNames } from "../m06/catalogue";
import ChangeWithAssistantButton from "../m15/ChangeWithAssistant";
import { LOCK_CODES, useWorkflowEditLock } from "./editLock";
import { NodePalette } from "./NodePalette";
import { NodePanel } from "./NodePanel";
import { RunNow } from "./RunNow";
import { WorkflowWebhook } from "./WorkflowWebhook";
import { EdgeMappingPanel } from "./EdgeMappingPanel";
import type { DraftSync } from "./samples";
import { SamplesPanel } from "./SamplesPanel";
import { PublishWithTests, TestsPanel } from "./TestsPanel";
import { TargetConnections } from "../m05/TargetConnections";
import { WorkflowTestRun } from "./WorkflowTestRun";
import { Placement } from "../m15/placement";
import { CopyWorkflow, DeleteWorkflow, StopWorkflow } from "./WorkflowActions";
import { WorkflowMemory } from "./WorkflowMemory";
import { WorkflowSettingsPanel } from "./WorkflowSettingsPanel";
import { WorkflowTriggers } from "./WorkflowTriggers";
import { WorkflowVersions } from "./WorkflowVersions";
import { WorkflowRunsTab } from "./WorkflowRunsTab";
import { EmptyCanvas } from "./EmptyCanvas";
import { WorkflowStateBadge } from "./WorkflowList";
import {
  ApiDraftSource,
  listAllNodeKinds,
  NODE_KINDS_KEY,
  WORKFLOW_DELETE,
  WORKFLOW_EDIT,
  WORKFLOW_LOCK_TAKEOVER,
  WORKFLOW_PUBLISH,
  workflowKey,
  type Workflow,
} from "./workflows";

/** What the builder's split view hands the editor it embeds. */
export interface EditorEmbedding {
  /** Moves when the draft was changed by somebody else (the assistant): read it again. */
  reloadKey: number;
  /** The graph the canvas draws for `graph`: same nodes and edges, positions possibly placed. */
  display(graph: WorkflowGraph): WorkflowGraph;
}

export interface Loaded {
  workflow: Workflow;
  /** The ETag it came with (revision and lock): what the viewer's poll sends as `If-None-Match`. */
  etag: string | null;
}

/**
 * The editor's read of one workflow, as query options: the builder reads the same cache entry (the
 * revision a request was asked at is compared with it), which every save of the editor updates.
 */
export function workflowQuery(client: ReturnType<typeof useApi>, workflowId: string) {
  return {
    queryKey: workflowKey(workflowId),
    retry: false,
    queryFn: async (): Promise<Loaded> => {
      // Never from the browser's cache: a revalidation the service answers 304 for keeps the body
      // read before, and a test ending moves neither the revision nor the lock (#779).
      const { data, error, response } = await client.GET("/v1/workflows/{workflow_id}", { params: { path: { workflow_id: workflowId } }, cache: "no-store" });
      if (!data) throw error;
      return { workflow: data, etag: response.headers.get("etag") };
    },
  };
}

export default function WorkflowEditor({
  workflowId,
  lockRenewMs,
  lockPollMs,
  saveDelayMs,
  embedding,
}: {
  workflowId: string;
  lockRenewMs?: number;
  lockPollMs?: number;
  saveDelayMs?: number;
  embedding?: EditorEmbedding;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const me = useMe();
  const actions = useMyActions();
  const canEdit = actions.has(WORKFLOW_EDIT);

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
  const names = useMemberNames(workflow !== undefined);
  const { lost } = lock;
  const loseLock = useCallback(() => lost(null), [lost]);
  const [opened, setOpened] = useState<string | null>(null);
  // Whether the draft on screen holds changes the API has not accepted yet (a save pending, in
  // flight, or refused). Losing the lock drops them, and the person is told so before the view goes
  // read-only: the read-only canvas shows the last saved revision, not what they were looking at.
  const [unsaved, setUnsaved] = useState(false);
  const [discarded, setDiscarded] = useState(false);
  // Where the draft's Test run and Publish are drawn: the start of the page's one action row, so the
  // page has a single row of buttons rather than two (the draft editor owns their state).
  const [draftActionsSlot, setDraftActionsSlot] = useState<HTMLElement | null>(null);
  const isEditing = lock.state.kind === "editing";
  // Read-only, the builder's reload is a fresh read of the workflow (editing, `DraftEditor` does it).
  const reloadKey = embedding?.reloadKey;
  useEffect(() => {
    if (reloadKey !== undefined) void queryClient.invalidateQueries({ queryKey: workflowKey(workflowId) });
  }, [reloadKey, queryClient, workflowId]);
  const [wasEditing, setWasEditing] = useState(isEditing);
  if (wasEditing !== isEditing) {
    setWasEditing(isEditing);
    if (isEditing) setDiscarded(false);
    else if (lock.state.kind === "read_only" && unsaved) setDiscarded(true);
    if (!isEditing) setUnsaved(false);
  }

  const back = (
    <Link href="/workflows" className="inline-flex w-fit items-center gap-1.5 text-sm text-accent underline-offset-4 hover:underline">
      <ArrowLeft aria-hidden className="size-4" />
      {t("workflows.editor.back")}
    </Link>
  );
  if (loaded.isError || kinds.isError) {
    return (
      <Page>
        {!embedding && back}
        <ApiErrorMessage error={asErrorBody(loaded.error ?? kinds.error)} />
      </Page>
    );
  }
  if (!workflow || !kinds.data) return <p className="text-fg-muted">{t("shell.loading")}</p>;

  const published = workflow.state === "published";
  const editing = lock.state.kind === "editing";
  const heldByOther = lock.state.kind === "read_only" && !lock.state.free;
  const holder = lock.state.kind === "read_only" ? lock.state.holder : null;
  const holderName = holder === null ? null : holder === me.user_id ? me.name : names.data?.get(holder);
  const unpublished = hasUnpublishedChanges(workflow);
  const offerEdit = canEdit && lock.state.kind === "read_only" && lock.state.free === true;
  const stateBadge = unpublished ? (
    <span data-testid="unpublished-changes">
      <Badge tone="ok" icon={FilePen}>
        {t("workflows.editor.unpublished_changes")}
      </Badge>
    </span>
  ) : (
    <WorkflowStateBadge state={workflow.state} />
  );
  const reread = () => queryClient.invalidateQueries({ queryKey: workflowKey(workflowId) });

  return (
    <Page>
      {embedding ? (
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 text-lg font-semibold wrap-anywhere text-fg">{workflow.name}</h2>
          {stateBadge}
        </div>
      ) : (
        <>
          {back}
          <PageHeader title={workflow.name}>{stateBadge}</PageHeader>
        </>
      )}

      {lock.state.kind === "read_only" && (
        <div className="grid gap-2" data-testid="workflow-lock">
          {lock.state.free ? (
            // Information only: Edit is in the action row below (#597).
            <p role="status" className="rounded-md border border-border bg-surface px-4 py-3 text-sm">
              {t(published ? "workflows.editor.viewing_published" : "workflows.editor.lock_free")}
            </p>
          ) : canEdit || holder ? (
            <EditLockBanner
              holder={holderName ?? t("workflows.editor.another_member")}
              canTakeOver={actions.has(WORKFLOW_LOCK_TAKEOVER)}
              onTakeOver={() => void lock.takeOver()}
            />
          ) : (
            <p role="status" className="text-sm text-fg-muted">
              {t("workflows.editor.view_only")}
            </p>
          )}
          {lock.state.error && <ApiErrorMessage error={lock.state.error} />}
          {lock.takeOverError && <ApiErrorMessage error={lock.takeOverError} />}
        </div>
      )}
      {discarded && (
        <p role="alert" className="rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-fg">
          {t("workflows.editor.changes_discarded")}
        </p>
      )}
      {editing && published && (
        <p role="status" className="text-sm text-fg-muted">
          {t("workflows.editor.editing_next")}
        </p>
      )}

      {(!embedding || offerEdit) && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("workflows.editor.actions")}>
          {offerEdit && (
            <Button onClick={() => void lock.edit()}>
              <Pencil aria-hidden />
              {t(published ? "workflows.editor.edit_next_version" : "workflows.editor.edit")}
            </Button>
          )}
          {!embedding && (
            <>
              {published && <RunNow workflow={workflow} />}
              {/* One row, together, in the order a person reaches for them: the draft's Test run
                  and Publish, then changing and copying it, then Delete last. */}
              <span ref={setDraftActionsSlot} className="contents" />
              <ChangeWithAssistantButton target={{ kind: "workflow", id: workflow.id }} size="md" />
              {published && actions.has(WORKFLOW_PUBLISH) && <StopWorkflow workflow={workflow} onStopped={reread} />}
              {/* Export (oaf-ui#73), gated like the workflows list's own: a file carries the
                  variables and the tool arguments somebody typed, not only the graph. */}
              {actions.has(WORKFLOW_EDIT) && (
                <Suspense fallback={null}>
                  <ExportOne kind="workflow" id={workflow.id} />
                </Suspense>
              )}
              {canEdit && <CopyWorkflow workflow={workflow} />}
              {actions.has(WORKFLOW_DELETE) && !heldByOther && <DeleteWorkflow workflow={workflow} />}
            </>
          )}
        </div>
      )}

      {published && !editing && !embedding && <WorkflowTriggers workflow={workflow} graph={workflow.unpublished_changes === true ? null : (workflow.graph as unknown as WorkflowGraph)} />}

      {editing ? (
        <DraftEditor
          // A new edit session (opened, Edit, or taken over) reads the draft fresh.
          key={lock.session}
          workflow={workflow}
          kinds={kinds.data}
          opened={opened}
          setOpened={setOpened}
          saveDelayMs={saveDelayMs}
          onWorkflow={store}
          onLockLost={loseLock}
          onUnsaved={setUnsaved}
          canEdit={canEdit}
          embedding={embedding}
          actionsSlot={draftActionsSlot}
        />
      ) : (
        <Workspace
          workflow={workflow}
          canEdit={canEdit}
          name={workflow.name}
          graph={workflow.graph as unknown as WorkflowGraph}
          problems={workflow.problems as GraphProblem[]}
          kinds={kinds.data}
          editable={false}
          opened={opened}
          setOpened={setOpened}
          embedding={embedding}
        />
      )}
      {!embedding && <WorkflowRunsTab workflow={workflow} />}
      {!embedding && <WorkflowVersions workflow={workflow} />}
      {!embedding && <WorkflowMemory workflowId={workflow.id} />}
    </Page>
  );
}

/** While this person holds the lock: the draft, saved as it changes. */
function DraftEditor(props: {
  workflow: Workflow;
  kinds: NodeKind[];
  opened: string | null;
  setOpened(id: string | null): void;
  saveDelayMs?: number;
  onWorkflow(workflow: Workflow, etag: string | null): void;
  onLockLost(): void;
  /** Whether the draft has changes the API has not accepted (anything but "saved"). */
  onUnsaved(dirty: boolean): void;
  canEdit: boolean;
  embedding?: EditorEmbedding;
  /** The page's action row, where Test run and Publish go; nothing is drawn until it exists. */
  actionsSlot?: HTMLElement | null;
}) {
  const t = useT();
  const client = useApi();
  const { onWorkflow, onLockLost, onUnsaved } = props;
  const [attempt, setAttempt] = useState(0);
  // The builder's reload, taken only while everything on screen is saved (see below).
  const reloadKey = props.embedding?.reloadKey ?? 0;
  const [reloaded, setReloaded] = useState(reloadKey);
  const source = useMemo(
    () =>
      new ApiDraftSource(client, props.workflow.id, (w, etag) => {
        onWorkflow(w, etag);
      }),
    // `attempt`: "Load the newest" after a stale draft starts a new source, which reads it fresh.
    // `reloaded`: the same, when the builder says somebody else changed the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, props.workflow.id, attempt, reloaded],
  );
  const draft = useWorkflowDraft(source, { saveDelayMs: props.saveDelayMs });
  // Never while a hand edit is pending or in flight: reading the draft again would drop it. The
  // reload waits for the save, and the save's answer then reads as "saved".
  if (reloadKey !== reloaded && draft.status === "saved") setReloaded(reloadKey);
  const { flush, adopt } = draft;
  // A panel's write: the pending save goes first, and afterwards the workflow is read again (its
  // revision and ETag reach the cache through `onWorkflow`) and the saver names the new revision.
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
  const [refusal, setRefusal] = useState<string | null>(null);
  // A save refused for the lock: this person no longer holds it. Go read-only (the view that follows
  // whoever does), rather than keep editing a draft every save of which will be refused.
  // Effects run in order: the unsaved flag reaches the editor before the lock-loss handler runs, so
  // the notice knows a refused save was unsaved.
  const dirty = draft.status !== "saved" && draft.status !== "loading";
  useEffect(() => {
    onUnsaved(dirty);
  }, [dirty, onUnsaved]);
  useEffect(() => {
    if (draft.error && LOCK_CODES.has(draft.error)) onLockLost();
  }, [draft.error, onLockLost]);

  if (!draft.graph) return <p className="text-fg-muted">{t("shell.loading")}</p>;
  const graph = draft.graph;

  const add = (kind: NodeKind) => {
    const result = addNode(graph, kind);
    if (!result.ok) {
      setRefusal(t(`canvas.refused.${result.reason}`));
      return;
    }
    setRefusal(null);
    const added = result.graph.nodes[result.graph.nodes.length - 1];
    draft.change(result.graph);
    props.setOpened(added.id);
  };

  return (
    <>
      {/* Test and Publish sit with the page's actions, not only under the canvas (#643): at the start
          of the page's one action row. Drawn only once that row exists (one tick after mount), never
          inline first: moving them from inline into the portal would remount them and drop an open
          test-run form or publish prompt. */}
      {!props.embedding &&
        props.canEdit &&
        props.actionsSlot &&
        createPortal(
          <div className="flex flex-wrap items-center gap-2" data-testid="workflow-draft-actions">
            <WorkflowTestRun workflow={props.workflow} sync={sync} />
            <PublishWithTests workflow={props.workflow} sync={sync} ready problems={draft.problems} className="" />
          </div>,
          props.actionsSlot,
        )}
      <SaveStatus status={draft.status} error={draft.error} onReload={() => setAttempt((n) => n + 1)} />
      {refusal && (
        <p role="alert" className="text-sm text-danger">
          {refusal}
        </p>
      )}
      <Workspace
        workflow={props.workflow}
        canEdit={props.canEdit}
        sync={sync}
        name={props.workflow.name}
        graph={graph}
        problems={draft.problems}
        kinds={draft.kinds}
        editable
        onChange={draft.change}
        onAdd={add}
        opened={props.opened}
        setOpened={props.setOpened}
        embedding={props.embedding}
      />
    </>
  );
}

function SaveStatus({ status, error, onReload }: { status: string; error: string | null; onReload(): void }) {
  const t = useT();
  const { i18n } = useTranslation();
  const errorKey = error && i18n.exists(`errors.${error}`) ? `errors.${error}` : error ? error : null;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm" data-testid="save-status" data-status={status}>
      <p role="status" className="inline-flex items-center gap-1.5 text-fg-muted">
        {status === "saving" && <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />}
        {status === "saved" && <CheckCircle2 aria-hidden className="size-4" />}
        {status === "error" && <CircleAlert aria-hidden className="size-4 text-danger" />}
        {status === "error" && errorKey ? t(errorKey) : t(`workflows.editor.status_${status}`)}
      </p>
      {error === "workflow.stale_draft" && (
        <Button size="sm" variant="secondary" onClick={onReload}>
          {t("workflows.editor.load_newest")}
        </Button>
      )}
    </div>
  );
}

/** The connections a saved graph's steps name, so the workflow's secrets list follows its saves. */
function stepConnections(graph: { nodes?: { settings?: unknown }[] } | null | undefined): string[] {
  return (graph?.nodes ?? []).flatMap((n) => {
    const id = (n.settings as Record<string, unknown> | undefined)?.connection_id;
    return typeof id === "string" && id !== "" ? [id] : [];
  });
}

/** The canvas, its outline, the palette while editing, the opened step's or connection's panel, and the tests. */
function Workspace(props: {
  workflow: Workflow;
  /** `workflow.edit` from `listRoles`. */
  canEdit: boolean;
  /** While editing: the draft's flush and refresh. Read-only: the revision on screen, and a re-read. */
  sync?: DraftSync;
  name: string;
  graph: WorkflowGraph;
  problems: readonly GraphProblem[];
  kinds: readonly NodeKind[];
  editable: boolean;
  onChange?(graph: WorkflowGraph): void;
  onAdd?(kind: NodeKind): void;
  opened: string | null;
  setOpened(id: string | null): void;
  embedding?: EditorEmbedding;
}) {
  const t = useT();
  const index = useMemo(() => indexKinds(props.kinds), [props.kinds]);
  // What is drawn. An edit starts from it, and is handed on with the drawn-only positions taken
  // back out: a save carries a position the API returned or one the person set, never a layout
  // the canvas made up for a node nobody moved.
  // On the page too (#646): steps the assistant added, written with no placement of their own, are
  // laid out rather than drawn on top of each other. Display only, never saved (`Placement`).
  const [placement] = useState(() => new Placement());
  const pageDisplay = useMemo(() => (g: WorkflowGraph) => placement.draw(g), [placement]);
  const display = props.embedding?.display ?? pageDisplay;
  const graph = useMemo(() => display(props.graph), [display, props.graph]);
  const { onChange: save } = props;
  const raw = props.graph;
  const onChange = useMemo(() => (save ? (next: WorkflowGraph) => save(undisplay(next, graph, raw)) : save), [save, graph, raw]);
  const node = props.opened === null ? undefined : graph.nodes.find((n) => n.id === props.opened);
  const [edge, setEdge] = useState<number | null>(null);
  const openEdge = edge !== null && edge < graph.edges.length ? edge : null;
  const { setOpened } = props;
  const queryClient = useQueryClient();
  const sync: DraftSync = props.sync ?? {
    flush: async () => props.workflow.revision,
    refresh: () => queryClient.invalidateQueries({ queryKey: workflowKey(props.workflow.id) }),
  };
  const onOpen = (target: CanvasTarget) => {
    if (target.type === "node") {
      setEdge(null);
      setOpened(target.id);
    } else {
      setOpened(null);
      setEdge(target.index);
    }
  };
  const shared = {
    graph,
    kinds: props.kinds,
    mode: props.editable ? ("edit" as const) : ("readonly" as const),
    onChange: props.editable ? onChange : undefined,
    problems: props.problems,
    onOpen,
    label: props.name,
  };
  const changeNode = (next: WorkflowNode) => {
    if (!onChange) return;
    onChange({ ...graph, nodes: graph.nodes.map((n) => (n.id === next.id ? next : n)) });
  };
  return (
    // Embedded, the palette sits beside the canvas only where the builder's panel is wide enough for
    // both (2xl); below that it goes above, and a read-only diagram has no empty column beside it,
    // which had left the graph a thin strip at 1366px (OpenAgenticFramework#654).
    <div className={props.embedding ? "grid gap-4 2xl:grid-cols-[12rem_minmax(0,1fr)]" : "grid gap-4 lg:grid-cols-[14rem_minmax(0,1fr)_22rem]"}>
      {props.editable && props.onAdd ? <NodePalette kinds={props.kinds} onAdd={props.onAdd} /> : props.embedding ? null : <div className="hidden lg:block" />}
      <div className={props.embedding && !(props.editable && props.onAdd) ? "grid min-w-0 content-start gap-4 2xl:col-span-2" : "grid min-w-0 content-start gap-4"}>
        <div className="relative h-[520px] rounded-lg border border-border">
          <Canvas {...shared} appear={props.embedding !== undefined} readableZoom={props.embedding !== undefined} />
          {!props.embedding && graph.nodes.length === 0 && <EmptyCanvas kinds={props.kinds} onAdd={props.editable ? props.onAdd : undefined} />}
        </div>
        <OutlineDisclosure {...shared} />
      </div>
      <div className={props.embedding ? "grid min-w-0 content-start 2xl:col-span-2" : "contents"}>
        {openEdge !== null ? (
          <EdgeMappingPanel
            key={`${openEdge}:${props.editable}`}
            workflowId={props.workflow.id}
            graph={graph}
            index={openEdge}
            editable={props.editable}
            onChange={onChange}
            onClose={() => setEdge(null)}
          />
        ) : node ? (
          <div className="grid content-start gap-4">
            <NodePanel
              key={node.id}
              node={node}
              kind={kindOf(index, node)}
              problems={problemsFor(props.problems, node.id)}
              editable={props.editable}
              onChange={changeNode}
              onClose={() => props.setOpened(null)}
            />
            {props.workflow.state === "published" && node.kind.slug === "trigger.webhook" && <WorkflowWebhook key={node.id} workflowId={props.workflow.id} nodeId={node.id} />}
            <SamplesPanel workflowId={props.workflow.id} nodeId={node.id} canPin={props.canEdit} canMakeTest={props.editable && props.canEdit} sync={sync} />
          </div>
        ) : (
          <p className="text-sm text-fg-muted">{t("workflows.editor.open_hint")}</p>
        )}
      </div>
      <div className={props.embedding ? "min-w-0 2xl:col-span-2" : "lg:col-span-3"}>
        <TestsPanel
          workflow={props.workflow}
          graph={graph}
          sync={sync}
          // A published workflow's tests run and publish its next version's draft (#597).
          canRun={props.canEdit}
          canWrite={props.editable && props.canEdit}
          canPublish={props.editable && props.canEdit}
          actionsAbove={!props.embedding && props.editable && props.canEdit}
          problems={props.problems}
        />
        {/* The workflow's own settings (oaf-ui#59): on the page, not in the builder's split view. */}
        {!props.embedding && (
          <div className="mt-4">
            <WorkflowSettingsPanel workflow={props.workflow} editable={props.editable && props.canEdit} sync={sync} />
          </div>
        )}
        <div className="mt-4">
          {/* The service reads the SAVED draft, so the list is keyed on the saved graph: it is read
              again when a save changes what the steps name, never ahead of it. */}
          <TargetConnections kind="workflow" id={props.workflow.id} named={stepConnections(props.workflow.graph as unknown as WorkflowGraph)} />
        </div>
      </div>
    </div>
  );
}
