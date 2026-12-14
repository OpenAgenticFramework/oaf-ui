// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent profile** (`/agents/{id}`, phase 3 Task 3c; design 6.6 and 6.14): one agent, its
 * lifecycle, and its sections as tabs.
 *
 * - **The lifecycle: draft → published → its next version** (OpenAgenticFramework#597). The draft
 *   is edited here while this person holds its edit lock, saved against the revision it was read at
 *   (`If-Match`), and published as an immutable version. A published agent has a draft too, the
 *   draft of its next version: **Edit next version** changes it while the live version keeps
 *   serving, and publishing it makes version N+1 live. "Published, with unpublished changes" says
 *   the draft differs from the live version. A refusal is shown by its message key
 *   (`agent.referenced` with the list of what pins the agent).
 * - **The header's action row carries every action, in every state** (#597): Explain, Edit (Edit
 *   next version on a published agent), Change with the assistant, then Run, Unpublish, Copy and
 *   Delete. The lock's status box only informs: a beta tester could not find an Edit inside it.
 * - **The edit lock is visible** (`useEditLock`): taken only when the person chooses Edit (opening a
 *   draft takes nothing, so the assistant can keep writing it while the person watches, oaf-ui#112),
 *   renewed every 30 s, released on Done or close; somebody else's lock shows "<name> is editing" over a read-only view that follows their
 *   saves, with **Take over** for whoever `listRoles` gives `agent.lock_takeover`.
 * - **The tabs are a list** (`ProfileTab`), each a function of `ProfileTabProps`: Configuration,
 *   AI & Tools, Chat, Runs and Versions here; Triggers & API (oaf-ui#17) and the tests panel
 *   (oaf-ui#18) are added through `extraTabs`, and the builder's split view (oaf-ui#20) renders this
 *   component as its right pane. The knowledge section (oaf-ui#15) sits in Configuration (the
 *   `knowledge` prop replaces it), and the agent's notes and threads are the Memory tab.
 *
 * The draft's values are one set across every tab (`draft.ts`), so a save is one write whatever
 * tabs were touched, and only the fields that changed are sent.
 */
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, FilePen, Pencil, PencilLine, Save, TriangleAlert } from "lucide-react";
import { memo, Suspense, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { hasUnpublishedChanges } from "../../api/liveVersion";
import { RUN_POLL_MS } from "../../api/poll";
import { useApi, useMe, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../ds/components/tabs";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { EditLockBanner } from "../../ds/patterns/EditLockBanner";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { CopyAgent, DeleteAgent, StopAgent } from "./AgentActions";
import { RunAgent } from "./RunAgent";
import { AgentRunsTab } from "./AgentRunsTab";
import { agentKey, declaredInput, type Agent } from "./agents";
import { AgentStateBadge } from "./AgentsList";
import { AiAndToolsTab } from "./AiAndToolsTab";
import { useMemberNames, usePublishedAgents, useTools } from "./catalogue";
import { AgentCanvasPage, tabFromUrl, type PanelTabId } from "./AgentCanvasPage";
import { agentDiagram } from "./agentDiagramModel";
import { AgentMenu } from "./AgentMenu";
import { useAgentTriggers, useEntryPermissions } from "./entryPoints";
import type { RibbonFlag } from "../../ds/components/ribbon";
import { Chat, type TurnsWait } from "./Chat";
import { ConfigurationTab } from "./ConfigurationTab";
import {
  allowedHostsValid,
  childAgentsValid,
  draftChange,
  examplesValid,
  draftValues,
  fallbackValid,
  gitSettingValid,
  gitStoredMalformed,
  memoryConflict,
  minutesValid,
  spendValid,
  wholeCountValid,
  type DraftValues,
  type GitContext,
} from "./draft";
import { useEngines, useGitConnections } from "./engineGit";
import { creativityValid, maxTokensValid } from "./modelSettings";
import { useEditLock } from "./editLock";
import { AGENT_TEST } from "./agentTests";
import {
  AGENT_COPY,
  AGENT_DELETE,
  AGENT_EDIT,
  AGENT_PUBLISH,
  AGENT_RUN,
  AGENT_STOP,
  LOCK_TAKEOVER,
  profileKey,
  type ProfileTab,
  type ProfileTabProps,
  TechnicalLevelContext,
} from "./profile";
import { ExplainButton } from "../m15/ExplainPanel";
import { KnowledgeSection, knowledgeKey, type AgentKnowledge } from "./KnowledgeSection";
import { MemoryTab } from "./NotesPanel";
import { useAgentVersion } from "./agentVersion";
import { lazyRoute } from "../../lazyRoute";

// The Versions tab, with its roll back, loads when it is opened (`check:bundle-size`).
const VersionsPanel = lazyRoute(() => import("./VersionsPanel"));
const ChangeWithAssistantButton = lazyRoute(() => import("../m15/ChangeWithAssistant"));
// Test and Publish (OpenAgenticFramework#643) load with the first page that offers them.
const DraftActions = lazyRoute(() => import("./DraftActions"));
// Export this one agent (oaf-ui#73): a link to the export screen, with the words it needs.
const ExportOne = lazyRoute(() => import("../portability/ExportOne"));

// The agent page keeps every panel tab mounted (LAYOUT.md): these do not re-render with each keystroke
// in the Edit tab, since their props do not change with it.
const ChatView = memo(Chat);
const RunsView = memo(AgentRunsTab);
const VersionsView = memo(VersionsPanel);

interface Loaded {
  agent: Agent;
  /** The ETag it came with: the draft revision a write sends back as `If-Match`. */
  etag: string | null;
}

export default function AgentProfile({
  agentId,
  pollMs = RUN_POLL_MS,
  turnsWait,
  lockRenewMs,
  lockPollMs,
  extraTabs = [],
  knowledge,
  knowledgePollMs,
  liveFill,
}: {
  /**
   * The agent builder's split view (oaf-ui#20): each time `reloadKey` moves, the assistant may have
   * written the draft, so the profile reads it again — **only while nothing on screen is unsaved**,
   * so a hand edit in flight is never dropped. The fields then show they were just filled in
   * (CSS keyframes, off under reduced motion).
   */
  liveFill?: { reloadKey: number };
  agentId: string;
  pollMs?: number;
  turnsWait?: TurnsWait;
  lockRenewMs?: number;
  lockPollMs?: number;
  extraTabs?: ProfileTab[];
  knowledge?: ReactNode;
  knowledgePollMs?: number;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const me = useMe();
  // What this person's role allows (`listRoles`): a hint for hiding what can only be refused, never
  // the permission check itself — the service decides every call.
  const actions = useMyActions();
  const canTakeOver = actions.has(LOCK_TAKEOVER);
  const technicalLevel = useContext(TechnicalLevelContext);
  // `?thread=` names the conversation to open: the run page's "Ask another question" carries the
  // run's thread, so the next question continues the conversation that run belonged to.
  const [openThreadId] = useState(() => new URLSearchParams(window.location.search).get("thread"));

  // Read fresh on every open (a profile left in the cache could be minutes behind a lock), and keep
  // the agent cache the runs list and the run page share in step with it.
  const loaded = useQuery({
    queryKey: profileKey(agentId),
    retry: false,
    queryFn: async (): Promise<Loaded> => {
      const { data, error, response } = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agentId } } });
      if (!data) throw error;
      queryClient.setQueryData(agentKey(agentId), data);
      return { agent: data, etag: response.headers.get("etag") };
    },
  });
  const agent = loaded.data?.agent;
  const etag = loaded.data?.etag ?? null;
  const store = useCallback(
    (next: Agent, nextEtag: string | null) => {
      queryClient.setQueryData<Loaded>(profileKey(agentId), (old) => ({ agent: next, etag: nextEtag ?? old?.etag ?? null }));
      queryClient.setQueryData(agentKey(agentId), next);
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
    },
    [queryClient, agentId],
  );
  const reload = useCallback(async () => {
    const { data, response } = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agentId } } });
    if (data) store(data, response.headers.get("etag"));
  }, [client, agentId, store]);

  const lock = useEditLock(agentId, agent, { etag, store, renewMs: lockRenewMs, pollMs: lockPollMs });
  const editable = lock.state.kind === "editing";
  const published = agent?.state === "published";
  const version = useAgentVersion(agentId, published ? agent?.current_version : null);
  const readOnlyHolder = lock.state.kind === "read_only" ? lock.state.holder : null;
  const names = useMemberNames(agent !== undefined);

  // `session` counts edits started and ended, so a change that arrives late (a picture still uploading
  // when the edit ended) is dropped rather than brought back as an unsaved change of the next edit.
  const [held, setHeld] = useState<{ session: number; values: DraftValues | null }>({ session: 0, values: null });
  const edit = held.values;
  const dropEdit = () => setHeld((h) => ({ ...h, values: null }));
  // Losing the lock (a takeover, or the lease ran out) drops what was not saved, and says so: the
  // values belong to a lock this person no longer holds, and keeping them for later would save them
  // over whatever the new holder writes.
  const [wasEditable, setWasEditable] = useState(editable);
  const [discarded, setDiscarded] = useState(false);
  if (wasEditable !== editable) {
    setWasEditable(editable);
    setHeld((h) => ({ ...h, session: h.session + 1 }));
    if (editable) setDiscarded(false);
    else if (lock.state.kind === "read_only") {
      if (agent && edit && Object.keys(draftChange(agent, edit)).length > 0) setDiscarded(true);
      dropEdit();
    }
  }
  const reloadKey = liveFill?.reloadKey;
  const [filled, setFilled] = useState(0);
  useEffect(() => {
    if (reloadKey === undefined || reloadKey === 0 || edit !== null) return;
    void reload().then(() => setFilled((n) => n + 1));
    // `edit` is read, not watched: a save that ends a hand edit is not a reason to read again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey, reload]);
  // **These two reads sit with the other hooks, above every conditional return.** Placed lower --
  // beside the `valid` computation that uses them -- they ran after `if (!agent) return …`, so the
  // hook order changed between renders and the whole profile threw: 19 existing tests failed, none
  // of them about this feature. They are the same cached reads the control makes (react-query, same
  // keys), so the save gate judges the agent on exactly the facts the person is shown.
  const gitConnections = useGitConnections();
  const engineList = useEngines();
  // What the agent page's diagram reads besides the agent (slice C3a): the tool catalogue for each tool's
  // effect, the published agents for the sub-agents' names, the triggers, and the knowledge (under the
  // key the Edit tab's section reads and refreshes). Not in the builder.
  const canvas = !liveFill;
  const toolCatalogue = useTools(canvas && (agent?.tools.length ?? 0) > 0);
  const childAgents = usePublishedAgents(canvas && (agent?.child_agents.length ?? 0) > 0);
  const entry = useEntryPermissions();
  const triggers = useAgentTriggers(agentId, canvas && entry.read && agent !== undefined);
  const knowledgeRead = useQuery<AgentKnowledge>({
    queryKey: knowledgeKey(agentId),
    retry: false,
    queryFn: canvas
      ? async () => {
          const { data, error } = await client.GET("/v1/agents/{agent_id}/knowledge", { params: { path: { agent_id: agentId } } });
          if (!data) throw error;
          return data;
        }
      : skipToken,
  });
  const [tabRequest, setTabRequest] = useState<{ tab: PanelTabId; at: number } | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });

  const back = (
    <Link href="/agents" className="inline-flex w-fit items-center gap-1.5 text-sm text-accent underline-offset-4 hover:underline">
      <ArrowLeft aria-hidden className="size-4" />
      {t("agents.page.back")}
    </Link>
  );
  if (loaded.isError) {
    return (
      <Page>
        {back}
        <ApiErrorMessage error={asErrorBody(loaded.error)} />
      </Page>
    );
  }
  if (!agent) return <p className="text-fg-muted">{t("shell.loading")}</p>;

  // What is on screen: this person's unsaved values while they edit, the agent as it stands otherwise
  // (a read-only view follows the holder's saves, and a lost lock drops what was not saved).
  const base = draftValues(agent);
  const values = editable && edit ? edit : base;
  const setValues = (update: (v: DraftValues) => DraftValues) =>
    setHeld((h) => (h.session === held.session ? { ...h, values: update(h.values ?? base) } : h));
  const change = draftChange(agent, values);
  const dirty = Object.keys(change).length > 0;
  // `gitSettingValid` gates the save for the same reason `minutesValid` does: without it the
  // screen showed its error message and saved the invalid pair anyway, leaving oaf-api to
  // refuse it at publish -- a validator whose only caller was its own test.
  const engineHere = (engineList.data?.items ?? []).find(
    (candidate) => candidate.engine_id === agent?.engine?.engine_id && candidate.version === agent?.engine?.version,
  );
  const gitContext: GitContext = {
    eligible: gitConnections.isSuccess ? (gitConnections.data ?? []).map((c) => c.id) : null,
    engineSupportsGit: engineList.isSuccess ? !!engineHere?.supported_settings.includes("git") : null,
    storedMalformed: gitStoredMalformed(agent),
  };
  const valid =
    values.name.trim() !== "" &&
    minutesValid(values.maxRunTimeMinutes) &&
    creativityValid(values.creativity) &&
    maxTokensValid(values.maxTokens) &&
    gitSettingValid(values, gitContext) &&
    // The fields oaf-ui#58 added. Each gate is the one the control's own message reads, so a
    // message and the save can never disagree -- the fault the `git` setting had.
    wholeCountValid(values.maxSteps) &&
    wholeCountValid(values.idlePauseSeconds) &&
    spendValid(values.maxSpend) &&
    fallbackValid(values.fallback) &&
    childAgentsValid(values.childAgents) &&
    // Only a list this screen changed is judged: a host written through the API that `hostValid`
    // would refuse is named by the control and removable, and must not hold every other save on
    // the agent while nobody is editing hosts at all.
    (change.allowed_hosts === undefined || allowedHostsValid(values.allowedHosts)) &&
    !memoryConflict(values) &&
    // The Output section (#601): a field list or JSON that is not a schema yet, or an example with a
    // side left empty, is not saved.
    values.outputValid &&
    values.inputValid &&
    examplesValid(values.examples);

  const refusedForLock = (body: ApiErrorBody) => {
    const code = body.error.code;
    if (code === "agent.lock_not_held" || code === "agent.locked") {
      const holder = body.error.details?.holder;
      lock.lost(typeof holder === "string" ? holder : null);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused, response } = await client.PATCH("/v1/agents/{agent_id}", {
        params: { path: { agent_id: agentId }, header: { "if-match": etag ?? "" } },
        body: change,
      });
      if (!data) throw refused;
      store(data, response.headers.get("etag"));
      dropEdit();
    } catch (thrown) {
      const body = asErrorBody(thrown);
      refusedForLock(body);
      setError(body);
    } finally {
      setBusy(false);
    }
  };

  const heldByOther = lock.state.kind === "read_only" && !lock.state.free;
  const canEdit = actions.has(AGENT_EDIT);
  const holderName = readOnlyHolder === null ? null : readOnlyHolder === me.user_id ? me.name : names.data?.get(readOnlyHolder);
  const unpublished = hasUnpublishedChanges(agent);
  // The tabs show the live version of a published agent, except while its next version is edited or
  // differs from it: then they show the draft, which is what Edit changes and Publish makes live.
  const shownVersion = published && !editable && !unpublished ? version.data : undefined;
  const tabProps: ProfileTabProps = { agent, version: shownVersion, values, setValues, editable, technicalLevel };
  const offerEdit = canEdit && lock.state.kind === "read_only" && lock.state.free === true;
  const tabs: ProfileTab[] = [
    {
      id: "configuration",
      labelKey: "agents.profile.tab_configuration",
      render: (p) => (
        <ConfigurationTab
          {...p}
          knowledge={knowledge ?? <KnowledgeSection agent={p.agent} editable={p.editable && canEdit} onDraftChanged={reload} pollMs={knowledgePollMs} />}
        />
      ),
    },
    { id: "ai_tools", labelKey: "agents.profile.tab_ai_tools", render: (p) => <AiAndToolsTab {...p} /> },
    { id: "chat", labelKey: "agents.page.chat", render: (p) => <Chat agent={p.agent} pollMs={pollMs} openThreadId={openThreadId} turnsWait={turnsWait} /> },
    { id: "runs", labelKey: "agents.page.runs", render: (p) => <AgentRunsTab agent={p.agent} /> },
    // The notes setting in force is the live version's, whatever the draft says.
    { id: "memory", labelKey: "agents.profile.tab_memory", render: (p) => <MemoryTab agent={p.agent} version={version.data} memberNames={names.data} /> },
    {
      id: "versions",
      labelKey: "agents.profile.versions",
      render: (p) => (
        <Suspense fallback={<p className="text-sm text-fg-muted">{t("shell.loading")}</p>}>
          <VersionsPanel agent={p.agent} memberNames={names.data} onLiveChanged={reload} />
        </Suspense>
      ),
    },
    ...extraTabs,
  ];

  const noModel = !published && !agent.model && (
    // OpenAgenticFramework#573: an agent with no model cannot answer, and publish refuses it. Said
    // before the person presses Publish, not only as the refusal after it.
    <p role="status" data-testid="agent-no-model" className="inline-flex items-start gap-1.5 rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-fg">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
      {t("agents.profile.no_model_warning")}
    </p>
  );
  const discardedNotice = discarded && (
    <p role="alert" className="rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-fg">
      {t("agents.profile.changes_discarded")}
    </p>
  );
  const lockNotices = (
    <>
      {lock.state.kind === "read_only" && (
        <div className="grid gap-2" data-testid="agent-lock">
          {lock.state.free ? (
            // Information only: Edit is in the action row (#597).
            <p role="status" className="rounded-md border border-border bg-surface px-4 py-3 text-sm">
              {t(
                published
                  ? "agents.profile.viewing_published"
                  : lock.state.viewing
                    ? "agents.profile.viewing"
                    : "agents.profile.lock_free",
              )}
            </p>
          ) : (
            <EditLockBanner
              holder={holderName ?? t("agents.profile.another_member")}
              canTakeOver={canTakeOver}
              onTakeOver={() => void lock.takeOver()}
            />
          )}
          {lock.state.error && <ApiErrorMessage error={lock.state.error} />}
          {lock.takeOverError && <ApiErrorMessage error={lock.takeOverError} />}
        </div>
      )}
      {editable && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" data-testid="agent-lock" className="flex-1 text-sm text-fg-muted">
            {t("agents.profile.you_are_editing")}
          </p>
          {/* Done gives the draft back; with unsaved changes, save first so nothing is dropped. */}
          <Button size="sm" variant="secondary" onClick={() => lock.release()} disabled={busy || dirty}>
            <Check aria-hidden />
            {t("agents.profile.done_editing")}
          </Button>
        </div>
      )}
    </>
  );
  const editButton = offerEdit && (
    <Button size="sm" variant="secondary" onClick={() => void lock.edit()}>
      <Pencil aria-hidden />
      {t(published ? "agents.profile.edit_next_version" : "agents.profile.edit")}
    </Button>
  );
  const saveButton = (
    <Button size={canvas ? "sm" : undefined} variant={canvas ? "secondary" : undefined} onClick={() => void save()} disabled={busy || !dirty || !valid}>
      <Save aria-hidden />
      {t("agents.profile.save")}
    </Button>
  );
  // Test and Publish (#643): a draft, or a next version that differs from the live one; while this
  // person edits, Publish publishes what they saved. Publish over failing tests asks for a reason
  // (oaf-api#491). Publishing never needs a test run first.
  const draftShown = editable || ((!published || unpublished) && !heldByOther);
  const canPublish = editable || (offerEdit && actions.has(AGENT_PUBLISH));
  const onPublished = async () => {
    dropEdit();
    // A publish ends the edit, the next version's as a first one's: the lock is given back.
    if (editable) lock.release();
    await reload();
    // After a publish the agent goes back to its conversation (proposal v1 section 3.3).
    if (!liveFill) setTabRequest({ tab: "chat", at: Date.now() });
  };
  const draftActions = (test: boolean, publish: boolean, primary = false) =>
    draftShown &&
    (test || publish) && (
      <Suspense fallback={null}>
        <DraftActions
          agent={agent}
          canTest={test}
          canPublish={publish}
          holding={editable}
          dirty={editable && dirty}
          primary={primary}
          onPublished={onPublished}
          onLockRefused={refusedForLock}
        />
      </Suspense>
    );
  const runButton = published && agent.current_version != null && actions.has(AGENT_RUN) && (
    <RunAgent
      agent={agent}
      version={agent.current_version}
      // The version that runs decides what it asks for: the button waits for it, and stays off
      // if it cannot be read, rather than guessing from the draft.
      ready={version.isSuccess}
      inputSchema={version.isSuccess ? declaredInput(version.data.definition) : null}
    />
  );

  if (!liveFill) {
    const sections = tabs.filter((tab) => !["chat", "runs", "versions"].includes(tab.id));
    const diagram = agentDiagram(
      {
        agent,
        // Without unpublished changes the draft is the live version, so the draft's values are what runs.
        values,
        triggers: triggers.data,
        tools: toolCatalogue.data,
        knowledge: knowledgeRead.data,
        agentNames: new Map((childAgents.data ?? []).map((a) => [a.id, a.name])),
      },
      t,
    );
    const flags: RibbonFlag[] = [];
    if (!published || unpublished)
      flags.push({ id: "draft", icon: PencilLine, label: t("agent_page.flag_unpublished"), description: t(published ? "agent_page.flag_unpublished_long" : "agent_page.flag_draft_long"), tone: "warning" });
    if (!published && !agent.model) flags.push({ id: "problem", icon: TriangleAlert, label: t("agent_page.flag_problem"), description: t("agent_page.flag_problem_long"), tone: "danger" });
    const showPublish = canPublish && (!published || unpublished || editable);
    const saveState = busy
      ? t("agent_page.save_state_saving")
      : editable
        ? t(dirty ? "agent_page.save_state_unsaved" : "agent_page.save_state_saved")
        : t(published ? "agent_page.flag_unpublished_long" : "agent_page.save_state_draft");
    const below = (editable || !published || unpublished) && (
      <>
        <span role="status" data-testid="save-state" className="text-sm text-fg-muted">
          {saveState}
        </span>
        {editable && saveButton}
        {showPublish && <span className="ms-auto flex flex-wrap items-center gap-2">{draftActions(false, true, true)}</span>}
      </>
    );
    return (
      <AgentCanvasPage
        name={agent.name}
        diagram={diagram}
        canEdit={canEdit}
        initialTab={tabFromUrl(window.location.search) ?? (canEdit && (!published || editable) ? "edit" : "chat")}
        tabRequest={tabRequest}
        badges={
          <>
            <AgentStateBadge state={agent.state} version={agent.current_version} />
            {unpublished && (
              <span data-testid="unpublished-changes">
                <Badge icon={FilePen}>{t("agents.profile.unpublished_changes")}</Badge>
              </span>
            )}
          </>
        }
        menu={
          <AgentMenu
            agent={agent}
            // Export needs the edit action, as the lists' own Export does: a file carries every
            // value a person typed into the agent, which is more than its page shows a reader.
            // Delete is not offered while somebody else is editing it.
            allows={{
              export: actions.has(AGENT_EDIT),
              stop: published && actions.has(AGENT_STOP),
              copy: published && actions.has(AGENT_COPY),
              delete: actions.has(AGENT_DELETE) && !heldByOther,
            }}
            onStopped={reload}
          />
        }
        below={below || undefined}
        flags={flags}
        chat={
          <>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("agents.page.chat")}>
              {/* Explain (oaf-ui#21): a conversation with the assistant about this agent; it changes nothing. */}
              <ExplainButton target={{ kind: "agent", id: agent.id }} />
              {runButton}
            </div>
            {!published && actions.has(AGENT_TEST) && (
              <div className="grid gap-2">
                <p className="text-sm text-fg-muted">{t("agent_page.draft_chat")}</p>
                <div className="flex flex-wrap items-center gap-2">{draftActions(true, false)}</div>
              </div>
            )}
            <ChatView agent={agent} pollMs={pollMs} openThreadId={openThreadId} turnsWait={turnsWait} />
          </>
        }
        editTop={
          <>
            {noModel}
            {discardedNotice}
            {lockNotices}
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("agents.profile.actions")}>
              {editButton}
              {draftActions(actions.has(AGENT_TEST), false)}
              <Suspense fallback={null}>
                <ChangeWithAssistantButton target={{ kind: "agent", id: agent.id }} />
              </Suspense>
              {dirty && editable && <span className="text-sm text-fg-muted">{t("agents.profile.save_before_publish")}</span>}
            </div>
            {error && <ApiErrorMessage error={error} />}
          </>
        }
        sections={sections}
        tabProps={tabProps}
        runs={<RunsView agent={agent} />}
        versions={
          <Suspense fallback={<p className="text-sm text-fg-muted">{t("shell.loading")}</p>}>
            <VersionsView agent={agent} memberNames={names.data} onLiveChanged={reload} />
          </Suspense>
        }
      />
    );
  }

  // The builder's split view (oaf-ui#20) keeps the profile as a page of tabs beside the assistant.
  return (
    <Page>
      <PageHeader title={agent.name}>
        {unpublished ? (
          <span data-testid="unpublished-changes">
            <Badge tone="ok" icon={FilePen}>
              {t("agents.profile.unpublished_changes")}
            </Badge>
          </span>
        ) : (
          <AgentStateBadge state={agent.state} />
        )}
      </PageHeader>

      {filled > 0 && (
        <p key={filled} role="status" data-testid="live-fill" className="text-sm text-fg-muted motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500">
          {t("agents.profile.live_filled")}
        </p>
      )}
      <section aria-label={t("agents.page.summary")} className="rounded-lg border border-border bg-surface p-4">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
          <dt className="text-fg-muted">{t("agents.page.version")}</dt>
          <dd className="text-fg">{agent.current_version ?? t("agents.page.not_published")}</dd>
          <dt className="text-fg-muted">{t("agents.page.model")}</dt>
          <dd className="font-mono text-xs text-fg">{agent.model ? agent.model.model_name : t("agents.page.no_model")}</dd>
          <dt className="text-fg-muted">{t("agents.page.memory")}</dt>
          <dd data-testid="agent-memory" className="text-fg">
            {agent.memory?.conversation ? t("agents.page.memory_on") : t("agents.page.memory_off")}
          </dd>
          <dt className="text-fg-muted">{t("agents.page.updated")}</dt>
          <dd className="text-fg">
            <time dateTime={agent.updated_at}>{date.format(new Date(agent.updated_at))}</time>
          </dd>
        </dl>
      </section>

      {noModel}
      {discardedNotice}
      {lockNotices}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("agents.profile.actions")}>
        {/* Explain (oaf-ui#21): a conversation with the assistant about this agent; it changes nothing. */}
        <ExplainButton target={{ kind: "agent", id: agent.id }} />
        {/* One primary action on the page (#643): Run for a published agent, Publish for a draft. */}
        {editButton}
        {editable && (
          <>
            {saveButton}
            {dirty && <span className="text-sm text-fg-muted">{t("agents.profile.save_before_publish")}</span>}
          </>
        )}
        {draftActions(actions.has(AGENT_TEST), canPublish)}
        {runButton}
        {/* Unpublish, Copy and Delete wrap as one group at the row's end (OpenAgenticFramework#654):
            in Spanish the row is longer, and Delete had wrapped onto a line of its own. */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {/* Export needs the edit action, as the lists' own Export does: a file carries every
              value a person typed into the agent, which is more than its page shows a reader. */}
          {actions.has(AGENT_EDIT) && (
            <Suspense fallback={null}>
              <ExportOne kind="agent" id={agent.id} size="sm" />
            </Suspense>
          )}
          {published && actions.has(AGENT_STOP) && <StopAgent agent={agent} onStopped={reload} />}
          {published && actions.has(AGENT_COPY) && <CopyAgent agent={agent} />}
          {/* Not while somebody else is editing it: deleting a draft out from under its holder. */}
          {actions.has(AGENT_DELETE) && !heldByOther && <DeleteAgent agent={agent} />}
        </div>
      </div>
      {error && <ApiErrorMessage error={error} />}

      {/* In the builder (a change conversation) the chat is the builder's own: one message box (#643). */}
      <Tabs defaultValue="configuration">
        <TabsList aria-label={t("agents.page.tabs")} className="flex-wrap">
          {tabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              {t(tab.labelKey)}
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((tab) => (
          <TabsContent key={tab.id} value={tab.id}>
            {tab.render(tabProps)}
          </TabsContent>
        ))}
      </Tabs>
    </Page>
  );
}
