// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow editor embedded in the builder's split view** (`m15/WorkflowBuilder`, oaf-ui#28): one workflow
 * on the canvas with its outline, the node palette while editing, and a panel for the opened step or connection.
 * The workflow's own page is `WorkflowPage` (oaf-ui#114); this is only the builder's view of the same draft.
 *
 * - **One lifecycle: draft → published → its next version** (OpenAgenticFramework#597). A draft is edited while
 *   this person holds its edit lock (`useWorkflowEditLock`); every change is shown at once and saved by
 *   `useWorkflowDraft` (coalesced, `If-Match`, problems kept, P4S-22) through `ApiDraftSource`. A published
 *   workflow opens viewed, and **Edit next version** takes the lock on the draft of its next version.
 * - **Somebody else's lock** shows "<name> is editing" over a read-only canvas that follows their saves, with
 *   **Take over** for whoever `listRoles` gives `workflow.lock_takeover`. A save refused for the lock drops to
 *   that view; a stale draft (`workflow.stale_draft`) offers to load the newest revision.
 * - **A connection opens its mapping panel** (`EdgeMappingPanel`); an opened step shows its pinned samples
 *   (`SamplesPanel`); the workflow's tests, with Test run and Publish, are under the canvas (`TestsPanel`).
 *
 * Somebody else's change to the draft (the assistant's, made as this person) is read again when
 * `embedding.reloadKey` moves, but only once nothing on screen is unsaved, so a hand edit in flight is never
 * thrown away; and the canvas draws the graph through `embedding.display`, which is where the builder lays out
 * the assistant's new nodes.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FilePen, Pencil } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { asErrorBody } from "../../api/errors";
import { hasUnpublishedChanges } from "../../api/liveVersion";
import { useApi, useMe, useMyActions } from "../../api/react";
import { workflowQuery, type Loaded } from "./workflowQuery";
import { Button } from "../../ds/components/button";
import { Canvas, OutlineDisclosure, addNode, kindOf, indexKinds, problemsFor, undisplay, useWorkflowDraft } from "../../ds/canvas";
import type { CanvasTarget, GraphProblem, WorkflowGraph, WorkflowNode } from "../../ds/canvas/graph";
import type { NodeKind } from "../../ds/canvas/nodeKinds";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { EditLockBanner } from "../../ds/patterns/EditLockBanner";
import { Page } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { useMemberNames } from "../m06/catalogue";
import { LOCK_CODES, useWorkflowEditLock } from "./editLock";
import { NodePalette } from "./NodePalette";
import { NodePanel } from "./NodePanel";
import { SaveStatus } from "./SaveStatus";
import { WorkflowWebhook } from "./WorkflowWebhook";
import { EdgeMappingPanel } from "./EdgeMappingPanel";
import type { DraftSync } from "./samples";
import { SamplesPanel } from "./SamplesPanel";
import { TestsPanel } from "./TestsPanel";
import { TargetConnections } from "../m05/TargetConnections";
import { WorkflowStateBadge } from "./WorkflowList";
import { ApiDraftSource, listAllNodeKinds, NODE_KINDS_KEY, WORKFLOW_EDIT, WORKFLOW_LOCK_TAKEOVER, workflowKey, type Workflow } from "./workflows";

/** What the builder's split view hands the editor it embeds. */
export interface EditorEmbedding {
  /** Moves when the draft was changed by somebody else (the assistant): read it again. */
  reloadKey: number;
  /** The graph the canvas draws for `graph`: same nodes and edges, positions possibly placed. */
  display(graph: WorkflowGraph): WorkflowGraph;
}

export { workflowQuery, type Loaded } from "./workflowQuery";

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
  embedding: EditorEmbedding;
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
  const isEditing = lock.state.kind === "editing";
  // Read-only, the builder's reload is a fresh read of the workflow (editing, `DraftEditor` does it).
  const reloadKey = embedding.reloadKey;
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: workflowKey(workflowId) });
  }, [reloadKey, queryClient, workflowId]);
  const [wasEditing, setWasEditing] = useState(isEditing);
  if (wasEditing !== isEditing) {
    setWasEditing(isEditing);
    if (isEditing) setDiscarded(false);
    else if (lock.state.kind === "read_only" && unsaved) setDiscarded(true);
    if (!isEditing) setUnsaved(false);
  }

  if (loaded.isError || kinds.isError) {
    return (
      <Page width="full">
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
  if (!workflow || !kinds.data) return <p className="text-fg-muted">{t("shell.loading")}</p>;

  const published = workflow.state === "published";
  const editing = lock.state.kind === "editing";
  const holder = lock.state.kind === "read_only" ? lock.state.holder : null;
  const holderName = holder === null ? null : holder === me.user_id ? me.name : names.data?.get(holder);
  const unpublished = hasUnpublishedChanges(workflow);
  const offerEdit = canEdit && lock.state.kind === "read_only" && lock.state.free === true;

  return (
    <Page width="full">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 text-lg font-semibold wrap-anywhere text-fg">{workflow.name}</h2>
        {unpublished ? (
          <Badge tone="ok" icon={FilePen} data-testid="unpublished-changes">
            {t("workflows.editor.unpublished_changes")}
          </Badge>
        ) : (
          <WorkflowStateBadge state={workflow.state} />
        )}
      </div>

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

      {offerEdit && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("workflows.editor.actions")}>
          <Button onClick={() => void lock.edit()}>
            <Pencil aria-hidden />
            {t(published ? "workflows.editor.edit_next_version" : "workflows.editor.edit")}
          </Button>
        </div>
      )}

      {editing ? (
        <DraftEditor
          // A new edit session (opened, Edit, or taken over) reads the draft fresh.
          key={lock.session}
          workflow={workflow}
          opened={opened}
          setOpened={setOpened}
          saveDelayMs={saveDelayMs}
          onWorkflow={store}
          onLockLost={loseLock}
          onUnsaved={setUnsaved}
          canEdit={canEdit}
          embedding={embedding}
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
    </Page>
  );
}

/** While this person holds the lock: the draft, saved as it changes. */
function DraftEditor(props: {
  workflow: Workflow;
  opened: string | null;
  setOpened(id: string | null): void;
  saveDelayMs?: number;
  onWorkflow(workflow: Workflow, etag: string | null): void;
  onLockLost(): void;
  /** Whether the draft has changes the API has not accepted (anything but "saved"). */
  onUnsaved(dirty: boolean): void;
  canEdit: boolean;
  embedding: EditorEmbedding;
}) {
  const t = useT();
  const client = useApi();
  const { onWorkflow, onLockLost, onUnsaved } = props;
  const [attempt, setAttempt] = useState(0);
  // The builder's reload, taken only while everything on screen is saved (see below).
  const reloadKey = props.embedding.reloadKey;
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
  embedding: EditorEmbedding;
}) {
  const t = useT();
  const index = useMemo(() => indexKinds(props.kinds), [props.kinds]);
  // What is drawn: the builder lays out the assistant's new nodes (`display`). An edit starts from it, and is
  // handed on with the drawn-only positions taken back out: a save carries a position the API returned or one
  // the person set, never a layout the canvas made up for a node nobody moved.
  const { display } = props.embedding;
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
  const onAdd = props.editable ? props.onAdd : undefined;
  return (
    // The palette sits beside the canvas only where the builder's panel is wide enough for both (2xl); below
    // that it goes above, and a read-only diagram has no empty column beside it, which had left the graph a
    // thin strip at 1366px (OpenAgenticFramework#654).
    <div className="grid gap-4 2xl:grid-cols-[12rem_minmax(0,1fr)]">
      {onAdd && <NodePalette kinds={props.kinds} onAdd={onAdd} />}
      <div className={onAdd ? "grid min-w-0 content-start gap-4" : "grid min-w-0 content-start gap-4 2xl:col-span-2"}>
        <div className="relative h-[520px] rounded-lg border border-border">
          <Canvas {...shared} appear readableZoom />
        </div>
        <OutlineDisclosure {...shared} />
      </div>
      <div className="grid min-w-0 content-start 2xl:col-span-2">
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
      <div className="min-w-0 2xl:col-span-2">
        <TestsPanel
          workflow={props.workflow}
          graph={graph}
          sync={sync}
          // A published workflow's tests run and publish its next version's draft (#597).
          canRun={props.canEdit}
          canWrite={props.editable && props.canEdit}
          canPublish={props.editable && props.canEdit}
          problems={props.problems}
        />
        <div className="mt-4">
          {/* The service reads the SAVED draft, so the list is keyed on the saved graph: it is read
              again when a save changes what the steps name, never ahead of it. */}
          <TargetConnections kind="workflow" id={props.workflow.id} named={stepConnections(props.workflow.graph as unknown as WorkflowGraph)} />
        </div>
      </div>
    </div>
  );
}
