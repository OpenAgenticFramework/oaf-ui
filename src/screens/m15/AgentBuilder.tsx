// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent builder** (Phase 3 Task 8c; redesign slice C4b, proposal v1 §3.5 and decisions 8, 15, 18,
 * 19; mockup `builder.html`): the assistant builds an agent while the person watches, on the agent page's
 * own structure (`AgentCanvasPage`): the draft's **diagram fills the view** and grows as the assistant
 * works, and **ONE right panel** beside it holds the rest.
 *
 * - **The panel's head is the page header** (`PanelHeader`): the agent's name as the h1 ("New agent" until
 *   the assistant names it), Draft or Published vN, "Needs you" while a request waits, and ⋯ (Edit by hand,
 *   Discard draft, which removes the draft and ends its conversation (`DiscardBuild`); none, no ⋯). Its second row is the save state and **Publish**, the one primary. Publish
 *   never publishes from here: it asks the assistant (a message sent through the chat), whose request comes
 *   back as an **approval card**, so publishing always waits for an approval (decision 8). While a card is
 *   up, and once the agent is published with nothing new, Publish steps aside: Approve is the one primary.
 * - **Approvals answer in one step, on the card** (decision 8, oaf-ui#128, as the workflow builder): draft
 *   changes and tests are the platform's to wave through (approval rules, act without asking); a request
 *   that does come is answered once with Approve or Reject on its card, the comment folded in it,
 *   and no second confirm dialog. A publish card lists what the agent would do outside the draft, one line
 *   per acting tool (`agentEffects`).
 * - **Tabs Assistant · Edit · Steps · History** (Alt+Shift+A / E / S / H; decisions 15 and 20: nothing here is a
 *   modal). Assistant: the last step done (its line opens **Steps**), the conversation (`AssistantChat`),
 *   the requests as cards **docked above the box** in every size (oaf-ui#134, as the workflow builder; the
 *   mockup's approval dock), with a "Waiting for you" line in the conversation; on a phone the panel is a
 *   bottom sheet whose peek says "Needs you". When the assistant is done, the **next steps**: Try it (the agent
 *   page's Chat, on the draft), Publish (through the card) and Keep building. No Run: a draft that was
 *   never published has nothing to run.
 * - **Steps** is the step history beside the diagram: `BuilderLog`, every step and the changes with their Undo
 *   and "Ask the assistant to change it" (which goes back to Assistant with the message in the box).
 * - **History** is the person's other conversations about this agent (`BuilderHistory`), each one a link.
 *   It is a tab of its own, not a part of Steps: Steps is what happened in *this* conversation, History is
 *   *which* conversations there are; one asks "what did it do", the other "where was I".
 * - **Edit** links to the agent page's Edit tab instead of embedding its sections: they are the profile's
 *   (`AgentProfile`), with its edit lock, its save and its checks, and are not exported apart from it. A
 *   node of the diagram opens Edit on that node: what it is, and the way to change it by hand.
 * - **Which agent.** The conversation's `target_id` for `change_agent`; for a build, the agent the
 *   assistant's oldest `createAgent` change names in the undo log.
 * - **A connection request pauses the build**: its setup (`InlineConnectionSetup`) stands where a card would.
 * - **A failed run is not a dead end** (OpenAgenticFramework#53): the chat keeps its box and offers Try
 *   again for the last message, both going on in a new conversation about the same agent.
 *
 * `/agents/build` (the start form) is gone: creating an agent starts in the New agent modal (C4a), which
 * sends the first message and comes here (`App.tsx` sends the old address there).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bot, CircleCheck, Ellipsis, Hand, Hammer, History, List, MessageSquare, Pencil, Rocket, Trash2, Workflow } from "lucide-react";
import { Segmented } from "../../ds/components/segmented";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { asErrorBody } from "../../api/errors";
import { hasUnpublishedChanges } from "../../api/liveVersion";
import { useLiveRun } from "../../api/poll";
import { useApi, useMe, useMyActions } from "../../api/react";
import { useAgentDirectory } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { MOBILE_QUERY, useMediaQuery } from "../../ds/components/layoutShared";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../../ds/components/menu";
import type { RibbonFlag } from "../../ds/components/ribbon";
import { PanelHeader, RightPanel, type PanelTab } from "../../ds/components/rightPanel";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Loading } from "../../ds/patterns/Loading";
import { ThinkingDots } from "../../ds/patterns/ThinkingDots";
import { Page, PageHeader, usePageTitle } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentPageWords from "../../i18n/lazy/agentPage.json";
import builderCanvasWords from "../../i18n/lazy/builderCanvas.json";
import builderWords from "../../i18n/lazy/builderWords.json";
import waitingWords from "../../i18n/lazy/waitingForYou.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { Link, navigate } from "../../shell/router";
import { AgentDiagram, nodeDomId, type OpenNode } from "../m06/AgentDiagram";
import { agentDiagram, directoryNames } from "../m06/agentDiagramModel";
import { AgentStateBadge } from "../m06/AgentsList";
import { useTools } from "../m06/catalogue";
import { draftValues } from "../m06/draft";
import { triggersKey, useAgentTriggers, useEntryPermissions } from "../m06/entryPoints";
import { AGENT_DELETE, AGENT_EDIT, profileKey } from "../m06/profile";
import { connectionKindOf } from "../m09/connectionForm";
import { PENDING_KEY, type PendingAction } from "../m09/PendingActions";
import { AssistantChat } from "./AssistantChat";
import { agentEffects } from "./agentEffects";
import { ApprovalCard } from "./ApprovalCard";
import { BuilderHistory } from "./BuilderHistory";
import { BUILDER_LOG_TITLE_ID, BuilderLog, logLinesOf, refusedApprovals, type Change } from "./BuilderLog";
import { LastStep, RequestsDock } from "./builderPanelParts";
import { BuilderModelLine } from "./BuilderModelLine";
import { discardMenuKey, discardOffer, DiscardBuild } from "./DiscardBuild";
import InlineConnectionSetup from "./InlineConnectionSetup";
import { listAllChanges } from "./builderChanges";
import { modelFailureOf } from "./modelFailure";
import { useQueuedPublish, useRunPendingActions } from "./runPendingActions";
import { approvalRulesOf, mayBuildAgent, turnsKey, useMayBuildAgent, type Conversation } from "./assistant";
import { ActWithoutAskingBanner } from "./actWithoutAsking";
import { BuildWithoutAskingSwitch } from "./buildWithoutAsking";
import { useBusyState } from "./BusyPanel";
import { AssistantWorking, AssistantWorkingMark, BuilderStateLine } from "./AssistantWorking";
import { WaitingForYou } from "./WaitingForYou";

// The builders' own words (OpenAgenticFramework#643), the agent page's (the diagram and the panel), and
// this page's: all load with the builder, not with the first page.
addCatalogue(builderWords);
addCatalogue(agentPageWords);
addCatalogue(builderCanvasWords);
addCatalogue(waitingWords);
addCatalogue(agentsScreenWords);
addCatalogue(assistantScreenWords);

export const BUILD_AGENT_PATH = "/agents/build";
const conversationKey = (id: string) => ["assistant", "conversation", id] as const;
const changesKey = (id: string) => ["assistant", "changes", id] as const;

type TabId = "assistant" | "edit" | "steps" | "history";

/** The agent page, on one of its tabs: where Try it and Edit by hand go. */
export const agentPagePath = (agentId: string, tab: "chat" | "edit") => `/agents/${encodeURIComponent(agentId)}?tab=${tab}`;

/**
 * `/agents/build/<conversation>`: the builder's canvas. **The route's gate** (oaf-ui#7): a role that may
 * not build agents with the assistant (`mayBuildAgent`, the one gate the start points share) gets the
 * refusal in words, and the conversation is never read, instead of a canvas whose write controls the
 * service would refuse one by one.
 */
export default function AgentBuilder({ conversationId, pollMs, pendingPollMs }: { conversationId: string; pollMs?: number; pendingPollMs?: number }) {
  const t = useT();
  const client = useApi();
  const mayBuild = useMayBuildAgent();
  const conversation = useQuery({
    queryKey: conversationKey(conversationId),
    enabled: mayBuild,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/assistant/conversations/{conversation_id}", { params: { path: { conversation_id: conversationId } } });
      if (!data) throw error;
      return data;
    },
  });
  if (!mayBuild || conversation.isError)
    return (
      <Page width="content">
        <div className="grid gap-stack-xs">
          <Link href="/agents" className="inline-flex w-fit items-center gap-inline-xs text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline">
            <ArrowLeft aria-hidden className="size-icon-sm" />
            {t("agents.page.back")}
          </Link>
          <PageHeader title={t("assistant.agent_builder.title")} />
        </div>
        {mayBuild ? (
          <ApiErrorMessage error={asErrorBody(conversation.error)} />
        ) : (
          <p className="text-sm text-fg-muted" data-testid="builder-not-allowed">
            {t("assistant.agent_builder.not_allowed")}
          </p>
        )}
      </Page>
    );
  if (!conversation.data) return <Loading className="p-inset-md" />;
  return <BuilderCanvas key={conversation.data.id} conversation={conversation.data} pollMs={pollMs} pendingPollMs={pendingPollMs} />;
}

function BuilderCanvas({ conversation, pollMs, pendingPollMs }: { conversation: Conversation; pollMs?: number; pendingPollMs?: number }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const me = useMe();
  const actions = useMyActions();
  const phone = useMediaQuery(MOBILE_QUERY);
  // Followed on the run's event stream, with the poll as the fallback: while a request waits for the
  // person nothing moves, and the stream says when something does.
  const { events, error: runError, stopped, transport } = useLiveRun(conversation.run_id, { intervalMs: pollMs });
  const lines = useMemo(() => logLinesOf(events), [events]);
  const approvalRules = useMemo(() => approvalRulesOf(events), [events]);
  const modelFailure = useMemo(() => modelFailureOf(events), [events]);
  const [undone, setUndone] = useState(0);
  const moved = lines.length + undone;

  const changes = useQuery({
    queryKey: [...changesKey(conversation.id), moved],
    placeholderData: (previous) => previous,
    queryFn: () => listAllChanges(client, conversation.id),
  });
  // A request shows without a reload, though no tool call completed beside it (oaf-ui#112).
  const pending = useRunPendingActions(conversation.run_id, { events, moved, stopped, streaming: transport === "stream", pollMs: pendingPollMs });
  const agentId = agentOf(conversation, changes.data ?? []);
  // The run ended (it failed, or the service stopped it): the conversation is closed by now, and the chat
  // says so with its way on (#53), however long ago the last message was.
  useEffect(() => {
    if (stopped) void queryClient.invalidateQueries({ queryKey: conversationKey(conversation.id) });
  }, [stopped, queryClient, conversation.id]);
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: turnsKey(conversation.id) });
    // A trigger the assistant added shows on the diagram with its step.
    if (agentId) void queryClient.invalidateQueries({ queryKey: triggersKey(agentId) });
  }, [moved, queryClient, conversation.id, agentId]);

  /**
   * **Publishing…** (oaf-ui#141, real-login pass A1): an approved publish runs when the assistant's run
   * takes it up, which can be minutes later. From the approval until a new version exists the panel
   * says so, offers no second Publish and reads the agent again on its own; it also ends when the
   * assistant has gone on (its log moved and it waits on nothing) without one: its log says why.
   */
  const [publishing, setPublishing] = useState<{ version: number | null; moved: number } | null>(null);
  // An approved publish not yet carried out, however it was approved (its card here, or the Needs you page).
  const refused = useMemo(() => refusedApprovals(lines), [lines]);
  const queuedPublish = useQueuedPublish(conversation.run_id, agentId, { events, moved, stopped, refused, pollMs });
  const agentRead = useQuery({
    queryKey: [...profileKey(agentId ?? ""), "builder", moved],
    enabled: agentId !== null,
    placeholderData: (previous) => previous,
    refetchInterval: publishing || queuedPublish ? pollMs : false,
    // Gone (404) is an answer, null; any other refusal is a failed read, so Discard never takes it for
    // "nothing built" (`discardOffer`).
    queryFn: async () => {
      const { data, error, response } = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agentId! } } });
      if (data) return data;
      if (response.status === 404) return null;
      throw error;
    },
  });
  const built = agentRead.data ?? null;

  // What the diagram reads besides the agent, as the agent page does: each tool's effect, the sub-agents'
  // names and the triggers.
  const tools = useTools(built !== null && built.tools.length > 0);
  const directory = useAgentDirectory(client, built !== null).data;
  const entry = useEntryPermissions();
  const triggers = useAgentTriggers(agentId ?? "", entry.read && built !== null);
  const diagram = built
    ? agentDiagram(
        {
          agent: built,
          values: draftValues(built),
          triggers: triggers.data,
          tools: tools.data,
          ...directoryNames(directory),
        },
        t,
      )
    : null;

  const isStale = (action: PendingAction) =>
    built !== null && action.confirms?.target_kind === "agent" && action.confirms.target_id === built.id && action.confirms.revision !== built.revision;
  const askAgain = async () => {
    const { error } = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", {
      params: { path: { conversation_id: conversation.id } },
      body: { text: t("assistant.agent_builder.ask_again_message") },
    });
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: turnsKey(conversation.id) });
  };
  const answered = () => void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
  const answeredCard = (action: PendingAction) => (decision?: "approve" | "reject") => {
    answered();
    if (decision === "approve" && built && action.confirms?.operation_id === "publishAgent" && action.confirms.target_id === built.id)
      setPublishing({ version: built.state === "published" ? (built.current_version ?? null) : null, moved });
  };
  // What a publish would let loose outside the draft, read from its tools (the card lists it, one per line).
  const effectsOf = (action: PendingAction) =>
    built && action.confirms?.operation_id === "publishAgent"
      ? agentEffects(built.tools, new Map((tools.data ?? []).map((x) => [x.tool_id, { name: x.name, effect: x.effect }])), t)
      : undefined;
  const noModelWarning = (action: PendingAction) => (cardLacksModel(built, action) ? t("agents.profile.no_model_warning") : undefined);

  const open = pending.data ?? [];
  const connection = open.find((a) => connectionKindOf(a) !== null);
  const requests = open.filter((a) => connectionKindOf(a) === null);
  const waiting = open.length > 0;
  // The assistant is working on a turn, or a request waits for the person (#624).
  const busy = useBusyState(conversation, waiting);
  const ended = conversation.state === "closed";
  const published = built?.state === "published";
  const unpublished = built ? hasUnpublishedChanges(built) : false;
  const maySend = conversation.user_id === me.user_id && mayBuildAgent(actions);
  if (publishing) {
    const live = built?.state === "published" ? (built.current_version ?? null) : null;
    const versionExists = live !== null && live !== publishing.version;
    const wentOn = moved > publishing.moved && !agentRead.isPlaceholderData && busy === null && !waiting;
    if (versionExists || wentOn || ended) setPublishing(null);
  }
  const isPublishing = !ended && (publishing !== null || queuedPublish);

  // The panel.
  const [tab, setTabState] = useState<TabId>("assistant");
  // Steps and History mount the first time they are shown (their reads with them), then stay.
  const [visited, setVisited] = useState<ReadonlySet<TabId>>(() => new Set(["assistant", "edit"]));
  if (!visited.has(tab)) setVisited(new Set([...visited, tab]));
  const [panelOpen, setPanelOpen] = useState(() => !window.matchMedia(MOBILE_QUERY).matches);
  const [wide, setWide] = useState(false);
  const [peek, setPeek] = useState(0);
  const [listView, setListView] = useState(phone);
  const [selected, setSelected] = useState<string | null>(null);
  const [node, setNode] = useState<OpenNode | null>(null);
  const lastNode = useRef<string | null>(null);
  const prefix = `oaf-builder-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const panelId = `${prefix}-panel`;
  const setTab = (next: string) => {
    setTabState(next as TabId);
    if (next !== "edit") {
      setSelected(null);
      setNode(null);
      lastNode.current = null;
    }
  };
  const openPanel = (next: boolean) => {
    setPanelOpen(next);
    if (!next) setSelected(null);
  };
  // A node opens Edit on itself (stable for the memoised diagram).
  const onOpenNode = useCallback((opened: OpenNode) => {
    lastNode.current = opened.id;
    setNode(opened);
    setSelected(opened.id);
    setTabState("edit");
    setPanelOpen(true);
  }, []);

  // What the page asks of the chat: a message to put in its box (Undo's "Ask the assistant"), one to send
  // (Publish), and its box to take focus (Keep building).
  const [draft, setDraft] = useState<{ text: string; key: number } | undefined>(undefined);
  const [outbox, setOutbox] = useState<{ text: string; key: number } | undefined>(undefined);
  const [stepsFocus, setStepsFocus] = useState(0);
  const [deleting, setDeleting] = useState(false);
  // The ⋯ trigger: focus goes back to it when Discard's dialog closes (its menu item is gone by then).
  const moreRef = useRef<HTMLButtonElement>(null);
  // The next steps show once the assistant has done something and stopped, with nothing waiting; Keep
  // building puts them away until the assistant does something more.
  const [kept, setKept] = useState(-1);
  const toAssistant = () => {
    setTab("assistant");
    setPanelOpen(true);
  };
  // The last-step line and the chat's "Show" open Steps, its heading focused (it reads from the top).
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
    setDraft((d) => ({ text, key: (d?.key ?? 0) + 1 }));
  };
  const publish = () => {
    toAssistant();
    setOutbox((o) => ({ text: t("builder_canvas.publish_message"), key: (o?.key ?? 0) + 1 }));
  };
  const keepBuilding = () => {
    setKept(moved);
    toAssistant();
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(`#${CSS.escape(panelId)} [data-composer] textarea`)?.focus());
  };

  // Publish asks the assistant, so it needs the box: not while a card is up (Approve is the primary
  // then), not while a turn runs, not once the agent is published with nothing new.
  const offerPublish = built !== null && maySend && !ended && !waiting && !isPublishing && (!published || unpublished);
  const done = built !== null && !ended && !waiting && !isPublishing && busy === null && lines.length > 0 && kept !== moved;

  const cards = connection ? (
    <InlineConnectionSetup key={connection.id} action={connection} onAnswered={answered} level={2} />
  ) : (
    requests.map((action) => (
      <ApprovalCard
        key={action.id}
        action={action}
        stale={isStale(action)}
        warning={noModelWarning(action)}
        onAskAgain={askAgain}
        onAnswered={answeredCard(action)}
        stickyActions
        effects={effectsOf(action)}
      />
    ))
  );
  // The requests sit above the box, in every size (proposal §3.5: "the approval over the composer"), as the
  // workflow builder's, Approve and Reject at its foot (`RequestsDock`).
  const pinned = waiting && (
    <RequestsDock ids={connection ? [connection.id] : requests.map((a) => a.id)}>{cards}</RequestsDock>
  );

  const name = built?.name ?? t("builder_canvas.new_agent");
  usePageTitle(name);
  const needsYou: RibbonFlag[] = waiting ? [{ id: "needs-you", icon: Hand, label: t("builder_canvas.needs_you"), description: t("builder_canvas.needs_you_long"), tone: "needs-you" }] : [];
  const mayEdit = actions.has(AGENT_EDIT);
  // The state and Needs you sit in one row under the name, before the save state (oaf-ui#170): stacked beside
  // the name they squeezed it to a word or two in the narrow panel. Needs you stays, as the only flag at the top
  // while the panel is open (the ribbon shows only while it is closed).
  const below = (
    <>
      <span data-testid="builder-badges" className="inline-flex flex-wrap items-center gap-inline-xs">
        {built ? <AgentStateBadge state={built.state} version={built.current_version} unpublished={unpublished} /> : <AgentStateBadge state="draft" />}
        {waiting && (
          <span data-testid="needs-you">
            <Badge tone="needs-you">{t("builder_canvas.needs_you")}</Badge>
          </span>
        )}
      </span>
      {built && <BuilderStateLine state={isPublishing ? "publishing" : busy === "working" ? "working" : "saved"} />}
      {offerPublish && (
        <div className="ms-auto">
          <Button data-testid="builder-publish" onClick={publish} disabledReason={busy === "working" ? t("builder_busy.publish_wait") : undefined} title={t("builder_canvas.publish_hint")}>
            <Rocket aria-hidden />
            {t("builder_canvas.publish")}
          </Button>
        </div>
      )}
    </>
  );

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
          draft={draft}
          onNew={() => navigate(conversation.target_id ? `/agents/${encodeURIComponent(conversation.target_id)}` : BUILD_AGENT_PATH)}
          outbox={outbox}
          onShowSteps={showSteps}
          approvalRules={approvalRules}
          besideSend={<BuildWithoutAskingSwitch conversation={conversation} />}
          modelFailure={modelFailure}
          built={changes.data === undefined ? undefined : agentId === null ? null : { kind: "agent", id: agentId }}
          // A line in the conversation, and the cards docked above the box.
          waitingForYou={waiting ? <WaitingForYou actions={connection ? [connection] : requests} /> : undefined}
          pinned={pinned || undefined}
          pinnedKey={connection ? connection.id : requests.map((a) => a.id).join(" ")}
          footer={
            isPublishing && built ? (
              <AssistantWorking gerund={false} data-testid="builder-publishing" className="rounded-md border border-transparent bg-activity-bg p-3">
                {t("ds.busy.publishing")}
                <ThinkingDots /> <span className="font-normal text-fg">{t("builder_canvas.publishing_body", { name: built.name })}</span>
              </AssistantWorking>
            ) : (
              done && <NextSteps agentId={built.id} published={published && !unpublished} onPublish={offerPublish ? publish : undefined} onKeepBuilding={keepBuilding} />
            )
          }
        />
      </div>
    </div>
  );

  const editTab = (
    <div className="grid content-start gap-4 p-4">
      <h2 className="text-base font-semibold text-fg">{t("builder_canvas.edit_title")}</h2>
      {node && diagram && <NodeDetails node={node} agentTitle={diagram.agent} agentId={built?.id ?? null} mayEdit={mayEdit} />}
      {built ? (
        <>
          <p className="text-sm text-fg-muted">{t("builder_canvas.edit_body")}</p>
          {busy === "working" && (
            <AssistantWorking gerund={false}>{t("builder_canvas.edit_working")}</AssistantWorking>
          )}
          {mayEdit && (
            <Button asChild variant="secondary" className="w-fit">
              <Link href={agentPagePath(built.id, "edit")}>
                <Pencil aria-hidden />
                {t("builder_canvas.edit_by_hand")}
              </Link>
            </Button>
          )}
        </>
      ) : (
        <p className="text-sm text-fg-muted">{t("builder_canvas.edit_nothing")}</p>
      )}
    </div>
  );

  // Steps: the whole step history beside the diagram (it was a modal; decision 20).
  const stepsTab = visited.has("steps") && (
    <div className="flex h-full min-h-0 flex-col p-4" data-testid="builder-steps">
      <BuilderLog
        lines={lines}
        changes={changes.data ?? []}
        onUndone={() => setUndone((n) => n + 1)}
        onAsk={ask}
        approvalRules={approvalRules}
        description={t("builder_canvas.steps_body")}
      />
    </div>
  );
  const historyTab = visited.has("history") && (
    <div className="p-4">
      <BuilderHistory agentId={agentId} current={conversation.id} />
    </div>
  );

  // Ordered as the agent page's (do, change, look back): Assistant · Edit · Steps · History.
  const tabs: PanelTab[] = [
    { value: "assistant", label: t("builder_canvas.tab_assistant"), icon: Bot, shortcut: "A", content: assistantTab },
    { value: "edit", label: t("builder_canvas.tab_edit"), icon: Pencil, shortcut: "E", content: editTab },
    { value: "steps", label: t("builder_canvas.tab_steps"), icon: List, shortcut: "S", content: stepsTab },
    { value: "history", label: t("builder_canvas.tab_history"), icon: History, shortcut: "H", content: historyTab },
  ];
  const tabLabel = tabs.find((x) => x.value === tab)?.label ?? tabs[0].label;

  // ⋯ holds actions only (History is a tab): nothing to offer, no ⋯.
  const offerEdit = built !== null && mayEdit;
  // Discard: a true draft goes and its conversation ends (DiscardBuild, `discardOffer`). Nothing is offered
  // until the builder knows what it builds; a published or stopped agent is never a draft here.
  const closeConversation = maySend && !ended;
  const discardTarget = discardOffer({
    kind: "agent",
    changesKnown: changes.data !== undefined,
    changesFailed: changes.isError,
    id: agentId,
    item: agentRead.data,
    readFailed: agentRead.isError,
    mayDelete: actions.has(AGENT_DELETE),
    mayClose: closeConversation,
    ended,
  });
  const menu = (offerEdit || discardTarget) && (
    <Menu modal={false}>
      <MenuTrigger asChild>
        <Button ref={moreRef} variant="ghost" size="icon" aria-label={t("agent_page.more")}>
          <Ellipsis aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        {offerEdit && (
          <MenuItem onSelect={() => navigate(agentPagePath(built.id, "edit"))}>
            <Pencil aria-hidden />
            {t("builder_canvas.edit_by_hand")}
          </MenuItem>
        )}
        {discardTarget && (
          <>
            {offerEdit && <MenuSeparator />}
            <MenuItem onSelect={() => setDeleting(true)} className="text-danger">
              <Trash2 aria-hidden />
              {t(discardMenuKey(discardTarget))}
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );

  return (
    <div className="oaf-agent-page" data-canvas-page="" data-testid="builder-canvas" data-busy={busy ?? "no"} style={{ ["--oaf-agent-peek" as string]: `${peek}px` }}>
      {/* The panel comes first: its head is the page header, so the h1 is the first heading. */}
      <RightPanel
        id={panelId}
        label={t("builder_canvas.panel")}
        tabs={tabs}
        value={tab}
        onValueChange={setTab}
        open={panelOpen}
        onOpenChange={openPanel}
        wide={wide}
        onWideChange={setWide}
        onPeekHeightChange={setPeek}
        labels={{ close: t("agent_page.close_panel"), wide: t("agent_page.wide_panel"), tabList: t("builder_canvas.views"), expand: t("agent_page.open_tab", { tab: tabLabel }) }}
        ribbon={{ flags: needsYou }}
        returnFocus={() => (lastNode.current ? document.getElementById(nodeDomId(prefix, lastNode.current)) : null)}
        header={
          <PanelHeader
            title={name}
            actions={menu || undefined}
            below={below}
          />
        }
      />
      <div className="oaf-agent-page__stage">
        {diagram ? (
          <AgentDiagram
            data={diagram}
            idPrefix={prefix}
            selected={selected}
            listView={listView}
            onOpen={onOpenNode}
            toolbar={
              <Segmented
                iconOnly
                label={t("agent_page.show_as")}
                value={listView ? "list" : "diagram"}
                onValueChange={(next) => setListView(next === "list")}
                options={[
                  { value: "diagram", label: t("agent_page.show_diagram"), icon: Workflow },
                  { value: "list", label: t("agent_page.view_as_list"), icon: List },
                ]}
              />
            }
          />
        ) : (
          <EmptyStage working={busy === "working"} />
        )}
      </div>
      {deleting && discardTarget && (
        <DiscardBuild
          target={discardTarget}
          conversationId={closeConversation ? conversation.id : null}
          onClose={() => setDeleting(false)}
          onRetry={() => {
            void changes.refetch();
            void agentRead.refetch();
          }}
          returnFocus={moreRef}
        />
      )}
    </div>
  );
}

/** Before the assistant has made the agent, the canvas says where it will appear. */
function EmptyStage({ working }: { working: boolean }) {
  const t = useT();
  return (
    <div data-testid="builder-empty" className="mx-auto grid max-w-md justify-items-center gap-stack-sm px-inset-md pt-stack-2xl text-center">
      {working ? <AssistantWorkingMark /> : <Bot aria-hidden className="size-8 text-fg-muted" />}
      <h2 className="text-lg font-semibold text-fg">{t("builder_canvas.diagram_empty_title")}</h2>
      <p className="text-sm text-fg-muted">{t("builder_canvas.diagram_empty")}</p>
    </div>
  );
}

/** A node the person opened: what it is, and the way to change it by hand. */
function NodeDetails({ node, agentTitle, agentId, mayEdit }: { node: OpenNode; agentTitle: { title: string; kind: string }; agentId: string | null; mayEdit: boolean }) {
  const t = useT();
  const title = node.facet ? node.facet.label : node.node ? node.node.title : agentTitle.title;
  const kind = node.facet ? node.facet.value : node.node ? node.node.kind : agentTitle.kind;
  return (
    <section key={node.id} aria-labelledby={`${node.id}-details`} data-testid="node-details" className="grid gap-2 rounded-md border border-border bg-surface p-3">
      <h3 id={`${node.id}-details`} ref={(el) => el?.focus()} tabIndex={-1} className="text-sm font-semibold text-fg">
        {t("agent_page.details_title")}
      </h3>
      <dl className="grid gap-1 text-sm">
        <dt className="sr-only">{t("agent_page.node_label")}</dt>
        <dd className="font-medium text-fg">{title}</dd>
        <dd className="text-fg-muted">{kind}</dd>
        {node.node?.notes.map((note) => (
          <dd key={note} className="text-fg-muted">
            {note}
          </dd>
        ))}
      </dl>
      {agentId && mayEdit && (
        <Link href={agentPagePath(agentId, "edit")} className="w-fit text-sm font-medium text-accent underline underline-offset-4">
          {t("builder_canvas.edit_node")}
        </Link>
      )}
    </section>
  );
}

/**
 * When the assistant is done: **Try it** (the agent page's Chat, which talks to the draft), **Publish**
 * (through the assistant's approval card) and **Keep building**. Never Run: a draft that was never
 * published has no version to run.
 */
function NextSteps({ agentId, published, onPublish, onKeepBuilding }: { agentId: string; published: boolean; onPublish?: () => void; onKeepBuilding(): void }) {
  const t = useT();
  return (
    <section aria-labelledby="builder-next-steps" data-testid="builder-next-steps" className="grid gap-2 rounded-md border border-border bg-surface p-3">
      <h2 id="builder-next-steps" className="inline-flex items-center gap-inline-sm text-sm font-semibold text-fg">
        <CircleCheck aria-hidden className="size-4" />
        {t("builder_canvas.done_title")}
      </h2>
      <p className="text-sm text-fg-muted">{t(published || !onPublish ? "builder_canvas.done_body_published" : "builder_canvas.done_body")}</p>
      <nav aria-label={t("builder_canvas.next_steps")} className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant="secondary">
          <Link href={agentPagePath(agentId, "chat")}>
            <MessageSquare aria-hidden />
            {t("builder_canvas.try_it")}
          </Link>
        </Button>
        {onPublish && (
          <Button size="sm" variant="secondary" onClick={onPublish}>
            <Rocket aria-hidden />
            {t("builder_canvas.publish")}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onKeepBuilding}>
          <Hammer aria-hidden />
          {t("builder_canvas.keep_building")}
        </Button>
      </nav>
    </section>
  );
}

/**
 * OpenAgenticFramework#573: a publish or test-run request for an agent with no model would be
 * refused, so its card says so before the person approves it.
 */
export function cardLacksModel(agent: { id: string; model?: unknown } | null | undefined, action: PendingAction): boolean {
  const confirms = action.confirms;
  return (
    agent != null &&
    !agent.model &&
    confirms?.target_kind === "agent" &&
    confirms.target_id === agent.id &&
    (confirms.operation_id === "publishAgent" || confirms.operation_id === "startAgentTestRun")
  );
}

/** The agent a conversation is about: its target, or the one its assistant created. */
export function agentOf(conversation: Pick<Conversation, "target_id" | "mode">, changes: readonly Change[]): string | null {
  if (conversation.mode === "change_agent" && conversation.target_id) return conversation.target_id;
  const created = [...changes].reverse().find((c) => c.operation_id === "createAgent" && c.target_kind === "agent" && c.state !== "undone");
  return created?.target_id ?? conversation.target_id ?? null;
}
