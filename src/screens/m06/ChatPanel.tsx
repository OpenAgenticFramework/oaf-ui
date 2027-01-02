// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One Chat for the published version and the draft** (slice C3b; proposal v1 section 4.1, decisions 1,
 * 2 and 15; COMPONENTS.md "Chat target"): the Chat tab of the agent page's panel.
 *
 * - **The target selector "Published vN | Draft"** is a radio group above the conversation. Draft is
 *   offered to whoever may edit and test the agent; a never-published (or stopped) agent has only the
 *   draft, and whoever only uses the agent never sees the selector. The choice is **remembered per
 *   agent** (`localStorage`), and each target keeps its own conversation (both stay mounted).
 * - **It never switches by itself.** Coming from Edit with changes that are not published, a line
 *   suggests the draft ("Send to Draft"); the person picks it.
 * - **A publish under a draft conversation keeps it** (oaf-ui#141). A message to the draft pins the target
 *   there, so when the agent turns published meanwhile (a publish approved in the builder lands minutes
 *   later) the conversation stays in view, and a line says which version is live, with the way to it.
 * - **One message = one run** either way, with the live feedback of `LiveRun` (Starting…, its status and
 *   what it is doing, the answer). To the published version a message is a `startRun` in a remembered
 *   conversation (`Chat`). To the draft it is `startAgentTestRun` (`POST /v1/agents/{id}/test-runs`): a
 *   test run on a snapshot of the draft as saved, after the pending autosave is written (section 3.3),
 *   so the run uses what the person sees. That call takes a `thread_key`: a draft whose conversation
 *   memory is on keeps one per draft conversation (`draft.<uuid>`), so it remembers earlier messages;
 *   with memory off each message stands on its own, and the panel says so.
 * - **A published version that does not remember the conversation** (`memory.conversation` off) gets
 *   the same one-message-one-run conversation (`RunChat`), each message a `startRun` with no thread, and
 *   says it does not remember earlier messages: the thread-keeping `Chat` would only be refused
 *   (`agent.memory_off`). Run in the panel's head opens this Chat for an agent without an input form (`focusRequest`).
 * - **The composer repeats the target** ("To: Published v3" / "To: Draft"), and the draft's has its own
 *   frame, never colour alone.
 * - **Testing is here, never in a modal** (slice C3c; decision 20). Edit › Tests asks for Chat (`request`):
 *   the target becomes Draft, the message is put in the composer and the composer takes focus; it is sent
 *   only when the person chose to run a saved test ("Run in Chat"). A draft run shows its steps in its turn
 *   (`DraftRunSteps`, compact), links to its page, and tells the diagram where it is (`trace`); one that is
 *   done can be kept as a saved test ("Save as test") by whoever may write tests.
 * - **A run started with the input form is a turn here too** (decision 20: never in a modal). "Run…" in
 *   the panel's head closes its dialog once the run has an id and hands it over (`formRun`): the target
 *   becomes the published version, and the run is a live turn above its conversation, what was sent as
 *   the person's words, with the same compact steps, link and diagram path as a draft run.
 * - **Explain is a view of Chat, never a modal** (oaf-ui#102; decision 20). "Explain" (for whoever may talk to
 *   the assistant) shows the explanation in Chat's place, so the diagram stays beside it, as a node's details
 *   do; "Back to Chat" returns to the conversations, which stay mounted meanwhile, and focus goes back to
 *   Explain. The explanation is kept for the visit (`ExplainSession`). A request for Chat (a test, a run of the
 *   input form) shows Chat again.
 */
import { useQueryClient } from "@tanstack/react-query";
import { CircleCheck, FilePen, MessageSquarePlus, PencilLine, Save } from "lucide-react";
import { memo, Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { fileNames, withFiles, type FileRef } from "../../api/attachments";
import { newId } from "../../api/ids";
import { RUN_POLL_MS } from "../../api/poll";
import { useApi } from "../../api/react";
import { topLevelRun, type Run, type RunEvent, type RunStatus } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Segmented } from "../../ds/components/segmented";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { AttachFiles } from "../../ds/patterns/AttachFiles";
import { useAttachments } from "../../ds/patterns/useAttachments";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import liveRunWords from "../../i18n/lazy/liveRun.json";
import agentTestsWords from "../../i18n/lazy/agentTests.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { LiveRunCard, RunStarting } from "../m09/LiveRun";
import { useStartCancel, type StartView, type UnclearReason } from "../m09/startCancel";

/** An earlier message's unclear start, once a newer message took the card's place: no Check again, the way to Runs. */
const staleUnclear = (reason: UnclearReason | undefined): StartView => ({ phase: "unknown", onCancel: () => {}, reason });
import { ExplainButton, ExplainChatView, useExplainSession } from "../m15/ExplainPanel";
import { useTestsChanged } from "./agentTests";
import type { Agent } from "./agents";
import { Chat, DRAFT_THREAD_PREFIX, type SharedComposer, type TurnsWait } from "./Chat";
import { Composer } from "./Composer";
import { useFollowLatest } from "./followLatest";
import { DraftRunSteps } from "./DraftRunSteps";
import { RUN_INPUT_FIELD } from "./runInput";
import type { StartedRun } from "./RunAgent";
import { useRunOrder, type RunTraceStore } from "./runTrace";
import { AgentRobotAvatar } from "../../ds/avatar";

addCatalogue(liveRunWords);
addCatalogue(agentTestsWords);
addCatalogue(agentsScreenWords);

/** Edit › Tests asking for Chat: the draft, with this message in the composer, sent when `send`. */
export interface ChatRequest {
  message: string;
  send: boolean;
  at: number;
}

/** Run or Try asking for Chat: the target named, its message box focused; new by its `at`. */
export interface FocusRequest {
  target: "published" | "draft";
  at: number;
}

/** How long a focus request waits for its message box to be there and enabled (the conversation is read first). */
const FOCUS_WAIT_MS = 5_000;

/**
 * Puts focus on the message box under `root` once it is there and takes typing: the published conversation reads its
 * threads before its box is enabled. Gives up after `FOCUS_WAIT_MS`, or as soon as the person presses a key or points
 * somewhere while it waits (focus never moves without their doing, rev-351 P3-4); returns the way to stop waiting.
 */
export function focusComposerWhenReady(root: HTMLElement, testId: string): () => void {
  const find = () => root.querySelector<HTMLTextAreaElement>(`[data-testid="${testId}"] form[data-testid="composer"] textarea:not(:disabled)`);
  const tryFocus = () => {
    const box = find();
    if (!box || box.closest("[hidden]")) return false;
    box.focus();
    return document.activeElement === box;
  };
  if (tryFocus()) return () => undefined;
  const observer = new MutationObserver(() => {
    if (tryFocus()) stop();
  });
  const timer = window.setTimeout(() => stop(), FOCUS_WAIT_MS);
  // Anything the person does after the press that asked for it wins (a key, or a press elsewhere); the page's own
  // focus moves while Chat opens (the sheet rising, the tab shown) do not count.
  const elsewhere = () => stop();
  document.addEventListener("keydown", elsewhere, true);
  document.addEventListener("pointerdown", elsewhere, true);
  const stop = () => {
    observer.disconnect();
    window.clearTimeout(timer);
    document.removeEventListener("keydown", elsewhere, true);
    document.removeEventListener("pointerdown", elsewhere, true);
  };
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "hidden"] });
  return stop;
}

/** A run the input form ("Run…") started, handed to Chat; new by its `at`. */
export type FormRun = StartedRun & { at: number };

/** Keeping a draft run as a saved test: the edit lock is taken first (`ensureLock`). */
export interface SaveTest {
  ensureLock?: () => Promise<boolean>;
}

// The panel re-renders with each keystroke in Edit (the suggestion reads the draft's changes); the
// published conversation does not, since its props do not change with it.
const PublishedChatView = memo(PublishedChat);

export type ChatTarget = "published" | "draft";

const storageKey = (agentId: string) => `oaf.chatTarget.${agentId}`;

/** The target this person last chose for this agent, if any. */
export function rememberedTarget(agentId: string): ChatTarget | null {
  try {
    const value = window.localStorage.getItem(storageKey(agentId));
    return value === "published" || value === "draft" ? value : null;
  } catch {
    return null;
  }
}

function remember(agentId: string, target: ChatTarget): void {
  try {
    window.localStorage.setItem(storageKey(agentId), target);
  } catch {
    // Private mode or a full store: the choice holds for this visit only.
  }
}

export function ChatPanel({
  agent,
  canDraft,
  suggestDraft,
  flush,
  noModel,
  tools,
  pollMs = RUN_POLL_MS,
  openThreadId = null,
  turnsWait,
  publishedMemory,
  request,
  trace,
  saveTest = null,
  formRun,
  focusRequest,
}: {
  agent: Agent;
  /** Run (or Try) in the panel's head: this target, its message box focused (the person asked for it). */
  focusRequest?: FocusRequest;
  /** A run the input form started: a turn of the published version. */
  formRun?: FormRun;
  /** A request from Edit › Tests (slice C3c): Chat on Draft with a message ready. */
  request?: ChatRequest;
  /** Where the latest draft run is, for the diagram. */
  trace?: RunTraceStore;
  /** A finished draft run can be saved as a test: whoever may write tests now. */
  saveTest?: SaveTest | null;
  /** Whether the published version remembers the conversation; `undefined` while it is read, `null` if it could not be. */
  publishedMemory?: boolean | null;
  /** This person may edit and test the agent: the draft is a target. */
  canDraft: boolean;
  /** Chat was entered from Edit with changes that are not published: suggest the draft. */
  suggestDraft: boolean;
  /** Writes the pending autosave, so a message to the draft runs what the person sees. */
  flush(): Promise<void>;
  /** The "no model" notice, shown above the draft's conversation. */
  noModel: ReactNode;
  /** Beside Explain: actions of Chat's own (none on the agent page now: Run is in the panel's head). */
  tools: ReactNode;
  pollMs?: number;
  openThreadId?: string | null;
  turnsWait?: TurnsWait;
}) {
  const t = useT();
  const id = useId();
  const version = agent.state === "published" ? (agent.current_version ?? null) : null;
  const targets: ChatTarget[] = [...(version !== null ? (["published"] as const) : []), ...(canDraft ? (["draft"] as const) : [])];
  // The run page's "Ask another question" names a published conversation (`?thread=`): open that one.
  const [choice, setChoice] = useState<ChatTarget | null>(() => (openThreadId !== null ? "published" : rememberedTarget(agent.id)));
  const target: ChatTarget = choice !== null && targets.includes(choice) ? choice : (targets[0] ?? "published");
  const [draftShown, setDraftShown] = useState(target === "draft");
  if (target === "draft" && !draftShown) setDraftShown(true);
  const pick = (next: ChatTarget) => {
    setChoice(next);
    remember(agent.id, next);
    setPublishedUnder(null);
  };
  // The version changing under a conversation with the draft (a publish approved in the builder lands
  // while a draft run is going) never takes the person away from it: a message to the draft pins the
  // target (`onSent`), and a line says what was published, with the way to talk to it.
  const [publishedUnder, setPublishedUnder] = useState<number | null>(null);
  const [seenVersion, setSeenVersion] = useState(version);
  if (version !== seenVersion) {
    setSeenVersion(version);
    setPublishedUnder(version !== null && target === "draft" ? version : null);
  }
  const draftSent = useCallback(() => setChoice((now) => now ?? "draft"), []);
  // Explain in Chat's place (oaf-ui#102); back to Chat puts focus on Explain again.
  const explainSession = useExplainSession("agent", agent.id);
  const [explaining, setExplaining] = useState(false);
  const [explainClosed, setExplainClosed] = useState(0);
  const explainButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (explainClosed > 0) explainButton.current?.focus();
  }, [explainClosed]);
  // A request from Edit › Tests moves the target to Draft once, while rendering (the person asked for it).
  const [seenRequest, setSeenRequest] = useState<number | undefined>(undefined);
  if (request && request.at !== seenRequest) {
    setSeenRequest(request.at);
    setExplaining(false);
    if (canDraft && choice !== "draft") pick("draft");
  }
  // Run or Try in the head: that target, once, while rendering; the box takes focus after (below).
  const [seenFocus, setSeenFocus] = useState<number | undefined>(undefined);
  if (focusRequest && focusRequest.at !== seenFocus) {
    setSeenFocus(focusRequest.at);
    setExplaining(false);
    if (targets.includes(focusRequest.target) && choice !== focusRequest.target) pick(focusRequest.target);
  }
  const root = useRef<HTMLDivElement>(null);
  const focusAt = focusRequest?.at;
  const focusTarget = focusRequest?.target;
  useEffect(() => {
    if (focusAt === undefined || !root.current) return;
    return focusComposerWhenReady(root.current, focusTarget === "draft" ? "chat-draft" : "chat-published");
  }, [focusAt, focusTarget]);
  // A run of the input form is the published version's: Chat shows that target, and keeps the run.
  const [formRuns, setFormRuns] = useState<FormRun[]>([]);
  if (formRun && !formRuns.some((r) => r.at === formRun.at)) {
    setFormRuns([...formRuns, formRun]);
    setExplaining(false);
    if (version !== null && choice !== "published") pick("published");
  }
  const several = targets.length > 1;
  const publishedLabel = version !== null ? t("agent_page.chat.target_published", { version }) : "";

  return (
    <div ref={root} data-chat-target={target} data-explaining={explaining || undefined}>
      {explaining && (
        <Suspense fallback={<Loading />}>
          <ExplainChatView
            session={explainSession}
            onBack={() => {
              setExplaining(false);
              setExplainClosed((n) => n + 1);
            }}
          />
        </Suspense>
      )}
      <div className="grid gap-3" hidden={explaining}>
        <div className="flex flex-wrap items-center gap-2 empty:hidden" role="group" aria-label={t("agents.page.chat")}>
          {/* Explain (oaf-ui#21): a conversation with the assistant about this agent; it changes nothing. */}
          <ExplainButton ref={explainButton} onOpen={() => setExplaining(true)} />
          {tools}
        </div>
        {several && (
          <Segmented
            label={t("agent_page.chat.target_group")}
            data-testid="chat-target"
            name={`${id}-target`}
            value={target}
            onValueChange={pick}
            // What each target is (the live version, the draft), as the status badges draw them.
            options={targets.map((x) => (x === "published" ? { value: x, label: publishedLabel, icon: CircleCheck } : { value: x, label: t("agent_page.chat.target_draft"), icon: FilePen }))}
          />
        )}
        {several && suggestDraft && target === "published" && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted" data-testid="suggest-draft">
            <PencilLine aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">{t("agent_page.chat.suggest_draft")}</span>
            <Button size="sm" variant="ghost" onClick={() => pick("draft")}>
              {t("agent_page.chat.suggest_pick")}
            </Button>
          </p>
        )}
        {(version !== null || !canDraft) && (
          <div hidden={target !== "published"} data-testid="chat-published">
            {formRuns.length > 0 && <FormRunTurns runs={formRuns} pollMs={pollMs} trace={trace} />}
            <PublishedChatView
              agent={agent}
              version={version}
              publishedMemory={publishedMemory}
              pollMs={pollMs}
              openThreadId={openThreadId}
              turnsWait={turnsWait}
              trace={trace}
              context={several ? t("agent_page.chat.to_published", { version: version ?? "" }) : undefined}
              placeholder={version !== null ? t("agent_page.chat.run_placeholder", { version }) : undefined}
            />
          </div>
        )}
        {canDraft && draftShown && (
          <div hidden={target !== "draft"} data-testid="chat-draft">
            {!several && <p className="mb-3 text-sm text-fg-muted">{t("agent_page.chat.draft_only")}</p>}
            <div role="status" className="empty:hidden mb-3">
              {publishedUnder !== null && (
                <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted" data-testid="published-under">
                  <CircleCheck aria-hidden className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1">{t("agent_page.chat.published_under", { version: publishedUnder })}</span>
                  <Button size="sm" variant="ghost" onClick={() => pick("published")}>
                    {t("agent_page.chat.published_under_pick", { version: publishedUnder })}
                  </Button>
                </p>
              )}
            </div>
            <RunChat
              agent={agent}
              version={null}
              remembers={agent.memory?.conversation === true}
              flush={flush}
              pollMs={pollMs}
              notice={noModel}
              context={t("agent_page.chat.to_draft")}
              request={request}
              trace={trace}
              saveTest={saveTest}
              onSent={draftSent}
            />
          </div>
        )}
      </div>
    </div>
  );
}

const COMPOSER = 'form[data-testid="composer"]';

/** Focus in the composer: the box (or Send, which hands over to it), or another control by its name. */
type ComposerFocus = "box" | { control: string };

/** A control's name as people hear it, to find its twin in the composer that replaces it. */
function controlName(button: HTMLButtonElement): string {
  return button.getAttribute("aria-label") ?? button.textContent ?? "";
}

function composerFocus(target: EventTarget): ComposerFocus | null {
  if (!(target instanceof Element) || target.closest(COMPOSER) === null) return null;
  if (target instanceof HTMLTextAreaElement || (target instanceof HTMLButtonElement && target.type === "submit")) return "box";
  return target instanceof HTMLButtonElement ? { control: controlName(target) } : null;
}

/**
 * **The published version's conversation, whichever it turns out to be** (oaf-ui#340). Until the version
 * is read (`publishedMemory` undefined) it is the thread-keeping `Chat`; a version that does not remember
 * then gets `RunChat` in its place (a version that could not be read, `null`, keeps `Chat`, as before). The words and files in the composer are kept here, above both, so
 * the swap carries them over instead of dropping them with the conversation that goes. A message sent
 * before the version is read is held, the composer showing it is sending, and goes once it is known:
 * with a thread to a version that remembers, as its own run to one that does not. Focus in the box or on
 * Send moves to the box that replaces it; focus on another of the composer's controls (Attach files, a
 * file's Remove) moves to the same control in the composer that replaces it.
 */
function PublishedChat({
  agent,
  version,
  publishedMemory,
  pollMs,
  openThreadId,
  turnsWait,
  trace,
  context,
  placeholder,
}: {
  agent: Agent;
  version: number | null;
  /** The empty box's hint: a message runs this published version (Run in the panel's head opens it). */
  placeholder?: string;
  publishedMemory?: boolean | null;
  pollMs: number;
  openThreadId: string | null;
  turnsWait?: TurnsWait;
  trace?: RunTraceStore;
  context?: string;
}) {
  const [text, setText] = useState("");
  const attachments = useAttachments({ kind: "agent", id: agent.id });
  const [held, setHeld] = useState<string | null>(null);
  const composer = { text, onTextChange: setText, attachments, held, onHeld: setHeld };
  const runChat = publishedMemory === false && version !== null;
  // Where the person is in the composer. In the box or on Send, the box that replaces it takes the focus,
  // caret at the end, so the next keys land in it; on another control (Attach files, a file's Remove), the
  // same control in the new composer does. Focus moving to another element, or to nothing (a click on a
  // blank part of the page), is a choice; the composer going away is not.
  const frame = useRef<HTMLDivElement>(null);
  const inComposer = useRef<ComposerFocus | null>(null);
  useLayoutEffect(() => {
    const was = inComposer.current;
    const form = frame.current?.querySelector<HTMLFormElement>(COMPOSER);
    const active = document.activeElement;
    if (!was || !form || (active !== null && active !== document.body)) return;
    if (was === "box") {
      const box = form.querySelector("textarea");
      box?.focus();
      box?.setSelectionRange(box.value.length, box.value.length);
    } else [...form.querySelectorAll("button")].find((button) => controlName(button) === was.control)?.focus();
  }, [runChat]);
  return (
    // `contents`: no box of its own, so the composer's dock keeps the conversation as its frame.
    <div
      ref={frame}
      className="contents"
      onFocus={(e) => {
        inComposer.current = composerFocus(e.target);
      }}
      onBlur={(e) => {
        if (e.relatedTarget !== null) {
          inComposer.current = null;
          return;
        }
        // Focus to nothing: the person left (the element is still there, and no longer focused) or the
        // composer went with its conversation (the element is gone). A window losing focus keeps it focused.
        const left = e.target;
        queueMicrotask(() => {
          if (left.isConnected && document.activeElement !== left) inComposer.current = null;
        });
      }}
    >
      {runChat ? (
        <RunChat agent={agent} version={version} remembers={false} pollMs={pollMs} trace={trace} context={context} composer={composer} placeholder={placeholder} />
      ) : (
        <Chat
          agent={agent}
          pollMs={pollMs}
          openThreadId={openThreadId}
          turnsWait={turnsWait}
          trace={trace}
          context={context}
          composer={composer}
          placeholder={placeholder}
          hold={publishedMemory === undefined && version !== null}
        />
      )}
    </div>
  );
}

interface DraftTurn {
  key: string;
  question: string;
  runId: string | null;
  error: ApiErrorBody | null;
  over: boolean;
  /** The files sent with it, once uploaded: Try again sends the same ones. */
  files: readonly FileRef[];
  /** The run's status as last read (Save as test waits for "succeeded"). */
  status?: RunStatus;
  /** Cancel run was pressed while it started (oaf-ui#99). */
  cancelRequested?: boolean;
  /** Cancel run was pressed and the service did not take the cancel. */
  cancelFailed?: boolean;
  /** Cancel run was pressed and no answer said whether the run started: the card stays, the box is free. */
  unclear?: boolean;
  unclearReason?: UnclearReason;
}

/**
 * A conversation of runs held on screen: each message one run, shown as it happens. To the draft
 * (`version` null) a message is a test run of the draft as saved (`startAgentTestRun`), after the pending
 * autosave; to a published version that does not remember, a `startRun` with no thread. The turns are
 * this visit's (a draft changes between them, so an earlier answer is of an earlier draft); a draft that
 * remembers the conversation is sent its thread, so the agent itself sees the earlier messages.
 */
export function RunChat({
  agent,
  version,
  remembers,
  flush,
  pollMs = RUN_POLL_MS,
  notice,
  context,
  placeholder,
  request,
  trace,
  saveTest = null,
  onSent,
  composer: shared,
}: {
  agent: Agent;
  /** The empty box's hint for a published version (the draft has its own). */
  placeholder?: string;
  /** The composer's words and files kept by the panel, so they outlive this conversation (oaf-ui#340). */
  composer?: SharedComposer;
  /** A message was sent: the conversation now has something to keep. */
  onSent?: () => void;
  request?: ChatRequest;
  trace?: RunTraceStore;
  saveTest?: SaveTest | null;
  /** The published version a message runs, or `null` for the draft. */
  version: number | null;
  remembers: boolean;
  flush?: () => Promise<void>;
  pollMs?: number;
  notice?: ReactNode;
  context?: string;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const draft = version === null;
  const [threadKey, setThreadKey] = useState(() => `${DRAFT_THREAD_PREFIX}${newId()}`);
  const [turns, setTurns] = useState<DraftTurn[]>([]);
  const [ownQuestion, setOwnQuestion] = useState("");
  const question = shared?.text ?? ownQuestion;
  const setQuestion = shared?.onTextChange ?? setOwnQuestion;
  const ownAttachments = useAttachments({ kind: "agent", id: agent.id });
  const attachments = shared?.attachments ?? ownAttachments;
  const [sending, setSending] = useState(false);
  /** Cancel run while the start is out (oaf-ui#99, option B). */
  const starting = useStartCancel();
  const busy = sending || turns.some((turn) => turn.runId !== null && !turn.over);
  const update = (key: string, change: Partial<DraftTurn>) => setTurns((all) => all.map((turn) => (turn.key === key ? { ...turn, ...change } : turn)));
  const settled = useCallback((key: string) => setTurns((all) => all.map((turn) => (turn.key === key ? { ...turn, over: true } : turn))), []);
  const composer = useRef<HTMLTextAreaElement>(null);
  // The conversation keeps its latest answer in view while the person is at its end (N4).
  const conversationBox = useRef<HTMLDivElement>(null);
  const { follow } = useFollowLatest(conversationBox);
  // The latest turn is the one the diagram follows.
  const latest = useRef<string | null>(null);
  const progress = useCallback(
    (key: string, run: Run, events: readonly RunEvent[], order: number) => {
      if (latest.current === key) trace?.set({ run, events, order });
      setTurns((all) => (all.some((turn) => turn.key === key && turn.status !== run.status) ? all.map((turn) => (turn.key === key ? { ...turn, status: run.status } : turn)) : all));
    },
    [trace],
  );

  /** Sends `text`, with the files attached now unless the turn brings its own (`given`: Try again, a saved test). */
  const send = async (text: string = question, given?: readonly FileRef[]) => {
    if (busy || text.trim() === "") return;
    // Sending is a choice to see the reply: the view goes to the end and follows it (N4).
    follow();
    const key = newId();
    latest.current = key;
    trace?.set(null);
    // A new send: what the last one left (a press, an unclear card) is put away (oaf-ui#99).
    starting.begin();
    setSending(true);
    setTurns((all) => [...all, { key, question: text, runId: null, error: null, over: false, files: given ?? [] }]);
    onSent?.();
    try {
      const files = given ?? (await attachments.upload());
      // The files did not go (the attachments say why): no run, so no turn; the words stay in the box.
      if (files === null) return void setTurns((all) => all.filter((turn) => turn.key !== key));
      update(key, { files });
      const input = withFiles({ [RUN_INPUT_FIELD]: text }, files)!;
      // Unclear at first, then found (the first answer after all, or Check again): cancelled already, shown in its turn.
      const onLate = (late: { cancelRequested: boolean; cancelFailed: boolean; endedFirst: boolean }, runId: string) =>
        update(key, { runId, unclear: false, cancelRequested: late.cancelRequested, cancelFailed: late.cancelFailed });
      // Unclear at first, then the service said no: nothing started, and the turn says why.
      const onRefused = (late: unknown) => update(key, { unclear: false, error: asErrorBody(late), over: true });
      let runId: string;
      let outcome: { cancelRequested: boolean; cancelFailed: boolean; endedFirst: boolean };
      if (draft) {
        // What the person sees is what runs: the change still waiting for its pause is written first.
        await flush?.();
        // A test run takes no key, so it is never sent again on its own: an unclear start points to Runs.
        const started = await starting.start(
          () =>
            client.POST("/v1/agents/{agent_id}/test-runs", {
              params: { path: { agent_id: agent.id } },
              body: { input, ...(remembers ? { thread_key: threadKey } : {}) },
            }),
          (data) => data.run_id,
          { replay: false, stale: true, onLate: (late) => onLate(late, late.data.run_id), onRefused },
        );
        if (started.skipped) return void setTurns((all) => all.filter((turn) => turn.key !== key));
        if (started.unclear) return void update(key, { unclear: true, unclearReason: started.reason });
        if (!started.data) throw started.error;
        runId = started.data.run_id;
        outcome = started;
      } else {
        // One key per message, so a double press is one run (as Chat and Run do); Check again (oaf-ui#99) reuses it.
        const started = await starting.start(
          () =>
            client.POST("/v1/runs", {
              headers: { "Idempotency-Key": key },
              body: topLevelRun({ definition: { kind: "agent", id: agent.id, version }, input, test: false }),
            }),
          (data) => data.id,
          // Each message has its own key, so nothing is taken over; each turn hears of its own run, even an earlier one.
          { key, stale: true, onLate: (late) => onLate(late, late.data.id), onRefused },
        );
        if (started.skipped) return void setTurns((all) => all.filter((turn) => turn.key !== key));
        if (started.unclear) return void update(key, { unclear: true, unclearReason: started.reason });
        if (!started.data) throw started.error;
        runId = started.data.id;
        outcome = started;
      }
      update(key, { runId, cancelRequested: outcome.cancelRequested, cancelFailed: outcome.cancelFailed });
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      // A cancelled message stays in the box, ready to send again (oaf-ui#99); one that ended first answered,
      // so its words go as any answered message's do (as in Chat).
      if (outcome.cancelRequested && !outcome.endedFirst) return;
      // Words typed while it started are the next message, not something to throw away.
      setQuestion((now) => (now === text ? "" : now));
      if (!given) attachments.clear(files);
    } catch (thrown) {
      update(key, { error: asErrorBody(thrown), over: true });
    } finally {
      // A press that never reached a start goes with this send.
      starting.end();
      setSending(false);
    }
  };

  // Edit › Tests asked for Chat: the message goes in the composer (while rendering, once per request),
  // which then takes focus; "Run in Chat" of a saved test sends it too.
  const [seenRequest, setSeenRequest] = useState<number | null>(null);
  if (request && request.at !== seenRequest) {
    setSeenRequest(request.at);
    setQuestion(request.message);
  }
  const sendNow = useRef(send);
  useLayoutEffect(() => {
    sendNow.current = send;
  });
  useEffect(() => {
    if (!request) return;
    const box = composer.current;
    if (box) {
      box.focus();
      box.setSelectionRange(request.message.length, request.message.length);
    }
    if (!request.send) return;
    // After this render's commit; StrictMode's second run of the effect cancels the first one's send.
    const timer = setTimeout(() => void sendNow.current(request.message, []));
    return () => clearTimeout(timer);
  }, [request]);
  // A message sent before the version was read (oaf-ui#340) goes now, after this render's commit;
  // StrictMode's second run of the effect cancels the first one's send.
  const held = shared?.held ?? null;
  const onHeld = shared?.onHeld;
  useEffect(() => {
    if (held === null) return;
    const timer = setTimeout(() => {
      onHeld?.(null);
      void sendNow.current(held);
    });
    return () => clearTimeout(timer);
  }, [held, onHeld]);

  // Under the box (oaf-ui#99): held while a cancelled start stops; once it stopped, or is unclear, the words are
  // back in the box (said only while the box still holds them).
  const last = turns.at(-1);
  const stopping = (sending && (starting.view.phase === "cancelling" || starting.view.phase === "checking")) || turns.some((turn) => turn.cancelRequested && turn.runId !== null && !turn.over);
  const handedBack = last !== undefined && question === last.question && (last.unclear === true || (last.cancelRequested === true && last.status === "cancelled"));
  const composerNote = stopping ? t("runs.live.start_cancel.hold") : handedBack ? t("runs.live.start_cancel.back_in_box") : null;

  const restart = () => {
    starting.begin();
    latest.current = null;
    trace?.set(null);
    setTurns([]);
    setThreadKey(`${DRAFT_THREAD_PREFIX}${newId()}`);
  };

  return (
    <section aria-label={draft ? t("agent_page.chat.draft_conversation") : t("agents.page.chat")} className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-fg-muted" data-testid={draft ? "draft-memory" : "chat-memory"}>
          {t(remembers ? "agent_page.chat.draft_memory_on" : "agent_page.chat.draft_memory_off")}
        </p>
        {/* Held while the agent answers, saying why (feedback states, 7a); with nothing said yet there is nothing to restart. */}
        <Button variant="secondary" size="sm" disabled={!busy && turns.length === 0} disabledReason={busy ? t("ds.disabled.busy") : undefined} onClick={restart}>
          <MessageSquarePlus aria-hidden />
          {t("agents.chat.new_chat")}
        </Button>
      </div>
      {notice}
      <div ref={conversationBox} className="rounded-lg border border-border bg-surface p-4">
        {turns.length === 0 ? (
          <p className="text-sm text-fg-muted">{draft ? t("agent_page.chat.draft_empty") : t("agent_page.chat.published_empty", { version })}</p>
        ) : (
          <ol aria-label={t("agents.chat.history")} className="grid gap-3">
            {turns.map((turn) => (
              <li key={turn.key} className="grid gap-2" data-testid={draft ? "draft-turn" : "chat-turn"}>
                <div className="grid justify-items-end gap-stack-xs">
                  <span className="text-xs font-medium text-fg-muted">{t("agents.chat.you")}</span>
                  <p className="max-w-[85%] rounded-lg bg-surface-muted px-3 py-2 text-sm whitespace-pre-wrap text-fg">{turn.question}</p>
                  <SentFiles files={turn.files} />
                </div>
                {turn.runId ? (
                  <TurnRunCard
                    turn={turn.key}
                    progress={progress}
                    runId={turn.runId}
                    pollMs={pollMs}
                    onSettled={(run) => {
                      settled(turn.key);
                      // The cancel came too late and the run answered: its words go, as in Chat.
                      if (turn.cancelRequested && run?.status === "succeeded") setQuestion((now) => (now === turn.question ? "" : now));
                    }}
                    // A run a limit stopped offers to send the same message again (approved 7c, F-055).
                    onTryAgain={() => send(turn.question, turn.files)}
                    // The steps under the running turn, to the draft and to a published version alike (F-006).
                    steps={(run, events) => <DraftRunSteps run={run} events={events} pollMs={pollMs} />}
                    answerLeading={<AgentRobotAvatar agentId={agent.id} robotSeed={agent.avatar_seed} pictureFileId={agent.avatar_file_id} size={20} />}
                    actions={draft && saveTest && turn.status === "succeeded" ? <SaveRunAsTest agentId={agent.id} runId={turn.runId} ensureLock={saveTest.ensureLock} /> : undefined}
                    cancelRequested={turn.cancelRequested}
                    cancelFailed={turn.cancelFailed}
                  />
                ) : turn.error ? (
                  <ApiErrorMessage error={turn.error} />
                ) : (
                  // The latest send's card follows its start; an earlier unclear one stays as it was left, pointing to Runs.
                  <RunStarting cancel={turn.key === turns.at(-1)?.key ? starting.view : staleUnclear(turn.unclearReason)} />
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
      <Composer
        label={draft ? t("agent_page.chat.composer_label_draft", { name: agent.name }) : t("agent_page.chat.composer_label", { name: agent.name })}
        value={question}
        onChange={setQuestion}
        onSend={() => void send()}
        inputRef={composer}
        // A message held before the swap (oaf-ui#340) waits for its timer: Send and the files wait with it.
        attach={<AttachFiles attachments={attachments} disabled={busy || held !== null} />}
        note={composerNote}
        busy={busy || held !== null}
        sending={sending || held !== null}
        context={context}
        draft={draft}
        placeholder={draft ? t("agent_page.chat.draft_placeholder") : placeholder}
      />
    </section>
  );
}

/** The files that went with a message, by name, under it. */
function SentFiles({ files }: { files: readonly FileRef[] }) {
  const t = useT();
  const names = fileNames(files);
  return names === null ? null : <p className="max-w-[85%] text-xs text-fg-muted wrap-anywhere">{t("attach_files.sent", { names })}</p>;
}

/** "Save as test" under a finished draft run: its input, and its output's fields as the expected values. */
function SaveRunAsTest({ agentId, runId, ensureLock }: { agentId: string; runId: string; ensureLock?: () => Promise<boolean> }) {
  const t = useT();
  const client = useApi();
  const changed = useTestsChanged(agentId);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (ensureLock && !(await ensureLock())) return;
      const { data, error: refused } = await client.POST("/v1/agents/{agent_id}/tests/from-run", {
        params: { path: { agent_id: agentId } },
        body: { run_id: runId },
      });
      if (!data) throw refused;
      setSaved(data.name);
      await changed();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" onClick={() => void save()} busy={busy} busyLabel={t("ds.busy.saving")} disabled={saved !== null}>
          <Save aria-hidden />
          {t("agents.tests.save_as_test")}
        </Button>
        {saved && (
          <p role="status" className="text-sm text-fg-muted">
            {t("agents.tests.saved_as", { name: saved })}
          </p>
        )}
      </div>
      {error && <ApiErrorMessage error={error} />}
    </div>
  );
}

/**
 * **A turn's run card, with one progress listener for all its renders** (oaf-ui#150): a card hears its run
 * again whenever its listener changes, so an inline listener made each render of the panel write every
 * turn's run to the diagram again. Here the listener is kept per turn, until `progress` changes. It also
 * tells `progress` its run's `order` (`useRunOrder`), so a late read of an older run is left out.
 */
export function TurnRunCard<K>({
  turn,
  progress,
  ...card
}: Omit<ComponentProps<typeof LiveRunCard>, "onProgress"> & { turn: K; progress: (turn: K, run: Run, events: readonly RunEvent[], order: number) => void }) {
  const order = useRunOrder();
  const onProgress = useCallback((run: Run, events: readonly RunEvent[]) => progress(turn, run, events, order), [progress, turn, order]);
  return <LiveRunCard {...card} onProgress={onProgress} />;
}

/**
 * The runs started with the input form, each a turn: what was sent (by field) as the person's words, and
 * the run live with its compact steps and the way to its page. The latest one is the diagram's.
 */
function FormRunTurns({ runs, pollMs, trace }: { runs: FormRun[]; pollMs: number; trace?: RunTraceStore }) {
  const t = useT();
  const latest = runs.at(-1)?.at;
  const progress = useCallback(
    (at: number, run: Run, events: readonly RunEvent[], order: number) => {
      if (at === latest) trace?.set({ run, events, order });
    },
    [latest, trace],
  );
  return (
    <ol aria-label={t("agent_page.chat.form_runs")} className="mb-3 grid gap-3 rounded-lg border border-border bg-surface p-4">
      {runs.map((r) => (
        <li key={r.at} className="grid gap-2" data-testid="form-run-turn">
          <div className="grid justify-items-end gap-stack-xs">
            <span className="text-xs font-medium text-fg-muted">{t("agent_page.chat.form_run_you")}</span>
            <p className="max-w-[85%] rounded-lg bg-surface-muted px-3 py-2 text-sm whitespace-pre-wrap text-fg">{r.summary || t("agent_page.chat.form_run_no_input")}</p>
          </div>
          <TurnRunCard
            turn={r.at}
            progress={progress}
            runId={r.runId}
            pollMs={pollMs}
            steps={(run, events) => <DraftRunSteps run={run} events={events} pollMs={pollMs} />}
            cancelRequested={r.cancelRequested}
            cancelFailed={r.cancelFailed}
          />
        </li>
      ))}
    </ol>
  );
}
