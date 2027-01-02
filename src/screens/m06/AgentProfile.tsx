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
 * - **The header's action row carries every action, in every state** (#597): Edit (Edit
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
import { ArrowLeft, Check, CircleCheck, Hand, MessageSquare, Pencil, PencilLine, Save, TriangleAlert } from "lucide-react";
import { memo, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { hasUnpublishedChanges } from "../../api/liveVersion";
import { RUN_POLL_MS } from "../../api/poll";
import { useApi, useMe, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../ds/components/tabs";
import { useToastIfProvided } from "../../ds/components/toast";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { AGENT_DIRECTORY_KEY, AGENT_ROBOT_KEY, AgentRobotAvatar, useAgentDirectory } from "../../ds/avatar";
import { Badge } from "../../ds/patterns/Badge";
import { EditLockBanner } from "../../ds/patterns/EditLockBanner";
import { Banner } from "../../ds/patterns/Banner";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { useResendsWhenBack } from "../../ds/patterns/offlineResend";
import { Loading } from "../../ds/patterns/Loading";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { TARGET_NAMES_KEY } from "../m05/data";
import { READABLE_KEY } from "../m09/readable";
import { CopyAgent, DeleteAgent, StopAgent } from "./AgentActions";
import { RunAgent } from "./RunAgent";
import { AgentRunsTab } from "./AgentRunsTab";
import { agentKey, declaredInput, type Agent } from "./agents";
import { AgentStateBadge } from "./AgentsList";
import { AiAndToolsTab } from "./AiAndToolsTab";
import { useMemberNames, useTools } from "./catalogue";
import { AgentCanvasPage, AgentEditButton, tabFromUrl, type PanelTabId } from "./AgentCanvasPage";
import { agentDiagram, directoryNames } from "./agentDiagramModel";
import { AgentMenu } from "./AgentMenu";
import { mayShare } from "../shared/ShareAccess";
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
  builtinToolIds,
  type GitContext,
} from "./draft";
import { useEngines, useGitConnections } from "./engineGit";
import { creativityValid, maxTokensValid } from "./modelSettings";
import { useEditLock } from "./editLock";
import { CONFIRM_CODES, LOCK_CODES, editsSince, nextEdits, useAutosave, withEdits, type Edits, type SaveStatus, type WriteOutcome } from "./autosave";
import { clearRobotTaken, dropFromHistory, forgetLeft, noteRobotTaken } from "./robotSeeds";
import { ConflictNotice, KeptEdits, SaveIndicator } from "./SaveState";
import { ChatPanel, type ChatRequest, type FocusRequest, type FormRun } from "./ChatPanel";
import { mayBuildAgent } from "../m15/assistant";
import { createRunTraceStore } from "./runTrace";
import { useNeedsYou } from "./needsYou";
import { fieldsOf } from "../../ds/patterns/schemaFormModel";
import { agentAllowed } from "./allowedActions";
import {
  LOCK_TAKEOVER,
  profileKey,
  type ProfileTab,
  type ProfileTabProps,
  TechnicalLevelContext,
} from "./profile";
import { KnowledgeSection, knowledgeKey, type AgentKnowledge } from "./KnowledgeSection";
import { MemoryTab } from "./NotesPanel";
import { useAgentVersion } from "./agentVersion";
import { lazyRoute } from "../../lazyRoute";
import { DefinitionUnavailable, isUnavailable } from "../shared/DefinitionUnavailable";
import { addCatalogue } from "../../i18n/lazy";
import feedbackWords from "../../i18n/lazy/agentFeedback.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";

addCatalogue(feedbackWords);
addCatalogue(agentsScreenWords);

// The Versions tab, with its roll back, loads when it is opened (`check:bundle-size`).
const VersionsPanel = lazyRoute(() => import("./VersionsPanel"));
const ChangeWithAssistantButton = lazyRoute(() => import("../m15/ChangeWithAssistant"));
// Test and Publish (OpenAgenticFramework#643) load with the first page that offers them.
const DraftActions = lazyRoute(() => import("./DraftActions"));
// Export this one agent (oaf-ui#73): a link to the export screen, with the words it needs.
const ExportOne = lazyRoute(() => import("../portability/ExportOne"));

// The agent page keeps every panel tab mounted (LAYOUT.md): these do not re-render with each keystroke
// in the Edit tab, since their props do not change with it.
const RunsView = memo(AgentRunsTab);
const VersionsView = memo(VersionsPanel);

/** A held lock with nothing left to save is given back after this quiet while (section 3.4). */
export const LOCK_IDLE_MS = 5 * 60_000;

/** One section, rendered as its own component so its props are handed over, not read while rendering. */
function TabView({ tab, props }: { tab: ProfileTab; props: ProfileTabProps }) {
  return <>{tab.render(props)}</>;
}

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
  autosaveMs,
  lockIdleMs = LOCK_IDLE_MS,
}: {
  /** The pause after the last keystroke before the agent page saves (section 3.4: 800 ms). */
  autosaveMs?: number;
  /** How long the agent page keeps a lock with nothing left to save before giving it back. */
  lockIdleMs?: number;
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
  // What this person's role allows (`listRoles`): the lock take-over, and the fallback for an agent
  // answered without `allowed_actions` (`agentAllowed`). The service decides every call.
  const actions = useMyActions();
  const canTakeOver = actions.has(LOCK_TAKEOVER);
  const technicalLevel = useContext(TechnicalLevelContext);
  // `?thread=` names the conversation to open: the run page's "Ask another question" carries the
  // run's thread, so the next question continues the conversation that run belonged to.
  const [openThreadId] = useState(() => new URLSearchParams(window.location.search).get("thread"));
  // `?start=run`: Run was pressed elsewhere (the agents list, Home). Read once, then taken out of the address so a
  // reload does not run it again; acted on once the agent and its version are read.
  const [startAsked, setStartAsked] = useState(() => new URLSearchParams(window.location.search).get("start") === "run");
  // Why a Run asked for from elsewhere could not be done here; shown once as a notice.
  const [startRefused, setStartRefused] = useState<{ why: "role" | "unpublished"; name: string } | null>(null);
  // The version a publish on this page just made (oaf-ui#364): said once in the head until the next action.
  const [publishedNotice, setPublishedNotice] = useState<number | null>(null);
  const toast = useToastIfProvided();
  const refusalShown = useRef<typeof startRefused>(null);
  useEffect(() => {
    if (!startRefused || refusalShown.current === startRefused) return;
    refusalShown.current = startRefused;
    toast?.({ title: t(`agent_page.start_refused.${startRefused.why}`, { name: startRefused.name }) });
  }, [startRefused, toast, t]);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("start") !== "run") return;
    url.searchParams.delete("start");
    window.history.replaceState(window.history.state, "", url);
  }, []);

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
  // What this person may do with this agent, as `getAgent` answers it (oaf-api#160).
  const allowed = agentAllowed(agent, actions);
  // The draft is for people who may edit or test the agent: the Draft target in Chat, Copy (it copies
  // the draft) and the diagram's knowledge read all follow this one signal.
  const mayDraft = allowed.draft;
  const store = useCallback(
    (next: Agent, nextEtag: string | null) => {
      const before = queryClient.getQueryData<Loaded>(profileKey(agentId))?.agent;
      // A write answers `allowed_actions` as null: the last `getAgent` answer stays until the next one.
      queryClient.setQueryData<Loaded>(profileKey(agentId), (old) => ({
        agent: next.allowed_actions == null && old?.agent.allowed_actions != null ? { ...next, allowed_actions: old.agent.allowed_actions } : next,
        etag: nextEtag ?? old?.etag ?? null,
      }));
      queryClient.setQueryData(agentKey(agentId), next);
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
      // The runs list, the run page and a workflow's step name the agent and show its robot and picture from
      // reads of their own, each kept a minute: a change of the name, the robot or the picture here shows there
      // at once. Only those: each of these reads pages through every agent, and the page saves as the person types.
      if (
        before?.name !== next.name ||
        before?.avatar_seed !== next.avatar_seed ||
        (before?.avatar_file_id ?? null) !== (next.avatar_file_id ?? null)
      ) {
        void queryClient.invalidateQueries({ queryKey: READABLE_KEY });
        void queryClient.invalidateQueries({ queryKey: AGENT_DIRECTORY_KEY });
        // A connection's users list names its agents with their robots and pictures, from a read of its own.
        void queryClient.invalidateQueries({ queryKey: TARGET_NAMES_KEY });
      }
      // The robot looked up by id (`useAgentRobot`, kept a minute) is this agent's new one at once, wherever drawn.
      if (before?.avatar_seed !== next.avatar_seed) queryClient.setQueryData([...AGENT_ROBOT_KEY, agentId], next.avatar_seed);
    },
    [queryClient, agentId],
  );
  const reload = useCallback(async () => {
    const { data, response } = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agentId } } });
    if (data) store(data, response.headers.get("etag"));
  }, [client, agentId, store]);

  // The agent page saves on its own (slice C3b); the builder's split view keeps Save, Edit and Done.
  const canvas = !liveFill;
  const lock = useEditLock(agentId, agent, {
    etag,
    store,
    renewMs: lockRenewMs,
    pollMs: lockPollMs,
    beforeRelease: canvas ? () => flushRef.current() : undefined,
  });
  const holding = lock.state.kind === "editing";
  const editable = holding;
  const published = agent?.state === "published";
  const version = useAgentVersion(agentId, published ? agent?.current_version : null);
  const readOnlyHolder = lock.state.kind === "read_only" ? lock.state.holder : null;
  const names = useMemberNames(agent !== undefined);
  // The draft as read, once per answer: the person's edits sit on top of it (`withEdits`), compared
  // field by field by reference, so this must not be rebuilt on every render.
  const base = useMemo(() => (agent ? draftValues(agent) : null), [agent]);

  // `session` counts edits started and ended, so a change that arrives late (a picture still uploading
  // when the edit ended) is dropped rather than brought back as an unsaved change of the next edit.
  // `edits` holds only the fields this person changed (`autosave.ts`).
  const [held, setHeld] = useState<{ session: number; edits: Edits | null }>({ session: 0, edits: null });
  const edits = held.edits;
  const heldRef = useRef(held);
  useEffect(() => {
    heldRef.current = held;
  });
  const dropEdit = () => setHeld((h) => ({ ...h, edits: null }));
  /** A lock request is out (the first change took it): a second keystroke does not ask again. */
  const acquiring = useRef(false);
  /**
   * The agent page: edits that could not be saved because somebody else has the lock now (a takeover,
   * the lease ran out, or they took it first). They are **kept**, never dropped (section 3.4): the
   * person can copy them, and save them once they can edit again.
   */
  const [parked, setParked] = useState(false);
  // The builder: losing the lock drops what was not saved, and says so: the values belong to a lock
  // this person no longer holds, and keeping them for later would save them over the new holder's.
  const [wasEditable, setWasEditable] = useState(editable);
  const [discarded, setDiscarded] = useState(false);
  if (wasEditable !== editable) {
    setWasEditable(editable);
    if (canvas) {
      if (editable) setParked(false);
      else if (lock.state.kind === "read_only" && !lock.state.free && agent && base && edits && Object.keys(draftChange(agent, withEdits(base, edits))).length > 0) setParked(true);
    } else {
      setHeld((h) => ({ ...h, session: h.session + 1 }));
      if (editable) setDiscarded(false);
      else if (lock.state.kind === "read_only") {
        if (agent && base && edits && Object.keys(draftChange(agent, withEdits(base, edits))).length > 0) setDiscarded(true);
        dropEdit();
      }
    }
  }
  const flushRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const reloadKey = liveFill?.reloadKey;
  const [filled, setFilled] = useState(0);
  useEffect(() => {
    if (reloadKey === undefined || reloadKey === 0 || edits !== null) return;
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
  // key the Edit tab's section reads and refreshes; only for people who may edit and test, since the
  // service refuses the draft's knowledge to the rest). Not in the builder, except the catalogue, which the
  // save gate reads there too.
  const toolCatalogue = useTools((agent?.tools.length ?? 0) > 0 || (edits?.tools?.length ?? 0) > 0);
  // The sub-agents' names and pictures come from the agent directory (every agent the person may read,
  // published or not), the same list the AI & tools section names them from: one avatar per agent.
  const directory = useAgentDirectory(client, canvas).data;
  const entry = useEntryPermissions();
  const triggers = useAgentTriggers(agentId, canvas && entry.read && agent !== undefined);
  const knowledgeRead = useQuery<AgentKnowledge>({
    queryKey: knowledgeKey(agentId),
    retry: false,
    // After the agent is read: its `allowed_actions` decide, not the role's guess before it arrives.
    queryFn: canvas && agent !== undefined && mayDraft
      ? async () => {
          const { data, error } = await client.GET("/v1/agents/{agent_id}/knowledge", { params: { path: { agent_id: agentId } } });
          if (!data) throw error;
          return data;
        }
      : skipToken,
  });
  const [tabRequest, setTabRequest] = useState<{ tab: PanelTabId; at: number } | undefined>(undefined);
  const [sectionRequest, setSectionRequest] = useState<{ section: string; at: number } | undefined>(undefined);
  /** Edit › Tests asking for Chat on Draft (slice C3c): testing is in the panel, never in a modal. */
  const [chatRequest, setChatRequest] = useState<ChatRequest | undefined>(undefined);
  /** The latest draft run, from Chat to the diagram (only the diagram re-renders with its events). */
  const [runTrace] = useState(createRunTraceStore);
  /** Run (or Try) in the head asking for Chat: that target, its message box focused. */
  const [focusRequest, setFocusRequest] = useState<FocusRequest | undefined>(undefined);
  /** Run pressed elsewhere for an agent whose input is a form: the form opens (`RunAgent`'s `openRequest`). */
  const [formOpen, setFormOpen] = useState<number | undefined>(undefined);
  /** The latest run "Run…" started from the input form: Chat shows it as a turn (decision 20). */
  const [formRunStarted, setFormRunStarted] = useState<FormRun | undefined>(undefined);
  /** Chat was entered from Edit: with unpublished changes, it suggests the Draft target (decision 15). */
  const [fromEdit, setFromEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });

  const canEdit = allowed.edit;
  const free = lock.state.kind === "read_only" && lock.state.free === true;
  /**
   * Whether the fields take typing. The builder: only while this person holds the lock (they chose
   * Edit). The agent page: also while the lock is free, since the first change takes it (section
   * 3.4); never while somebody else holds it, nor while kept edits wait for the person's decision.
   */
  const canType = canvas ? canEdit && !parked && (holding || free) : holding;
  // What this person typed, on the draft as last read; and what the screen shows: that while they may
  // type, the agent as it stands otherwise (a read-only view follows the holder's saves).
  const mine = base ? withEdits(base, edits) : null;
  const values = base && mine ? (canType ? mine : base) : null;
  const judged = canvas ? mine : values;
  const change = agent && judged ? draftChange(agent, judged) : {};
  const dirty = Object.keys(change).length > 0;
  // `gitSettingValid` gates the save for the same reason `minutesValid` does: without it the
  // screen showed its error message and saved the invalid pair anyway, leaving oaf-api to
  // refuse it at publish -- a validator whose only caller was its own test.
  const engineHere = (engineList.data?.items ?? []).find(
    (candidate) => candidate.engine_id === judged?.engine?.engine_id && candidate.version === judged?.engine?.version,
  );
  const gitContext: GitContext | null = agent
    ? {
        eligible: gitConnections.isSuccess ? (gitConnections.data ?? []).map((c) => c.id) : null,
        engineSupportsGit: engineList.isSuccess ? !!engineHere?.supported_settings.includes("git") : null,
        storedMalformed: gitStoredMalformed(agent),
        builtinTools: builtinToolIds(toolCatalogue.data),
      }
    : null;
  const valid =
    judged !== null &&
    gitContext !== null &&
    judged.name.trim() !== "" &&
    minutesValid(judged.maxRunTimeMinutes) &&
    creativityValid(judged.creativity) &&
    maxTokensValid(judged.maxTokens) &&
    gitSettingValid(judged, gitContext) &&
    // The fields oaf-ui#58 added. Each gate is the one the control's own message reads, so a
    // message and the save can never disagree -- the fault the `git` setting had.
    wholeCountValid(judged.maxSteps) &&
    wholeCountValid(judged.idlePauseSeconds) &&
    spendValid(judged.maxSpend) &&
    fallbackValid(judged.fallback) &&
    childAgentsValid(judged.childAgents) &&
    // Only a list this screen changed is judged: a host written through the API that `hostValid`
    // would refuse is named by the control and removable, and must not hold every other save on
    // the agent while nobody is editing hosts at all.
    (change.allowed_hosts === undefined || allowedHostsValid(judged.allowedHosts)) &&
    !memoryConflict(judged) &&
    // The Output section (#601): a field list or JSON that is not a schema yet, or an example with a
    // side left empty, is not saved.
    judged.outputValid &&
    judged.inputValid &&
    examplesValid(judged.examples);

  const refusedForLock = (body: ApiErrorBody) => {
    const code = body.error.code;
    if (LOCK_CODES.includes(code)) {
      const holder = body.error.details?.holder;
      lock.lost(typeof holder === "string" ? holder : null);
    }
  };

  /** A 412 on save: somebody else's write, read here and kept aside until the person decides. */
  const [conflict, setConflict] = useState<{ agent: Agent; etag: string | null } | null>(null);

  /**
   * The page's writes go out one after another, each with the revision the one before answered: the draft's autosave
   * and the robot's own write (below) would otherwise send the same `If-Match` and the second would be refused.
   */
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const serial = <T,>(run: () => Promise<T>): Promise<T> => {
    const next = writes.current.then(run, run);
    writes.current = next.catch(() => undefined);
    return next;
  };

  /**
   * The robot (intent 3.5): metadata, not draft content, so it is saved on its own write with only `avatar_seed`, at
   * once: never an unpublished change, never held by another field's validation. While a choice is out it is what the
   * page head, the diagram and the Picture field draw. Only the latest choice moves the page: an earlier answer that
   * lands after a newer choice changes neither the robot shown nor the note (`robotTurn`).
   */
  const [robotPending, setRobotPending] = useState<{ seed: string; turn: number } | null>(null);
  const [robotError, setRobotError] = useState<ApiErrorBody | null>(null);
  const robotTurn = useRef(0);
  // The lock was taken for a robot change alone: it does not make the page an edit in progress (no Publish offered).
  const [lockForRobot, setLockForRobotState] = useState(false);
  // The same, for the robot's write as it lands (a closure would see the render it started in).
  const robotLock = useRef(false);
  const setLockForRobot = (value: boolean) => {
    robotLock.current = value;
    setLockForRobotState(value);
  };
  // The robot's write landed on a lock taken only for it: given back once the page has drawn the lock as held (the
  // release is the renewal's cleanup, which runs only once that render is committed).
  const giveBack = useRef(false);
  useEffect(() => {
    if (!giveBack.current || !holding) return;
    giveBack.current = false;
    lock.release();
  });
  // Given back, the lock is no longer the robot's: the next one taken starts afresh.
  const [heldBefore, setHeldBefore] = useState(holding);
  if (heldBefore !== holding) {
    setHeldBefore(holding);
    if (!holding) setLockForRobotState(false);
  }

  /**
   * One autosave write: what the edits change on the draft **as last read** (the cache, so a lock just
   * taken and its fresh read are used even before the screen re-renders), with its revision as
   * `If-Match`. The edits made while it was out stay for the next one.
   */
  const write = (): Promise<WriteOutcome> => serial(writeNow);
  const writeNow = async (): Promise<WriteOutcome> => {
    const cached = queryClient.getQueryData<Loaded>(profileKey(agentId));
    const sent = heldRef.current.edits;
    if (!cached || !sent) return { kind: "nothing" };
    const body = draftChange(cached.agent, withEdits(draftValues(cached.agent), sent));
    if (Object.keys(body).length === 0) return { kind: "nothing" };
    try {
      const { data, error: refused, response } = await client.PATCH("/v1/agents/{agent_id}", {
        params: { path: { agent_id: agentId }, header: { "if-match": cached.etag ?? "" } },
        body,
      });
      if (data) {
        store(data, response.headers.get("etag"));
        setHeld((h) => ({ ...h, edits: h.edits ? editsSince(h.edits, sent) : null }));
        // Typed while it was out: not "All changes saved" yet, the next write is coming.
        const left = heldRef.current.edits ? editsSince(heldRef.current.edits, sent) : null;
        return { kind: "saved", more: left !== null && Object.keys(left).length > 0 };
      }
      const refusal = asErrorBody(refused);
      const code = refusal.error.code;
      if (response.status === 412 || code === "agent.stale_draft") {
        const theirs = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agentId } } });
        if (!theirs.data) return { kind: "network", error: asErrorBody(theirs.error) };
        setConflict({ agent: theirs.data, etag: theirs.response.headers.get("etag") });
        return { kind: "stale" };
      }
      if (LOCK_CODES.includes(code)) {
        refusedForLock(refusal);
        const holder = refusal.error.details?.holder;
        return { kind: "lock", holder: typeof holder === "string" ? holder : null };
      }
      if (CONFIRM_CODES.includes(code)) return { kind: "confirm", error: refusal };
      if (response.status >= 500) return { kind: "network", error: refusal };
      return { kind: "refused", error: refusal };
    } catch (thrown) {
      const body = asErrorBody(thrown);
      return body.error.code === "ui.network_unreachable" ? { kind: "network", error: body } : { kind: "refused", error: body };
    }
  };
  /** Autosave may write now: this person holds the lock, with nothing parked or in conflict. */
  const writing = holding && !parked && conflict === null;
  const autosave = useAutosave({
    enabled: canvas && canEdit,
    holding: writing,
    // A field typed into but not sendable yet (a half-typed limit `draftChange` leaves out) is still a
    // change: it shows "fix the marked field" and warns on leaving rather than passing for saved.
    changed: dirty || (!valid && edits !== null && Object.keys(edits).length > 0),
    valid,
    revision: edits,
    write,
    delayMs: autosaveMs,
  });
  useEffect(() => {
    flushRef.current = autosave.flush;
  });
  // While this editor's autosave can write (the lock held, nothing parked or in conflict), it sends the
  // changes again by itself when the connection is back, which the page's offline banner may then
  // promise. Not before the lock is held: a first change made offline cannot take it, and nothing
  // takes it again once the connection is back.
  useResendsWhenBack(canvas && canEdit && writing);
  // The lock came back (a takeover, or the person saved their kept edits): autosave picks up again,
  // and "Save my changes" writes at once rather than after the pause.
  const { resume, flush } = autosave;
  const lockLost = autosave.status.kind === "lock_lost";
  useEffect(() => {
    if (holding && lockLost) resume();
  }, [holding, lockLost, resume]);
  // After the resume above (effects run in order), so the write is not held as "lock lost".
  const saveWhenHeld = useRef(false);
  useEffect(() => {
    if (!saveWhenHeld.current || !holding) return;
    saveWhenHeld.current = false;
    void flush();
  }, [holding, flush]);
  // The lock is given back after a quiet while with nothing left to save (section 3.4: "released on
  // inactivity or on leaving"), so the assistant and other people are not locked out by an open tab.
  const settledSave = autosave.status.kind === "saved" || autosave.status.kind === "idle";
  const { release } = lock;
  useEffect(() => {
    if (!canvas || !holding || dirty || !settledSave) return;
    const timer = setTimeout(release, lockIdleMs);
    return () => clearTimeout(timer);
  }, [canvas, holding, dirty, settledSave, edits, release, lockIdleMs]);
  const needsYou = useNeedsYou(agentId, canvas);

  const back = (
    <Link href="/agents" className="inline-flex w-fit items-center gap-inline-xs text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline">
      <ArrowLeft aria-hidden className="size-icon-sm" />
      {t("agents.page.back")}
    </Link>
  );
  // Not there, or not this person's to open: one screen for both, which tells neither.
  if (loaded.isError && isUnavailable("agent", loaded.error)) return <DefinitionUnavailable kind="agent" />;
  if (loaded.isError) {
    return (
      <Page width="content">
        {back}
        <ApiErrorBanner error={asErrorBody(loaded.error)} onRetry={() => void loaded.refetch()} />
      </Page>
    );
  }
  if (!agent || !base || !values) return <Loading className="p-inset-lg" thing={t("agent_feedback.profile.loading_thing")} />;
  // The robot the page draws everywhere (head, diagram, Picture field): the one just chosen while its save is out.
  const shownRobot = robotPending?.seed ?? agent.avatar_seed;

  /** The first change on the agent page takes the lock (section 3.4): nobody chooses Edit first. */
  const takeLock = async (): Promise<boolean> => {
    if (holding) return true;
    if (!canvas || acquiring.current) return false;
    acquiring.current = true;
    try {
      const ok = await lock.edit();
      if (!ok) setParked(true);
      return ok;
    } finally {
      acquiring.current = false;
    }
  };
  const setValues = (update: (v: DraftValues) => DraftValues) => {
    setLockForRobot(false);
    giveBack.current = false;
    setHeld((h) => (h.session === held.session ? { ...h, edits: nextEdits(base, h.edits, update) } : h));
    // Offline, the lock cannot be taken: the change stays here and the next one asks again.
    if (canvas && !holding) void takeLock().catch(() => undefined);
  };

  /** The person chose robot `seed` (Another robot, or Back to the previous one): saved now, on its own. */
  const chooseRobot = async (seed: string) => {
    const turn = ++robotTurn.current;
    giveBack.current = false;
    const latest = () => robotTurn.current === turn;
    const shownBefore = shownRobot;
    setRobotPending({ seed, turn });
    setRobotError(null);
    const undo = (refusal: ApiErrorBody | null) => {
      if (!latest()) return;
      setRobotPending(null);
      setRobotError(refusal);
      // The robot shown goes back to the saved one: it is not a robot to go back to any more.
      forgetLeft(agentId, shownBefore);
    };
    // The first change on the agent page takes the lock, as any other change does.
    if (canvas && !holding) {
      setLockForRobot(true);
      if (!(await takeLock().catch(() => false))) return undo(null);
    }
    await serial(async () => {
      const cached = queryClient.getQueryData<Loaded>(profileKey(agentId));
      if (!cached) return undo(null);
      if (cached.agent.avatar_seed === seed) {
        if (latest()) {
          setRobotPending(null);
          clearRobotTaken(agentId);
        }
        return;
      }
      try {
        const { data, error: refused, response } = await client.PATCH("/v1/agents/{agent_id}", {
          params: { path: { agent_id: agentId }, header: { "if-match": cached.etag ?? "" } },
          body: { avatar_seed: seed },
        });
        if (!data) {
          const refusal = asErrorBody(refused);
          refusedForLock(refusal);
          return undo(refusal);
        }
        store(data, response.headers.get("etag"));
        // Another agent took the robot just before: the API stored a free one. The page says so only for the latest
        // choice; an earlier one only leaves the history (Back must not offer a robot that is taken).
        if (data.avatar_seed !== seed) {
          if (latest()) noteRobotTaken(agentId, seed);
          else dropFromHistory(agentId, seed);
        } else if (latest()) clearRobotTaken(agentId);
        if (latest()) {
          setRobotPending(null);
          // Taken only for this write, with nothing else typed since: given back at once, so nobody else is left
          // read-only behind a robot change.
          const edits = heldRef.current.edits;
          if (robotLock.current && (edits === null || Object.keys(edits).length === 0)) {
            setLockForRobot(false);
            giveBack.current = true;
          }
        }
      } catch (thrown) {
        undo(asErrorBody(thrown));
      }
    });
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused, response } = await serial(() => {
        const current = queryClient.getQueryData<Loaded>(profileKey(agentId))?.etag ?? etag;
        return client.PATCH("/v1/agents/{agent_id}", {
          params: { path: { agent_id: agentId }, header: { "if-match": current ?? "" } },
          body: change,
        });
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
  const holderName = readOnlyHolder === null ? null : readOnlyHolder === me.user_id ? me.name : names.data?.get(readOnlyHolder);
  const unpublished = hasUnpublishedChanges(agent);
  // A change made after the publish (the assistant's, someone else's) is the next action too.
  if (publishedNotice !== null && (unpublished || agent.current_version !== publishedNotice)) setPublishedNotice(null);
  // The tabs show the live version of a published agent, except while its next version is edited or
  // differs from it: then they show the draft, which is what Edit changes and Publish makes live.
  const shownVersion = published && !canType && !unpublished ? version.data : undefined;
  // Each request is new by its `at`: one more than the last one.
  const testInChat = (message: string, send: boolean) => {
    setChatRequest((last) => ({ message, send, at: (last?.at ?? 0) + 1 }));
    setTabRequest((last) => ({ tab: "chat", at: (last?.at ?? 0) + 1 }));
  };
  const tabProps: ProfileTabProps = {
    agent,
    version: shownVersion,
    values,
    setValues,
    editable: canType,
    technicalLevel,
    ensureLock: canvas
      ? () => {
          setLockForRobot(false);
          return takeLock();
        }
      : undefined,
    testInChat: canvas ? testInChat : undefined,
    robotSeed: shownRobot,
    onRobot: (seed) => void chooseRobot(seed),
    robotError,
  };
  const offerEdit = canEdit && lock.state.kind === "read_only" && lock.state.free === true;
  const tabs: ProfileTab[] = [
    {
      id: "configuration",
      labelKey: "agents.profile.tab_configuration",
      render: (p) => (
        <ConfigurationTab
          {...p}
          knowledge={
            knowledge ?? <KnowledgeSection agent={p.agent} editable={p.editable && canEdit} ensureLock={p.ensureLock} onDraftChanged={reload} pollMs={knowledgePollMs} />
          }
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
        <Suspense fallback={<Loading />}>
          <VersionsPanel agent={p.agent} memberNames={names.data} onLiveChanged={reload} />
        </Suspense>
      ),
    },
    ...extraTabs,
  ];

  const openAiTools = () => {
    setTabRequest({ tab: "edit", at: Date.now() });
    setSectionRequest({ section: "ai_tools", at: Date.now() });
  };
  const noModel = !published && !agent.model && (
    // OpenAgenticFramework#573: an agent with no model cannot answer, and publish refuses it. Said
    // before the person presses Publish, not only as the refusal after it.
    // A warning in its tone (F-041, F-042): amber stripe, the icon that tilts once, the next step.
    <Banner
      tone="warning"
      data-testid="agent-no-model"
      actions={
        canvas && canEdit ? (
          <Button size="sm" variant="secondary" onClick={openAiTools}>
            {t("agent_page.open_ai_tools")}
          </Button>
        ) : undefined
      }
    >
      <p>{t(canvas ? "agent_page.no_model" : "agents.profile.no_model_warning")}</p>
    </Banner>
  );
  const discardedNotice = discarded && (
    // Work was lost: a warning that speaks at once (F-042).
    <Banner tone="warning" urgent data-testid="agent-changes-discarded">
      <p>{t("agents.profile.changes_discarded")}</p>
    </Banner>
  );
  const lockNotices = (
    <>
      {lock.state.kind === "read_only" && (canvas ? !lock.state.free || lock.state.error : true) && (
        <div className="grid gap-2" data-testid="agent-lock">
          {lock.state.free ? (
            // Information only: Edit is in the action row (#597).
            <Banner tone="info">
              <p>
                {t(
                  published
                    ? "agents.profile.viewing_published"
                    : lock.state.viewing
                      ? "agents.profile.viewing"
                      : "agents.profile.lock_free",
                )}
              </p>
            </Banner>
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
      {editable && !canvas && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" data-testid="agent-lock" className="flex-1 text-sm text-fg-muted">
            {t("agents.profile.you_are_editing")}
          </p>
          {/* Done gives the draft back; with unsaved changes, save first so nothing is dropped. */}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => lock.release()}
            disabledReason={busy ? t("ds.disabled.busy") : dirty ? t("agent_feedback.profile.save_first") : undefined}
          >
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
    // Busy while it saves (F-027), and says why it waits otherwise (feedback states, 7a).
    <Button
      onClick={() => void save()}
      busy={busy}
      busyLabel={t("ds.busy.saving")}
      disabledReason={!dirty ? t("ds.disabled.nothing_changed") : !valid ? t("ds.disabled.fix_errors") : undefined}
    >
      <Save aria-hidden />
      {t("agents.profile.save")}
    </Button>
  );
  // What keeps Publish waiting on the agent page: anything not written yet, or a save that is stuck.
  const saveBlocks = canvas && (dirty || parked || conflict !== null || ["saving", "pending", "offline", "invalid", "error", "lock_lost", "needs_confirmation"].includes(autosave.status.kind));
  // Test and Publish (#643): a draft, or a next version that differs from the live one; while this
  // person edits, Publish publishes what they saved. Publish over failing tests asks for a reason
  // (oaf-api#491). Publishing never needs a test run first.
  const draftShown = holding || ((!published || unpublished || (canvas && dirty)) && !heldByOther);
  // Publish follows its own entry, the lock holder's too: holding the lock takes edit, not publish.
  const canPublish = allowed.publish && (holding || offerEdit);
  const onPublished = async (madeVersion: number) => {
    dropEdit();
    // A publish ends the edit, the next version's as a first one's: the lock is given back.
    if (holding) lock.release();
    await reload();
    setPublishedNotice(madeVersion);
    // After a publish the agent goes back to its conversation (proposal v1 section 3.3).
    if (!liveFill) setTabRequest({ tab: "chat", at: Date.now() });
  };
  const draftActions = (publish: boolean, primary = false, quiet = false) =>
    draftShown &&
    publish && (
      // The button's room is kept while its code loads, so nothing under the head moves when it arrives (oaf-ui#344).
      <Suspense fallback={<span aria-hidden className="inline-block h-control-sm w-24" />}>
        <DraftActions
          agent={agent}
          canPublish={publish}
          holding={holding}
          dirty={canvas ? saveBlocks : editable && dirty}
          primary={primary}
          quiet={quiet}
          onPublished={onPublished}
          onLockRefused={refusedForLock}
        />
      </Suspense>
    );
  // The version that runs decides what it asks for: the button waits for it, and stays off if it
  // cannot be read, rather than guessing from the draft.
  const inputSchema = version.isSuccess ? declaredInput(version.data.definition) : null;
  const formRun = fieldsOf(inputSchema).length > 0;
  // The builder's split view keeps Run as it was: the form, or a message, in a dialog.
  const runButton = !canvas && published && agent.current_version != null && allowed.run && (
    <RunAgent agent={agent} version={agent.current_version} ready={version.isSuccess} inputSchema={inputSchema} />
  );
  // The agent page (oaf-ui run button): Run is always in the head when there is a published version and the role may
  // run it. A message in Chat is a run (section 4.1), so Run opens Chat on the published version with its box focused;
  // an agent whose input is a form says "Run…" and opens the form, whose run then continues in Chat (decision 20).
  const mayRun = published && agent.current_version != null && allowed.run;
  const runName = t("agents.profile.run_title", { name: agent.name });
  const askChat = (target: FocusRequest["target"]) => {
    setPublishedNotice(null);
    setFocusRequest((last) => ({ target, at: (last?.at ?? 0) + 1 }));
    setTabRequest((last) => ({ tab: "chat", at: (last?.at ?? 0) + 1 }));
  };
  // The published version could not be read: whether Run takes a form is unknown, so Run stays off and says why
  // rather than guessing a message run that would skip the form.
  const runOff = mayRun && version.isError;
  // A Run asked for from the agents list or Home (`?start=run`), done once the version is read. When it cannot be
  // done here, a notice says why instead of dropping it in silence (rev-351 P3-1).
  if (startAsked && agent && (!mayRun || version.isSuccess || version.isError)) {
    setStartAsked(false);
    if (!mayRun) setStartRefused({ why: published && agent.current_version != null ? "role" : "unpublished", name: agent.name });
    else if (canvas && version.isSuccess) {
      if (formRun) setFormOpen((n) => (n ?? 0) + 1);
      else askChat("published");
    }
  }
  const headRun = canvas && mayRun && (runOff ? (
    <>
      <span id="agent-run-off" className="text-sm text-fg-muted" data-testid="run-off">
        {t("agent_page.run_off", { version: agent.current_version ?? "" })}
      </span>
      <Button size="sm" disabled aria-describedby="agent-run-off" aria-label={runName} data-testid="agent-run-off">
        {t("agents.profile.run")}
      </Button>
    </>
  ) : (
    <RunAgent
      agent={agent}
      version={agent.current_version!}
      // Busy until the version is read: only then is it known whether Run opens a form.
      ready={version.isSuccess}
      inputSchema={inputSchema}
      label={formRun ? t("agent_page.run_form") : t("agents.profile.run")}
      accessibleName={runName}
      openRequest={formOpen}
      onMessageRun={() => askChat("published")}
      onStarted={(started) => {
        setPublishedNotice(null);
        setFormRunStarted((last) => ({ ...started, at: (last?.at ?? 0) + 1 }));
      }}
    />
  ));
  // A draft that was never published (or is stopped) has nothing to Run: Try runs the draft in Chat instead, beside
  // Publish, and the line says so. Never a dead button.
  const tryButton = canvas && !published && mayDraft && (
    <Button size="sm" variant="secondary" aria-label={t("agent_page.try_name", { name: agent.name })} onClick={() => askChat("draft")} data-testid="agent-try">
      <MessageSquare aria-hidden />
      {t("agent_page.try")}
    </Button>
  );

  if (canvas) {
    const sections = tabs.filter((tab) => !["chat", "runs", "versions"].includes(tab.id));
    const diagram = agentDiagram(
      {
        agent,
        // Without unpublished changes the draft is the live version, so the draft's values are what runs.
        values,
        robotSeed: shownRobot,
        triggers: triggers.data,
        tools: toolCatalogue.data,
        knowledge: knowledgeRead.data,
        ...directoryNames(directory),
      },
      t,
    );
    const flags: RibbonFlag[] = [];
    if (needsYou) flags.push({ id: "needs-you", icon: Hand, label: t("agent_page.flag_needs_you"), description: t("agent_page.flag_needs_you_long"), tone: "needs-you" });
    if (!published || unpublished || dirty)
      flags.push({ id: "draft", icon: PencilLine, label: t("agent_page.flag_unpublished"), description: t(published ? "agent_page.flag_unpublished_long" : "agent_page.flag_draft_long"), tone: "warning" });
    if (!published && !agent.model) flags.push({ id: "problem", icon: TriangleAlert, label: t("agent_page.flag_problem"), description: t("agent_page.flag_problem_long"), tone: "danger" });
    // Held for a robot change alone (metadata, intent 3.5), the page is not being edited: nothing to publish or save.
    const editing = holding && !lockForRobot;
    const showPublish = canPublish && (!published || unpublished || editing || dirty);
    const otherName = (id: string | null) => (id === null ? null : id === me.user_id ? me.name : (names.data?.get(id) ?? null));
    const state: SaveStatus = parked
      ? { kind: "lock_lost", holder: readOnlyHolder }
      : conflict
        ? { kind: "conflict" }
        : autosave.status;
    const saving = canEdit && (editing || dirty || parked || !published || unpublished || state.kind !== "idle");
    // One primary action (#643): Run for a published agent (Publish beside it, quiet), Publish for a draft (Try quiet).
    // Edit comes first, quiet, for whoever may edit, while Edit is not the tab shown (the user's choice E1, 2026-12-30).
    const headEdit = canEdit && <AgentEditButton name={agent.name} />;
    const headActions = (headEdit || tryButton || showPublish || headRun) && (
      <span className="oaf-panel-head__run-actions ms-auto flex flex-wrap items-center gap-2" data-run={headRun ? "" : undefined}>
        {headEdit}
        {tryButton}
        {showPublish && draftActions(true, !headRun, !!headRun)}
        {headRun}
      </span>
    );
    const below = (saving || published || headActions) && (
      <>
        {/* The publish notice (oaf-ui#364): one polite live region, in the page before the publish, so the version is
            announced once as it arrives; the focus stays where the publish left it (the heading, #366). It stands in
            for the line below until the next action: Edit, Run, a change, another publish or leaving the page. */}
        <span role="status" data-testid="published-notice" className="oaf-panel-head__notice inline-flex items-center gap-inline-sm text-sm text-fg empty:hidden">
          {publishedNotice !== null && (
            <>
              <DrawIcon icon={CircleCheck} className="size-4 shrink-0 text-success" />
              {t("agent_page.published_notice", { version: publishedNotice })}
            </>
          )}
        </span>
        {publishedNotice !== null ? null : saving ? (
          <SaveIndicator
            status={state}
            idle={t(published ? (unpublished ? "agent_page.flag_unpublished_long" : "agent_page.save_state_saved") : tryButton ? "agent_page.save_state_draft_try" : "agent_page.save_state_draft")}
            holderName={state.kind === "lock_lost" ? otherName(state.holder) : null}
          />
        ) : (
          published && (
            <span className="oaf-panel-head__run-line text-sm text-fg-muted" data-testid="run-line">
              {t("agent_page.run_line", { version: agent.current_version ?? "" })}
            </span>
          )
        )}
        {headActions}
      </>
    );
    const keepMine = () => {
      if (!conflict) return;
      store(conflict.agent, conflict.etag);
      setConflict(null);
      resume();
    };
    const useTheirs = () => {
      if (!conflict) return;
      store(conflict.agent, conflict.etag);
      setHeld((h) => ({ session: h.session + 1, edits: null }));
      setConflict(null);
      resume();
    };
    const saveKept = async () => {
      setParked(false);
      saveWhenHeld.current = true;
      // Taking the lock reads the draft fresh; the kept edits go on top of it and are saved.
      if (!(await takeLock())) setParked(true);
    };
    const discardKept = () => {
      setHeld((h) => ({ session: h.session + 1, edits: null }));
      setParked(false);
    };
    return (
      <AgentCanvasPage
        agentId={agent.id}
        name={agent.name}
        robotSeed={shownRobot}
        pictureFileId={agent.avatar_file_id}
        diagram={diagram}
        canEdit={canEdit}
        initialTab={tabFromUrl(window.location.search) ?? (canEdit && !published ? "edit" : "chat")}
        tabRequest={tabRequest}
        sectionRequest={sectionRequest}
        onTabChange={(next, previous) => {
          if (next === "chat") setFromEdit(previous === "edit");
          // Edit is the next action: the publish notice has been seen.
          if (next === "edit") setPublishedNotice(null);
          // Leaving Edit writes what is pending (section 3.4: on leaving the field).
          if (previous === "edit") void autosave.flush();
        }}
        onLeaveField={() => void autosave.flush()}
        badges={
          <>
            <AgentStateBadge state={agent.state} version={agent.current_version} />
            {/* Short beside "Published vN": the long wording pushed the panel's close button out of view. */}
            {unpublished && (
              <Badge tone="warning" icon={PencilLine} data-testid="unpublished-changes">
                {t("agent_page.unpublished_badge")}
              </Badge>
            )}
          </>
        }
        menu={
          <AgentMenu
            agent={agent}
            // Export needs the edit action, as the lists' own Export does: a file carries every
            // value a person typed into the agent, which is more than its page shows a reader.
            // Copy copies a draft as well as a published agent (`copyAgent`). Delete is not offered
            // while somebody else is editing it.
            allows={{
              share: mayShare(me, agent.created_by),
              export: allowed.edit,
              stop: published && allowed.stop,
              copy: allowed.copy,
              delete: allowed.delete && !heldByOther,
            }}
            onStopped={reload}
          />
        }
        below={below || undefined}
        flags={flags}
        chat={
          <ChatPanel
            agent={agent}
            canDraft={mayDraft}
            suggestDraft={fromEdit && (unpublished || dirty)}
            flush={autosave.flush}
            noModel={noModel || null}
            pollMs={pollMs}
            openThreadId={openThreadId}
            turnsWait={turnsWait}
            publishedMemory={version.isSuccess ? version.data.definition.memory?.conversation === true : version.isError ? null : undefined}
            request={chatRequest}
            formRun={formRunStarted}
            focusRequest={focusRequest}
            trace={runTrace}
            // Saving a run as a test writes the draft's tests: as the Tests section allows it.
            saveTest={canType && canEdit && agent.state === "draft" ? { ensureLock: takeLock } : null}
            // Explain is Chat's own (a view in Chat's place, oaf-ui#102); Run is in the head now.
            tools={null}
          />
        }
        editTop={
          <>
            {noModel}
            {lockNotices}
            {parked && (
              <KeptEdits
                holder={otherName(readOnlyHolder)}
                change={change}
                canSave={free || holding}
                onSave={() => void saveKept()}
                onDiscard={discardKept}
              />
            )}
            {conflict && <ConflictNotice theirs={conflict.agent} mine={mine} onKeepMine={keepMine} onUseTheirs={useTheirs} />}
            {state.kind === "offline" && (
              // Offline (F-093): the offline look, its icon and title, and what happens to the changes.
              <Banner tone="offline" data-testid="save-offline" title={t("agent_page.offline_title")}>
                <p className="text-fg-muted">{t("agent_page.offline_body")}</p>
              </Banner>
            )}
            {(state.kind === "error" || state.kind === "needs_confirmation") && (
              <div className="grid gap-2" data-testid="save-error">
                <ApiErrorMessage error={state.error} />
                <Button size="sm" variant="secondary" className="w-fit" onClick={() => void autosave.flush()}>
                  {t("agent_page.save_try_again")}
                </Button>
              </div>
            )}
            {canType && (
              <p className="text-sm text-fg-muted" data-testid="autosave-hint">
                {t(published && !unpublished ? "agent_page.autosave_hint_next_version" : "agent_page.autosave_hint")}
              </p>
            )}
            {/* Only when the button will show, and its room kept while its code loads: the section list under it
                does not move when it arrives, so a press on a section lands (oaf-ui#344). */}
            {mayBuildAgent(actions) && (
              <div className="flex min-h-control-sm flex-wrap items-center gap-2" role="group" aria-label={t("agents.profile.actions")}>
                <Suspense fallback={<span aria-hidden className="inline-block h-control-sm" />}>
                  <ChangeWithAssistantButton target={{ kind: "agent", id: agent.id }} />
                </Suspense>
              </div>
            )}
          </>
        }
        sections={sections}
        tabProps={tabProps}
        runTrace={runTrace}
        runs={<RunsView agent={agent} />}
        versions={
          <Suspense fallback={<Loading />}>
            <VersionsView agent={agent} memberNames={names.data} onLiveChanged={reload} />
          </Suspense>
        }
      />
    );
  }

  // The builder's split view (oaf-ui#20) keeps the profile as a page of tabs beside the assistant.
  return (
    <Page width="full">
      <PageHeader title={agent.name} leading={<AgentRobotAvatar agentId={agent.id} robotSeed={shownRobot} pictureFileId={agent.avatar_file_id} size={32} />}>
        {unpublished ? (
          <Badge tone="warning" icon={PencilLine} data-testid="unpublished-changes">
            {t("agents.profile.unpublished_changes")}
          </Badge>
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
        {/* No Explain here (oaf-ui#102): the builder's own conversation with the assistant is beside this
            view, and an explanation is never a modal. */}
        {/* One primary action on the page (#643): Run for a published agent, Publish for a draft. */}
        {editButton}
        {editable && (
          <>
            {saveButton}
            {dirty && <span className="text-sm text-fg-muted">{t("agents.profile.save_before_publish")}</span>}
          </>
        )}
        {draftActions(canPublish)}
        {runButton}
        {/* Unpublish, Copy and Delete wrap as one group at the row's end (OpenAgenticFramework#654):
            in Spanish the row is longer, and Delete had wrapped onto a line of its own. */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {/* Export needs the edit action, as the lists' own Export does: a file carries every
              value a person typed into the agent, which is more than its page shows a reader. */}
          {allowed.edit && (
            <Suspense fallback={null}>
              <ExportOne kind="agent" id={agent.id} size="sm" />
            </Suspense>
          )}
          {published && allowed.stop && <StopAgent agent={agent} onStopped={reload} />}
          {published && allowed.copy && <CopyAgent agent={agent} />}
          {/* Not while somebody else is editing it: deleting a draft out from under its holder. */}
          {allowed.delete && !heldByOther && <DeleteAgent agent={agent} />}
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
            <TabView tab={tab} props={tabProps} />
          </TabsContent>
        ))}
      </Tabs>
    </Page>
  );
}
