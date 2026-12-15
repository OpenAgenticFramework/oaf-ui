// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow builder** (Phase 4 Task 8c; design 7.3 and 7.4): the assistant builds a workflow
 * from a description while the person watches, in the same three panes as the agent builder.
 *
 * - `/workflows/build` asks for the workflow in a sentence, opens a `build_workflow` conversation and
 *   sends that sentence as its first message.
 * - `/workflows/build/<conversation>` is the split view (`SplitPanes`): the conversation on the left
 *   (`AssistantChat`, unchanged), the live log next to it (`BuilderLog`: one line per API call the
 *   assistant's run made, read from its events), and the workflow in the right half — the workflow
 *   editor itself, embedded, so every step stays editable by hand.
 * - **Which workflow.** The conversation's `target_id` when it has one (`change_workflow`); for a new
 *   build, the workflow the assistant's `createWorkflow` change names in the undo log.
 * - **The assistant's changes appear as it makes them.** Each new log line asks the embedded editor
 *   to read the draft again (it waits while a hand edit is unsaved), and the canvas lays out the
 *   assistant's new nodes with dagre, animated in (`Placement`; motion off under reduced motion).
 * - **Hand edits reach the assistant** because they are saved to the draft, and each of its turns
 *   re-reads the workflow first (M15 rule 4). Both write as this person, so neither locks the other out.
 * - **Test and publish wait for a person.** The run's open requests are shown above the canvas with
 *   the platform-rendered diff (`ApprovalCard`); nothing runs or publishes until one is approved.
 *   They are read with the agent builder's hook (`useRunPendingActions`), so a request shows as the
 *   run makes it, without a reload.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Workflow as WorkflowIcon } from "lucide-react";
import { Suspense, useEffect, useMemo, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { usePolledRun } from "../../api/poll";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { ReadErrorBoundary } from "../../ds/patterns/ErrorBoundary";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { BuilderModelLine } from "./BuilderModelLine";
import { SplitPanes } from "../../ds/patterns/SplitPanes";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { useT } from "../../i18n";
import { Link, navigate } from "../../shell/router";
import WorkflowEditor, { workflowQuery, type EditorEmbedding } from "../m08/WorkflowEditor";
import { revisionTag, testGateOf, WORKFLOW_EDIT, workflowKey } from "../m08/workflows";
import { connectionKindOf } from "../m09/connectionForm";
import { PENDING_KEY, type PendingAction } from "../m09/PendingActions";
import { AssistantChat } from "./AssistantChat";
import { ApprovalCard } from "./ApprovalCard";
import InlineConnectionSetup from "./InlineConnectionSetup";
import { BuilderLog, logLinesOf, showBuilderLog, type Change } from "./BuilderLog";
import { modelFailureOf } from "./modelFailure";
import { useRunPendingActions } from "./runPendingActions";
import { ASSISTANT_CONVERSE, BUILD_WORKFLOW_PATH, approvalRulesOf, rememberUnstored, turnsKey, type Conversation } from "./assistant";
import { Placement } from "./placement";
import { ActWithoutAskingBanner } from "./actWithoutAsking";
import { BuildWithoutAskingStart, BuildWithoutAskingSwitch, switchOnBeforeFirstMessage } from "./buildWithoutAsking";
import { BusyPanel, useBusyState } from "./BusyPanel";
import { WaitingForYou } from "./WaitingForYou";
import { addCatalogue } from "../../i18n/lazy";
import builderWords from "../../i18n/lazy/builderWords.json";

// The builders' own words (OpenAgenticFramework#643): the log, the card and a change conversation.
addCatalogue(builderWords);

const conversationKey = (id: string) => ["assistant", "conversation", id] as const;
const changesKey = (id: string) => ["assistant", "changes", id] as const;

/** `/workflows/build`: the workflow in one sentence, then the split view. */
export function WorkflowBuildStart() {
  const t = useT();
  const client = useApi();
  const actions = useMyActions();
  const mayBuild = actions.has(WORKFLOW_EDIT) && actions.has(ASSISTANT_CONVERSE);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [withoutAsking, setWithoutAsking] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const start = async () => {
    const sentence = text.trim();
    if (sentence === "" || busy) return;
    setBusy(true);
    setError(null);
    try {
      const opened = await client.POST("/v1/assistant/conversations", { body: { mode: "build_workflow" } });
      if (!opened.data) throw opened.error;
      // The build's switch goes on before its first message, so that request already runs under it.
      if (withoutAsking) await switchOnBeforeFirstMessage(client, opened.data.id);
      const sent = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", {
        params: { path: { conversation_id: opened.data.id } },
        body: { text: sentence },
      });
      if (!sent.data) throw sent.error;
      // The chat shows it at once, though the engine stores it only when the turn ends (oaf-ui#123).
      rememberUnstored(opened.data.id, sentence, 0);
      navigate(`${BUILD_WORKFLOW_PATH}/${encodeURIComponent(opened.data.id)}`);
    } catch (thrown) {
      // What was typed stays: a refusal costs a correction, not a retype.
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page width="form">
      <PageHeader title={t("assistant.workflow_builder.start_title")} />
      <BuilderModelLine />
      <p className="text-sm text-fg-muted">{t("assistant.workflow_builder.start_body")}</p>
      {error && <ApiErrorMessage error={error} />}
      {mayBuild ? (
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <Field label={t("assistant.workflow_builder.describe")}>{(p) => <Textarea {...p} value={text} onChange={(e) => setText(e.target.value)} maxLength={20_000} />}</Field>
          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" className="w-fit" disabled={busy || text.trim() === ""}>
              <WorkflowIcon aria-hidden />
              {busy ? t("assistant.workflow_builder.starting") : t("assistant.workflow_builder.start")}
            </Button>
            <BuildWithoutAskingStart on={withoutAsking} onChange={setWithoutAsking} disabled={busy} />
          </div>
        </Form>
      ) : (
        <p className="text-sm text-fg-muted">{t("assistant.workflow_builder.not_allowed")}</p>
      )}
    </Page>
  );
}

/** `/workflows/build/<conversation>`: the split view. */
export default function WorkflowBuilder({ conversationId, pollMs, pendingPollMs, gatePollMs }: { conversationId: string; pollMs?: number; pendingPollMs?: number; gatePollMs?: number }) {
  const t = useT();
  const client = useApi();
  const conversation = useQuery({
    queryKey: conversationKey(conversationId),
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/assistant/conversations/{conversation_id}", { params: { path: { conversation_id: conversationId } } });
      if (!data) throw error;
      return data;
    },
  });
  return (
    <Page width="split">
      <Link href="/workflows" className="inline-flex w-fit items-center gap-1.5 text-sm text-accent underline-offset-4 hover:underline">
        <ArrowLeft aria-hidden className="size-4" />
        {t("workflows.editor.back")}
      </Link>
      <PageHeader title={t("assistant.workflow_builder.title")} />
      <BuilderModelLine />
      <ActWithoutAskingBanner />
      {conversation.isError ? (
        <ApiErrorMessage error={asErrorBody(conversation.error)} />
      ) : !conversation.data ? (
        <p className="text-sm text-fg-muted">{t("shell.loading")}</p>
      ) : (
        <Split key={conversation.data.id} conversation={conversation.data} pollMs={pollMs} pendingPollMs={pendingPollMs} gatePollMs={gatePollMs} />
      )}
    </Page>
  );
}

/**
 * How often the workflow is read again while a publish card about it shows "No passing test"
 * (OpenAgenticFramework#779). A test ends without moving the draft revision, so nothing else reads
 * the workflow again: the card kept the `last_test` read while the test was still running, and
 * refused Approve for a draft publish would have accepted.
 */
const GATE_POLL_MS = 3_000;

function Split({ conversation, pollMs, pendingPollMs, gatePollMs = GATE_POLL_MS }: { conversation: Conversation; pollMs?: number; pendingPollMs?: number; gatePollMs?: number }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const { events, error: runError, stopped } = usePolledRun(conversation.run_id, { intervalMs: pollMs });
  const lines = useMemo(() => logLinesOf(events), [events]);
  const approvalRules = useMemo(() => approvalRulesOf(events), [events]);
  const modelFailure = useMemo(() => modelFailureOf(events), [events]);
  const [undone, setUndone] = useState(0);
  // Undo's "Ask the assistant to change it": a message put in the chat's box, never sent for them.
  const [draft, setDraft] = useState<{ text: string; key: number } | undefined>(undefined);
  const ask = (text: string) => setDraft((d) => ({ text, key: (d?.key ?? 0) + 1 }));
  // Every new call the assistant made, and every undo, may have changed what the other panes show.
  const moved = lines.length + undone;

  const changes = useQuery({
    queryKey: [...changesKey(conversation.id), moved],
    placeholderData: (previous) => previous,
    queryFn: () => listAllChanges(client, conversation.id),
  });
  // Read again on every pending-action event and on a timer while the run is going: a tool approval
  // (`workflows.create`, publish) waits before its call, so the log does not move (oaf-ui#116).
  const pending = useRunPendingActions(conversation.run_id, { events, moved, stopped, pollMs: pendingPollMs });
  useEffect(() => {
    // The assistant also wrote into the conversation: read it again, as the chat would after a send.
    void queryClient.invalidateQueries({ queryKey: turnsKey(conversation.id) });
  }, [moved, queryClient, conversation.id]);

  const workflowId = workflowOf(conversation, changes.data ?? []);
  // The editor's own cache entry: every save updates it, so a request asked about an older draft
  // revision shows as stale the moment a hand edit lands.
  // While a publish card about it is open and the read says no passing test, it is read again on a
  // timer, so the card follows the platform once the test's result is recorded (#779).
  const publishAsked = (pending.data ?? []).some((a) => a.confirms?.operation_id === "publishWorkflow" && a.confirms.target_id === workflowId);
  const current = useQuery({
    ...workflowQuery(client, workflowId ?? ""),
    enabled: workflowId !== null,
    refetchInterval: (query) => (publishAsked && query.state.data !== undefined && testGateOf(query.state.data.workflow) !== null ? gatePollMs : false),
  }).data?.workflow;
  const isStale = (action: PendingAction) =>
    current !== undefined && action.confirms?.target_kind === "workflow" && action.confirms.target_id === current.id && action.confirms.revision !== current.revision;
  // A publish request about a draft with no passing latest test (#628): the card says so, and the
  // person may publish it themselves with a reason, under their own session.
  const publishGate = (action: PendingAction) =>
    current !== undefined && action.confirms?.operation_id === "publishWorkflow" && action.confirms.target_id === current.id ? testGateOf(current) : null;
  // Only offered while the request is about the draft on screen (not stale), so what is published is
  // the revision the person was asked about; a publish moves the revision, so the card goes stale
  // after it and offers it no more.
  const publishAnyway = async (reason: string): Promise<number | null> => {
    if (current === undefined) return null;
    const { data, error } = await client.POST("/v1/workflows/{workflow_id}/publish", {
      params: { path: { workflow_id: current.id }, header: { "if-match": revisionTag(current.revision) } },
      body: { override_failing_tests: { reason } },
    });
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: workflowKey(current.id) });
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
  const open = pending.data ?? [];
  const [placement] = useState(() => new Placement());
  // The workflow's panel is held while the assistant works on it or a request waits for the person (#624).
  const busy = useBusyState(conversation, open.length > 0);
  const embedding = useMemo<EditorEmbedding>(() => ({ reloadKey: moved, display: (graph: WorkflowGraph) => placement.draw(graph) }), [moved, placement]);

  return (
    <SplitPanes
      labels={{ chat: t("assistant.workflow_builder.pane_chat"), log: t("assistant.workflow_builder.pane_log"), main: t("assistant.workflow_builder.pane_main") }}
      waiting={{ count: open.length, label: t("builder_words.cards_waiting", { count: open.length }) }}
      chat={<AssistantChat conversation={conversation} draft={draft} onShowSteps={showBuilderLog} approvalRules={approvalRules} besideSend={<BuildWithoutAskingSwitch conversation={conversation} />} modelFailure={modelFailure} onNew={() => navigate(conversation.target_id ? `/workflows/${encodeURIComponent(conversation.target_id)}` : BUILD_WORKFLOW_PATH)} built={changes.data === undefined ? undefined : workflowId === null ? null : { kind: "workflow", id: workflowId }} waitingForYou={open.length > 0 ? <WaitingForYou actions={open} /> : undefined} />}
      log={
        <>
          {runError && <ApiErrorMessage error={runError} />}
          {changes.isError && <ApiErrorMessage error={asErrorBody(changes.error)} />}
          <BuilderLog lines={lines} changes={changes.data ?? []} onUndone={() => setUndone((n) => n + 1)} onAsk={ask} approvalRules={approvalRules} />
        </>
      }
      main={
        <>
          {pending.isError && <ApiErrorMessage error={asErrorBody(pending.error)} />}
          {open.map((action) =>
            connectionKindOf(action) !== null ? (
              <InlineConnectionSetup key={action.id} action={action} />
            ) : (
              <ApprovalCard
                key={action.id}
                action={action}
                stale={isStale(action)}
                gate={publishGate(action)}
                onPublishAnyway={isStale(action) ? undefined : publishAnyway}
                onAskAgain={askAgain}
                onAnswered={() => void queryClient.invalidateQueries({ queryKey: PENDING_KEY })}
              />
            ),
          )}
          {workflowId ? (
            <BusyPanel state={busy}>
              <ReadErrorBoundary>
                <Suspense fallback={<p className="text-sm text-fg-muted">{t("shell.loading")}</p>}>
                  <WorkflowEditor key={workflowId} workflowId={workflowId} embedding={embedding} />
                </Suspense>
              </ReadErrorBoundary>
            </BusyPanel>
          ) : (
            <p className="text-sm text-fg-muted">{t("assistant.workflow_builder.no_workflow_yet")}</p>
          )}
        </>
      }
    />
  );
}

/** The undo log's pages are at most 200 (the kernel's page bound); the cap bounds the walk. */
const CHANGES_PAGE = 200;
const MAX_CHANGE_PAGES = 50;

/**
 * Every change of a conversation, newest first, all of `listAssistantChanges`' pages: the build's
 * `createWorkflow` is its oldest change, so on a long build it is on the last page, not the first.
 * The API filters by conversation and target only, not by operation, so the walk reads them all.
 */
export async function listAllChanges(client: ReturnType<typeof useApi>, conversationId: string): Promise<Change[]> {
  const out: Change[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_CHANGE_PAGES; page++) {
    const { data, error } = await client.GET("/v1/assistant/changes", { params: { query: { conversation_id: conversationId, limit: CHANGES_PAGE, cursor } } });
    if (!data) throw error;
    out.push(...data.items);
    if (!data.next_cursor) break;
    cursor = data.next_cursor;
  }
  return out;
}

/** The workflow a conversation is about: its target, or the one its assistant created. */
export function workflowOf(conversation: Pick<Conversation, "target_id" | "mode">, changes: readonly Change[]): string | null {
  if (conversation.mode === "change_workflow" && conversation.target_id) return conversation.target_id;
  // Newest first: the oldest `createWorkflow` is the workflow this build started with.
  const created = [...changes].reverse().find((c) => c.operation_id === "createWorkflow" && c.target_kind === "workflow" && c.state !== "undone");
  return created?.target_id ?? conversation.target_id ?? null;
}
