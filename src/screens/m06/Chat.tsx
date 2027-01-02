// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent page's chat** (S37, plan 2.3): a conversation with a published agent that remembers
 * its earlier turns.
 *
 * The memory is the service's, not this screen's (plan 2.1): a question is a `startRun` carrying the
 * conversation's `thread_key`, M09 loads the thread's turns into the run and, once the run has
 * **succeeded**, appends the question and the answer. So this screen never writes history. It reads
 * it with `listThreadMessages`, ordered by `seq` (M06: never by `created_at`), polls the run to its
 * end as the run page does, and then reads the history again. A run that failed added nothing, and
 * the screen says so rather than leaving the question on screen as if it had been kept.
 *
 * - **A new chat is a fresh UUID** as its key (M06 `thread_key`). It has no thread until its first
 *   run starts; the thread then appears in `listThreads` and is picked up by its key.
 * - **One run at a time per thread.** The send button is disabled while a run is in flight, and a
 *   `thread.busy` refusal (another tab, another device) is shown by its catalogue text.
 * - **Nothing is sent before the conversations are known.** Until `listThreads` answers, the default
 *   conversation is not decided, and a send then would start a new thread when the person meant to
 *   continue one. If the list cannot be read, the refusal is shown and only an explicit choice
 *   (New chat) opens the composer.
 * - **A conversation the address names is opened or reported missing, never swapped.** The run page's
 *   "Ask another question" names its thread (`?thread=`); if that thread cannot be found, the screen
 *   says so and waits for the person to pick one or start a new chat.
 * - **Only a terminal run status ends a turn.** A poll that fails or gives up is not an answer about
 *   the run: the turn stays in flight with its idempotency key, polling resumes with a bounded
 *   backoff and the screen says it is still checking. If the bound runs out, the key is kept, so
 *   sending the same message again picks the same run back up rather than starting a second one.
 * - **A turn that ended without succeeding says so with its status** (failed, timed out, cancelled),
 *   because nothing was added to the conversation for it.
 * - **A succeeded run's turns are waited for, bounded.** M09 writes `succeeded` first and appends the
 *   turns afterwards, so one read of the history right after the run ends can miss them. The history
 *   is read again (`TURNS_WAIT`) until it holds the run's answer — a message carries its `run_id` —
 *   and if the bound runs out the screen says so and offers a reload, rather than showing nothing.
 *   A run that did not succeed appended nothing, so nothing is waited for.
 * - **The chat holds the conversation; a run's steps are one line** (OpenAgenticFramework#608, as
 *   #600 did for the builder). A run stores each tool call as an assistant message with no text,
 *   then the tool's result; those are not bubbles. What one question set off is a single line
 *   ("Read 4 web pages · Show") before the answer, whose details list each step: the tool, what it
 *   was given, and whether it worked. No message with no text is ever drawn (`chatEntries`).
 * - **A JSON answer reads as structured** (`StructuredValue`, shared with the run page, #601): a
 *   reply that is a JSON object or list shows as fields or a table, with the JSON one click away.
 * - **Any other answer reads as markdown** (`ds/patterns/Markdown`, oaf-ui#116, #128), as on the run
 *   page and in the run card: headings, lists, tables, code and links, as text nodes only. The renderer
 *   is loaded when the chat mounts (`preloadMarkdown`); until it is in, the answer is its plain text.
 * - **A question is answered at once** (proposal v1 section 4.2): the moment it is sent, the person's
 *   bubble and the starting card (`RunStarting`) appear, while `startRun` is still out; once the run
 *   has an id, its turn shows the live status and what the agent is doing, read from the event stream
 *   with the poll as the fallback (`useLiveRun`).
 * - **The draft's conversations are not listed here** (slice C3b): a message to the draft (`DraftChat`)
 *   that remembers earlier messages names its thread `draft.<uuid>`, so this list, the published
 *   version's conversations, leaves those out.
 * - **A run that needs you is answered in its turn** (oaf-ui#108): the approval or form it waits on is
 *   drawn under the turn's status (`NeedsYouInCard`), so nobody leaves the chat to answer it.
 * - **Somebody else's thread is read-only.** A workspace admin may read every thread of an agent but
 *   write into none but their own (M06 section 2), so the ask box is not offered on one; sending its
 *   key would start a different thread, the admin's own, under the same name.
 */
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, MessageSquarePlus, RotateCcw, TimerOff } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { fileNames, readStoredTurn, withFiles, type FileRef } from "../../api/attachments";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { newId } from "../../api/ids";
import { walkPages } from "../../api/paging";
import { RUN_POLL_MS, useLiveRun } from "../../api/poll";
import { isRunOver, topLevelRun, type RunStatus } from "../../api/runs";
import { useApi, useMe } from "../../api/react";
import type { Run, Thread, ThreadMessage, ThreadPage } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { AttachFiles } from "../../ds/patterns/AttachFiles";
import { useAttachments, type Attachments } from "../../ds/patterns/useAttachments";
import { Banner } from "../../ds/patterns/Banner";
import { Loading, Skeleton } from "../../ds/patterns/Loading";
import { LockLine } from "../../ds/patterns/LockLine";
import { Markdown, preloadMarkdown } from "../../ds/patterns/Markdown";
import { StructuredValue } from "../../ds/patterns/StructuredValue";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { CancelNote, cancelNoteWords, LiveReadState, NeedsYouInCard, readTroubleWords, RunActivity, RunStarting, useReadTrouble } from "../m09/LiveRun";
import { useStartCancel } from "../m09/startCancel";
import { runStateWords, useRunLine, type LineNews } from "../m09/runLine";
import { answerOf } from "../m09/answer";
import { useWaitOn } from "../m09/conversationRun";
import { ICON_OF, RunStatusBadge, failureOf } from "../m09/runStatus";
import type { Agent } from "./agents";
import { useRunOrder, type RunTraceStore } from "./runTrace";
import { Composer } from "./Composer";
import { DraftRunSteps } from "./DraftRunSteps";
import { RunCardState } from "./ActivityLine";
import { useFollowLatest } from "./followLatest";
import { RUN_INPUT_FIELD } from "./runInput";
import { TURNS_WAIT, holdsAnswerOf, useTurnsWait, writeHistory, type TurnsWait } from "./turnsWait";
import { AgentRobotAvatar } from "../../ds/avatar";
import { addCatalogue } from "../../i18n/lazy";
import feedbackWords from "../../i18n/lazy/agentFeedback.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";

addCatalogue(feedbackWords);
addCatalogue(agentsScreenWords);

export { TURNS_WAIT, type TurnsWait };

/**
 * The composer's words and files kept above the conversation (oaf-ui#340), so they survive when the agent
 * page puts another conversation in its place; `held` is the words of a message sent before the panel
 * knew which conversation it is, as they were at the press, to go once it does (null: none held).
 */
export interface SharedComposer {
  text: string;
  onTextChange: Dispatch<SetStateAction<string>>;
  attachments: Attachments;
  held: string | null;
  onHeld(held: string | null): void;
}

/** `listThreads` a page at a time: the newest first, older ones on request. */
const THREADS_PAGE = 20;
/** `listThreadMessages` pages; the whole history is read, oldest first. */
const MESSAGES_PAGE = 200;

export const threadsKey = (agentId: string) => ["threads", agentId] as const;
export const threadMessagesKey = (threadId: string) => ["thread-messages", threadId] as const;

/**
 * How many times a turn's poll is started again after it stops without a terminal status, and the
 * longest wait between two starts. `usePolledRun` already retries a transient failure for two
 * minutes before it stops, so this bounds the whole wait at a few more minutes, never for ever.
 */
export const MAX_REPOLLS = 6;
const MAX_REPOLL_DELAY_MS = 30_000;
/** How many pages of conversations are read looking for one the address names (`?thread=`). */
const MAX_SEEK_PAGES = 10;

/** The key a draft conversation's thread starts with (`DraftChat`): not a conversation with the published version. */
export const DRAFT_THREAD_PREFIX = "draft.";

/** The picker's value for a conversation that has no thread yet. Thread ids are `thr_…`, so it cannot collide. */
const UNSAVED = "new";

/** Which conversation is on screen: its key, and its thread once it has one. */
type Selection = { key: string; threadId: string | null };

const freshChat = (): Selection => ({ key: newId(), threadId: null });

/**
 * The run a question started, polled until it ends. `onEnd` hears a **terminal** run, once; `onLost`
 * hears a poll that stopped without one (a refusal, or the poll giving up), which is not an ending.
 */
function InFlightTurn({
  runId,
  pollMs,
  checking,
  onEnd,
  onLost,
  trace,
  onLine,
  agent,
  cancelRequested = false,
  cancelFailed = false,
}: {
  runId: string;
  /** Who is working: the agent's avatar leads the card, as it leads the answer that replaces it. */
  agent: Pick<Agent, "id" | "avatar_seed" | "avatar_file_id">;
  pollMs: number;
  checking: boolean;
  /** What the chat's one status line says about this turn now. */
  onLine: (news: LineNews | null) => void;
  /** The agent page's diagram follows the latest run (oaf-ui#141, A9). */
  trace?: RunTraceStore;
  onEnd: (run: Run) => void;
  onLost: (error: ApiErrorBody | null) => void;
  /** Cancel run was pressed while it started (oaf-ui#99): Cancelling until it ends. */
  cancelRequested?: boolean;
  /** Cancel run was pressed but the service did not take the cancel: one line says so. */
  cancelFailed?: boolean;
}) {
  const t = useT();
  const { run, events, error, stopped, retrying, offline, transport } = useLiveRun(runId, { intervalMs: pollMs });
  const settled = useRef(false);
  // Its order among the page's runs, so a late read of it never takes the diagram from a newer run (oaf-ui#150).
  const order = useRunOrder();
  useEffect(() => {
    if (run) trace?.set({ run, events, order });
  }, [trace, run, events, order]);
  useEffect(() => {
    if (!stopped || settled.current) return;
    settled.current = true;
    if (run && isRunOver(run)) onEnd(run);
    else onLost(error);
  }, [stopped, run, error, onEnd, onLost]);
  const status = run?.status;
  // A run waiting for one of its steps is still the system at work, not a person's turn (oaf-ui#142, A2).
  const waitOn = useWaitOn(run, events);
  // Needs you is the one solid state (feedback states, waiting on a person B): no activity ring round it.
  const needsYou = status === "waiting" && waitOn !== "step";
  const lost = checking || retrying;
  // Queued and Starting say only their word (the mockup's waits on the system); a gerund gets the dots.
  const waits = status === "queued" || status === "starting";
  // The chat's one status line: the run's state, each new step, and a read in trouble, each once.
  const readTrouble = readTroubleWords(useReadTrouble(retrying, transport, stopped), pollMs, t);
  const trouble = checking ? t("agent_feedback.chat.still_checking") : readTrouble;
  const answered = run !== undefined && answerOf(run, events) !== null;
  const line = useRunLine({ run, events, waitOn, trouble, state: !run ? null : cancelRequested || cancelFailed ? cancelNoteWords(run, t, cancelFailed) : runStateWords(run, events, answered, waitOn, t) });
  useEffect(() => onLine(line), [line, onLine]);
  return (
    <li data-testid="chat-in-flight" className="grid gap-2">
      {/* The run card while the agent works (d-activity in-context agent chat): the neutral ring sweeping
          round it (a dashed ring under reduced motion), the 20 px spinner and the gerund with its dots. Never
          busy, and no live region of its own: the chat's one status line says what changes. */}
      <div data-testid="chat-run-card" data-run-status={status} className={needsYou ? "rounded-lg border border-border bg-surface" : "fb-sweep-ring"}>
        <div className="grid gap-2 p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <AgentRobotAvatar agentId={agent.id} robotSeed={agent.avatar_seed} pictureFileId={agent.avatar_file_id} size={20} />
            <span className="inline-flex">
              {needsYou && run && !cancelRequested ? (
                <RunStatusBadge status={run.status} />
              ) : cancelRequested && !lost ? (
                <RunCardState gerund>{t("ds.busy.cancelling")}</RunCardState>
              ) : (
                <RunCardState queued={status === "queued" ? ICON_OF.queued : undefined} gerund={lost || !waits}>
                  {lost ? t("agent_feedback.chat.still_checking") : waits ? t(`runs.status.${status}`) : t("agent_feedback.chat.working")}
                </RunCardState>
              )}
            </span>
            {/* Why it waits (a free slot, the agent getting ready, a step). While it works the gerund above says it, and
                the steps below name the tool in use: the supporting line would only repeat "Working on it". */}
            {run && !lost && status !== "running" && <RunActivity run={run} events={events} waitOn={waitOn} />}
            <Link href={`/runs/${encodeURIComponent(runId)}`} className="ml-auto inline-flex items-center gap-1 text-sm font-medium text-accent underline-offset-4 hover:underline">
              {t("agents.chat.open_run")}
              <ExternalLink aria-hidden className="size-3.5" />
            </Link>
          </div>
          {/* The stream dropped: Reconnecting (in the offline look when nobody answered), or Live updates paused
              once a stream that was in use fell back to the poll. The same line as the run page's. */}
          {(cancelRequested || cancelFailed) && <CancelNote run={run} failed={cancelFailed} />}
          <LiveReadState retrying={retrying} offline={offline} transport={transport} over={stopped} pollMs={pollMs} speak={false} />
          {/* The steps the run takes, as they come (F-006): the same compact list as a draft run's. */}
          {run && <DraftRunSteps run={run} events={events} pollMs={pollMs} />}
          {/* What the run asks of a person, answered here rather than on another page (oaf-ui#108). */}
          <NeedsYouInCard run={run} events={events} />
        </div>
      </div>
    </li>
  );
}

/** A step a run took: the tool, what it was given, and whether it worked (`null` while no result is stored). */
export interface ChatStep {
  name: string;
  input: unknown;
  ok: boolean | null;
}
export type ChatEntry = { kind: "message"; role: "user" | "assistant"; text: string; key: string } | { kind: "steps"; steps: ChatStep[]; key: string };

/**
 * The history as the chat draws it: the person's messages and the agent's words, and for each
 * question **one** entry for all the steps its run took, placed before the first words the agent
 * said after its first step (words said before any step stay above it), or after everything when it
 * said nothing after them. Tool results and messages with no text are never entries.
 */
export function chatEntries(history: readonly ThreadMessage[]): ChatEntry[] {
  const out: ChatEntry[] = [];
  // One question's stretch at a time: everything from a person's message to the next one.
  let stretch: ThreadMessage[] = [];
  const close = () => {
    const steps: ChatStep[] = [];
    const byCall = new Map<string, ChatStep>();
    let place = -1; // where the one steps line goes: before the first words said after a step
    const said: { at: number; m: ThreadMessage }[] = [];
    stretch.forEach((m, i) => {
      const before = steps.length;
      for (const part of m.parts) {
        if (part.type === "tool_call") {
          const step: ChatStep = { name: part.name, input: part.arguments, ok: null };
          byCall.set(part.id, step);
          steps.push(step);
        } else if (part.type === "tool_result") {
          const step = byCall.get(part.tool_call_id);
          if (step) step.ok = !part.is_error;
        }
      }
      if (m.role === "assistant" && m.text.trim() !== "") {
        // Steps already taken: the line goes before these words. Words that came with the first
        // call (said, then called): after them.
        if (place === -1 && before > 0) place = said.length;
        else if (place === -1 && steps.length > 0) place = said.length + 1;
        said.push({ at: i, m });
      }
    });
    if (steps.length > 0 && place === -1) place = said.length;
    said.forEach(({ m }, j) => {
      if (j === place) out.push({ kind: "steps", steps, key: `steps-${m.seq}` });
      out.push({ kind: "message", role: "assistant", text: m.text, key: `${m.seq}` });
    });
    if (steps.length > 0 && place === said.length) out.push({ kind: "steps", steps, key: `steps-end-${stretch[0]?.seq ?? 0}` });
    stretch = [];
  };
  for (const m of history) {
    if (m.role === "user") {
      close();
      if (m.text.trim() !== "") out.push({ kind: "message", role: "user", text: m.text, key: `${m.seq}` });
      continue;
    }
    stretch.push(m);
  }
  close();
  return out;
}

/** A reply that is a JSON object or list, parsed; anything else (prose, a bare number) is `undefined`. */
export function structuredReply(text: string): unknown {
  const trimmed = text.trim();
  if (!/^[[{]/.test(trimmed)) return undefined;
  try {
    const value: unknown = JSON.parse(trimmed);
    return value !== null && typeof value === "object" ? value : undefined;
  } catch {
    return undefined;
  }
}

/** What a step was given, in a few words: the address it read when it has one, else its input. */
function stepTarget(input: unknown): string {
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const record = input as Record<string, unknown>;
    for (const key of ["url", "path", "query", "q"]) if (typeof record[key] === "string") return record[key] as string;
  }
  return input === undefined ? "" : JSON.stringify(input);
}

function StepsLine({ steps }: { steps: ChatStep[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  const one = steps.every((s) => s.name === steps[0].name) ? steps[0].name : null;
  // Words for a tool everybody's agents use; any other mix is counted as steps.
  const summary = one === "web.fetch" ? t("agents.chat.steps_web_fetch", { count: steps.length }) : t("agents.chat.steps", { count: steps.length });
  return (
    <li data-testid="chat-steps" className="grid gap-1 text-xs text-fg-muted">
      <div className="flex flex-wrap items-center gap-2">
        <span>{summary}</span>
        <span aria-hidden>·</span>
        <Button variant="link" size="sm" className="h-auto px-0 text-xs" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          {open ? t("agents.chat.steps_hide") : t("agents.chat.steps_show")}
        </Button>
      </div>
      {open && (
        <ol id={id} className="grid gap-1 rounded-md border border-border p-2">
          {steps.map((step, i) => (
            <li key={i} className="flex flex-wrap items-baseline gap-x-2 text-fg">
              <code className="font-mono">{step.name}</code>
              <span className="min-w-0 break-all text-fg-muted">{stepTarget(step.input)}</span>
              <span>{step.ok === null ? t("agents.chat.step_pending") : step.ok ? t("agents.chat.step_ok") : t("agents.chat.step_failed")}</span>
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

function Turn({ role, text, files, agent }: { role: ThreadMessage["role"]; text: string; files?: readonly FileRef[]; agent?: Pick<Agent, "id" | "avatar_seed" | "avatar_file_id"> }) {
  const t = useT();
  const structured = role === "assistant" ? structuredReply(text) : undefined;
  const names = fileNames(files);
  return (
    <li data-role={role} className={role === "user" ? "grid justify-items-end gap-stack-xs" : "grid gap-stack-xs"}>
      {role !== "user" && agent ? (
        // Who answers: the agent's avatar (decorative) before the same word as before.
        <span className="flex items-center gap-inline-sm text-xs font-medium text-fg-muted">
          <AgentRobotAvatar agentId={agent.id} robotSeed={agent.avatar_seed} pictureFileId={agent.avatar_file_id} size={20} />
          {t("agents.chat.agent")}
        </span>
      ) : (
        <span className="text-xs font-medium text-fg-muted">{role === "user" ? t("agents.chat.you") : t("agents.chat.agent")}</span>
      )}
      {structured !== undefined ? (
        <div className="max-w-full rounded-lg border border-border px-3 py-2">
          <StructuredValue value={structured} label={t("agents.chat.agent")} />
        </div>
      ) : role === "user" ? (
        // Files sent with no words (a run started from the API): only their names, no empty bubble.
        text !== "" && <p className="max-w-[85%] rounded-lg bg-surface-muted px-3 py-2 text-sm whitespace-pre-wrap text-fg">{text}</p>
      ) : (
        // No bubble for the answer (COMPONENTS.md "User message / Answer"): markdown at reading width.
        <Markdown source={text} testId="chat-answer-markdown" />
      )}
      {names !== null && <p className="max-w-[85%] text-xs text-fg-muted wrap-anywhere">{t("attach_files.sent", { names })}</p>}
    </li>
  );
}

/** A turn from the history: the person's own reads as it did in flight, its files by name (oaf-ui#275). */
function StoredTurn({ role, text, agent }: { role: "user" | "assistant"; text: string; agent: Pick<Agent, "id" | "avatar_seed" | "avatar_file_id"> }) {
  const said = role === "user" ? readStoredTurn(text) : { text, files: [] };
  return <Turn role={role} text={said.text} files={said.files} agent={agent} />;
}

export function Chat({
  agent,
  pollMs = RUN_POLL_MS,
  openThreadId = null,
  turnsWait = TURNS_WAIT,
  context,
  placeholder,
  trace,
  composer: shared,
  hold = false,
}: {
  agent: Agent;
  /** The composer's words and files kept by the agent page's panel, so they outlive this conversation. */
  composer?: SharedComposer;
  /** The panel does not yet know whether this is the conversation to send to: a message is held. */
  hold?: boolean;
  pollMs?: number;
  openThreadId?: string | null;
  turnsWait?: TurnsWait;
  /** The empty box's hint: on the agent page, that a message runs the published version. */
  placeholder?: string;
  /** Where the latest run is, for the agent page's diagram. */
  trace?: RunTraceStore;
  /** Where a message goes ("To: Published v3"), when the panel offers more than one target. */
  context?: string;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const me = useMe();
  // The answers' renderer, fetched as the panel opens so the history arrives already drawn.
  useEffect(preloadMarkdown, []);

  const threads = useInfiniteQuery({
    queryKey: threadsKey(agent.id),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: ThreadPage) => last.next_cursor ?? undefined,
    queryFn: async ({ pageParam }): Promise<ThreadPage> => {
      const { data, error } = await client.GET("/v1/agents/{agent_id}/threads", {
        params: { path: { agent_id: agent.id }, query: { limit: THREADS_PAGE, cursor: pageParam } },
      });
      if (!data) throw error;
      return data;
    },
  });
  const threadList: Thread[] = threads.data?.pages.flatMap((p) => p.items).filter((th) => !th.thread_key.startsWith(DRAFT_THREAD_PREFIX)) ?? [];

  /**
   * `null` until the person chooses. Then the conversation the address names (`?thread=`, from the
   * run page's "Ask another question") if it can be found, otherwise the newest of the person's own,
   * so opening the page — or reloading it — lands on the conversation they were having.
   */
  const [chosen, setChosen] = useState<Selection | null>(null);
  const [blank] = useState(freshChat);
  /**
   * What opens by default, before the person chooses: the conversation the address names, or else
   * the newest one **this person created** (an admin also sees other people's, newest first, so the
   * first page may hold none of theirs). Either may be on a later page, so pages are read on, at
   * most `MAX_SEEK_PAGES`, until it is found.
   */
  const target = openThreadId !== null ? threadList.find((th) => th.id === openThreadId) : threadList.find((th) => th.creator_user_id === me.user_id);
  const seeking = chosen === null && target === undefined && threads.isSuccess && threads.hasNextPage && (threads.data?.pages.length ?? 0) < MAX_SEEK_PAGES;
  const { fetchNextPage, isFetching } = threads;
  const pagesRead = threads.data?.pages.length ?? 0;
  useEffect(() => {
    // Gated on *any* fetch of the list, not only a next page: a whole-list refetch (a remount, an
    // invalidation) makes `fetchNextPage` a no-op while it runs, and an effect keyed on the next
    // page alone would then never run again — the walk stalled after two pages that way.
    if (seeking && !isFetching) void fetchNextPage({ cancelRefetch: false });
  }, [seeking, isFetching, pagesRead, fetchNextPage]);
  /**
   * The address named a conversation that is not there (or not within the pages read). **Nothing
   * else is opened in its place**: a question typed here would go to a conversation the person did
   * not ask for. The picker and New chat stay, and the composer waits for one of them.
   */
  const missing = chosen === null && openThreadId !== null && threads.isSuccess && target === undefined && !seeking;
  const selection: Selection = chosen ?? (target ? { key: target.thread_key, threadId: target.id } : blank);
  /**
   * Whether the conversation on screen is decided. Until the list has answered (and the default
   * conversation has been looked for), the default is a guess, and a send would start a thread.
   * A list that failed, or a named conversation that is missing, decides nothing: only an explicit
   * choice does.
   */
  const decided = threads.isError ? chosen !== null : threads.isSuccess && !seeking && !missing;
  // A new chat's thread exists once its first run has started; it is found by its key among the
  // caller's own threads (another person's thread may carry the same key — keys are per creator).
  const resolved = selection.threadId ?? threadList.find((th) => th.thread_key === selection.key && th.creator_user_id === me.user_id)?.id ?? null;
  const thread = threadList.find((th) => th.id === resolved) ?? null;
  const readOnly = thread !== null && thread.creator_user_id !== me.user_id;

  const readMessages = async (threadId: string, signal?: AbortSignal): Promise<ThreadMessage[]> => {
    const rows = await walkPages(async (cursor) => {
      const { data, error } = await client.GET("/v1/threads/{thread_id}/messages", {
        params: { path: { thread_id: threadId }, query: { limit: MESSAGES_PAGE, cursor } },
        signal,
      });
      if (!data) throw error;
      return data;
    });
    // The service answers in `seq` order; sorting again costs nothing and holds the rule even
    // across a page boundary.
    return [...rows].sort((a, b) => a.seq - b.seq);
  };
  const messages = useQuery({
    queryKey: threadMessagesKey(resolved ?? ""),
    enabled: resolved !== null,
    queryFn: () => readMessages(resolved!),
  });
  /** The bounded wait for a succeeded run's turns, called off if the conversation on screen changes. */
  const turns = useTurnsWait({
    activeKey: selection.key,
    read: readMessages,
    store: (threadId, rows) => writeHistory(queryClient, threadMessagesKey(threadId), rows),
    bound: turnsWait,
  });

  const [ownQuestion, setOwnQuestion] = useState("");
  const question = shared?.text ?? ownQuestion;
  const setQuestion = shared?.onTextChange ?? setOwnQuestion;
  const ownAttachments = useAttachments({ kind: "agent", id: agent.id });
  const attachments = shared?.attachments ?? ownAttachments;
  const held = shared?.held ?? null;
  const [sending, setSending] = useState(false);
  /** What is being sent while `startRun` is out: shown as the person's bubble at once. */
  const [outgoing, setOutgoing] = useState<string | null>(null);
  /** The turn being worked on; `attempt` restarts its poll, `checking` says a poll was lost. */
  const [inFlight, setInFlight] = useState<{
    runId: string;
    question: string;
    files: readonly FileRef[];
    threadKey: string;
    attempt: number;
    checking: boolean;
    /** Cancel run was pressed while it started (oaf-ui#99). */
    cancelRequested: boolean;
    /** Cancel run was pressed and the service did not take the cancel. */
    cancelFailed: boolean;
  } | null>(null);
  /**
   * A message whose start is unclear (Cancel run pressed, no answer): its bubble and the card with Check again
   * stay, while the box is free again with its words (oaf-ui#99).
   */
  const [unclearTurn, setUnclearTurn] = useState<{ question: string; files: readonly FileRef[] } | null>(null);
  /** Cancel run while the start is out (oaf-ui#99, option B). */
  const starting = useStartCancel();
  /** A turn whose cancel landed after it had already answered: its answer stays, and the line says so. */
  const [finishedFirst, setFinishedFirst] = useState<Run | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  // The chat's one status line: what the turn in flight says, kept once its card has gone.
  const [line, setLine] = useState<LineNews | null>(null);
  /** How the last turn ended when it did not succeed: its status, and why when the run says. */
  const [turnEnd, setTurnEnd] = useState<{ status: RunStatus; error: ApiErrorBody | null; question: string | null; files: readonly FileRef[]; run?: Run; cancelRequested?: boolean } | null>(null);
  /** A turn whose ending could not be confirmed after every restart of its poll. */
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  /** A succeeded turn whose answer had not reached the history when the wait ran out. */
  const [late, setLate] = useState<{ threadId: string; runId: string } | null>(null);
  const repollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** False once the screen is gone, so a wait for a run's turns stops reading. */
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(repollTimer.current);
    };
  }, []);
  /**
   * The `Idempotency-Key` of the question pending in each conversation, by thread key: minted once
   * and kept while the question and its files stand, so a repeated press is the same run rather than a second one
   * (as on try-an-agent). **One per conversation**, so a turn whose ending could not be confirmed
   * keeps its key while the person talks elsewhere, and coming back to resend it resumes that run.
   */
  const asking = useRef(new Map<string, { input: string; key: string }>());

  const version = agent.current_version ?? null;
  const canAsk = version !== null && !readOnly && decided;
  const busy = sending || inFlight !== null;
  // The conversation keeps its latest answer in view while the person is at its end (N4).
  const conversationBox = useRef<HTMLDivElement>(null);
  const { follow } = useFollowLatest(conversationBox);

  const choose = (next: Selection) => {
    // The picker is disabled while a turn is in flight, so this clears nothing today; if that ever
    // changes, the turn (and its wait, called off by the key change) stays with its conversation.
    setInFlight(null);
    setChosen(next);
    setError(null);
    setTurnEnd(null);
    setFinishedFirst(null);
    setUnclearTurn(null);
    starting.begin();
    setUnconfirmed(null);
    setLate(null);
  };

  /** Sends `text` and the attached files (or, for a turn that timed out and is tried again, its own: `given`). */
  const send = async (text: string = question, given?: readonly FileRef[]) => {
    if (!canAsk || busy || text.trim() === "") return;
    // Not yet known to be the conversation that answers (oaf-ui#340): the message waits, its words as
    // they are now; words typed while it waits are the next message, as while any message is sending.
    if (hold && shared) {
      shared.onHeld(text);
      return;
    }
    // Sending is a choice to see the reply: the view goes to the end and follows it (N4).
    follow();
    // A new send: what the last one left (a press, an unclear card) is put away (oaf-ui#99).
    starting.begin();
    setUnclearTurn(null);
    setSending(true);
    setOutgoing(text);
    setError(null);
    setTurnEnd(null);
    setFinishedFirst(null);
    setUnconfirmed(null);
    setLate(null);
    turns.cancel();
    const threadKey = selection.key;
    try {
      const files = given ?? (await attachments.upload());
      if (files === null) return;
      const input = withFiles({ [RUN_INPUT_FIELD]: text }, files)!;
      // The same words with other files are another question, so the whole input decides the key.
      const body = JSON.stringify(input);
      let pending = asking.current.get(threadKey);
      if (pending?.input !== body) {
        pending = { input: body, key: newId() };
        asking.current.set(threadKey, pending);
      }
      const key = pending.key;
      const {
        data: run,
        error: refused,
        cancelRequested,
        cancelFailed,
        skipped,
        unclear,
      } = await starting.start(
        () =>
          client.POST("/v1/runs", {
            // A header on the public route that the published document does not declare (oaf-api's
            // `StartRunBody` note), so it goes as a plain request header rather than a typed parameter.
            // Check again (oaf-ui#99) sends this same request with this same key.
            headers: { "Idempotency-Key": key },
            body: topLevelRun({
              definition: { kind: "agent", id: agent.id, version },
              input,
              thread_key: threadKey,
              test: false,
            }),
          }),
        (started) => started.id,
        {
          // A send of these same words still out from before (unclear) is the same run by this key: this send takes it over.
          key,
          // Unclear at first, then found (Check again, or the first answer after all): it is cancelled already,
          // and its turn takes the place of the unclear card.
          onLate: (late) => {
            setUnclearTurn(null);
            setChosen({ key: threadKey, threadId: resolved });
            setInFlight({ runId: late.data.id, question: text, files, threadKey, attempt: 0, checking: false, cancelRequested: late.cancelRequested, cancelFailed: late.cancelFailed });
            void queryClient.invalidateQueries({ queryKey: threadsKey(agent.id) });
            void queryClient.invalidateQueries({ queryKey: ["runs"] });
          },
          // Unclear at first, then the service said no: nothing started, so the card goes and the refusal shows.
          onRefused: (late) => {
            setUnclearTurn(null);
            setError(asErrorBody(late));
          },
        },
      );
      // Cancelled before the request went out: nothing was sent, and the words stay in the box.
      if (skipped) return;
      // Unclear: the box is free again with the words in it; the card stays with Check again.
      if (unclear) return void setUnclearTurn({ question: text, files });
      if (!run) throw refused;
      // Pinned from here on: the conversation is this key's, even if it was the default selection.
      setChosen({ key: threadKey, threadId: resolved });
      setInFlight({ runId: run.id, question: text, files, threadKey, attempt: 0, checking: false, cancelRequested, cancelFailed });
      // The run opened the thread; read the list so the new conversation can be found by its key.
      void queryClient.invalidateQueries({ queryKey: threadsKey(agent.id) });
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      // A press that never reached a start (the files did not upload) goes with this send.
      starting.end();
      setSending(false);
      setOutgoing(null);
    }
  };

  // A message held while the panel read the version goes once it turned out to be this conversation's,
  // after the commit; StrictMode's second run of the effect cancels the first one's send.
  const sendNow = useRef(send);
  useLayoutEffect(() => {
    sendNow.current = send;
  });
  const onHeld = shared?.onHeld;
  useEffect(() => {
    if (held === null || hold) return;
    const timer = setTimeout(() => {
      onHeld?.(null);
      void sendNow.current(held);
    });
    return () => clearTimeout(timer);
  }, [held, hold, onHeld]);

  /** A poll stopped without a terminal status: not an ending. Poll again later, a bounded number of times. */
  const onLost = (pollError: ApiErrorBody | null) => {
    const current = inFlight;
    if (!current) return;
    if (current.attempt >= MAX_REPOLLS) {
      // Out of patience, not out of the operation: the key stays, so sending the same message again
      // answers with this same run rather than starting another.
      setUnconfirmed(current.runId);
      setError(pollError);
      setInFlight(null);
      return;
    }
    setInFlight({ ...current, checking: true });
    clearTimeout(repollTimer.current);
    repollTimer.current = setTimeout(
      () => setInFlight((now) => (now && now.runId === current.runId ? { ...now, attempt: now.attempt + 1 } : now)),
      Math.min(pollMs * 2 ** current.attempt, MAX_REPOLL_DELAY_MS),
    );
  };

  const onEnd = async (run: Run) => {
    const threadId = run.thread_id ?? resolved;
    const sent = inFlight;
    const threadsRead = queryClient.invalidateQueries({ queryKey: threadsKey(agent.id) });
    if (run.status === "succeeded" && threadId) {
      // M09 marks the run succeeded and then appends its turns, so one read can come back without
      // them. Read until the answer is there, bounded, before letting go of the in-flight turn, so
      // the question does not vanish and reappear between the two.
      const outcome = await turns.wait(threadId, run.id, sent?.threadKey ?? selection.key);
      // Called off (another conversation, or the screen went): this turn changes nothing on screen.
      if (outcome === "cancelled" || !mounted.current) return;
      if (outcome === "late") setLate({ threadId, runId: run.id });
      // A new chat's thread is found in the list by its key; give that read a moment, never longer.
      await Promise.race([threadsRead.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, turnsWait.pollMs))]);
      if (!mounted.current) return;
    } else {
      // A run that did not succeed appended nothing, so there is nothing to wait for.
      await Promise.all([threadsRead, threadId ? queryClient.invalidateQueries({ queryKey: threadMessagesKey(threadId) }) : Promise.resolve()]);
    }
    // The run has ended either way, so the key is spent: sending the same words again is a new
    // operation. Keeping it after a failure would have the service replay the failed run rather
    // than start another.
    if (sent) asking.current.delete(sent.threadKey);
    // The box is cleared only if it still holds what was sent: words typed while the agent worked
    // are the person's next message, not something to throw away.
    if (run.status === "succeeded") {
      setQuestion((now) => (sent && now === sent.question ? "" : now));
      if (sent) attachments.clear(sent.files);
      if (sent?.cancelRequested) setFinishedFirst(run);
    } else setTurnEnd({ status: run.status, error: failureOf(run), question: sent?.question ?? null, files: sent?.files ?? [], run, cancelRequested: sent?.cancelRequested });
    setInFlight(null);
  };

  // Under the box (oaf-ui#99): held while a cancelled start stops; once it stopped, or is unclear, the words are
  // back in the box (said only while the box still holds them).
  const stopping = (sending && (starting.view.phase === "cancelling" || starting.view.phase === "checking")) || (inFlight?.cancelRequested ?? false);
  const handedBack =
    (unclearTurn !== null && question === unclearTurn.question) ||
    (turnEnd?.cancelRequested === true && turnEnd.status === "cancelled" && question === turnEnd.question);
  const composerNote = stopping ? t("runs.live.start_cancel.hold") : handedBack ? t("runs.live.start_cancel.back_in_box") : null;

  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const label = (th: Thread) =>
    t(th.creator_user_id === me.user_id ? "agents.chat.started" : "agents.chat.started_other", { time: date.format(new Date(th.created_at)) });
  const history = resolved === null ? [] : (messages.data ?? []);
  // Shown until the history holds the late answer (a reload, or any later read, brings it).
  const lateShown = late !== null && late.threadId === resolved && !holdsAnswerOf(messages.data, late.runId);
  // The history is being read: the list of conversations, or the messages of the one on screen.
  const loadingHistory = inFlight === null && outgoing === null && (threads.isPending || (resolved !== null && messages.isPending));
  const refusal = threads.isError ? asErrorBody(threads.error) : messages.isError ? asErrorBody(messages.error) : null;

  return (
    <section aria-label={t("agents.page.chat")} className="grid gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1">
          <span id="chat-conversation" className="text-sm text-fg-muted">
            {t("agents.chat.conversation")}
          </span>
          <Select
            value={missing ? "" : (resolved ?? UNSAVED)}
            disabled={busy}
            onValueChange={(v) => {
              const picked = threadList.find((th) => th.id === v);
              if (picked) choose({ key: picked.thread_key, threadId: picked.id });
            }}
          >
            <SelectTrigger aria-labelledby="chat-conversation" className="w-72">
              <SelectValue placeholder={t("agents.chat.choose")} />
            </SelectTrigger>
            <SelectContent>
              {resolved === null && !missing && <SelectItem value={UNSAVED}>{t("agents.chat.unsaved")}</SelectItem>}
              {threadList.map((th) => (
                <SelectItem key={th.id} value={th.id}>
                  {label(th)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {threads.hasNextPage && (
          <Button variant="ghost" size="sm" busy={threads.isFetchingNextPage} busyLabel={t("ds.busy.loading")} onClick={() => void threads.fetchNextPage()}>
            {t("agents.chat.more")}
          </Button>
        )}
        {/* Held while the agent answers, saying why (feedback states, 7a). */}
        <div className="ml-auto">
          <Button variant="secondary" disabled={threads.isPending} disabledReason={busy ? t("ds.disabled.busy") : undefined} onClick={() => choose(freshChat())}>
            <MessageSquarePlus aria-hidden />
            {t("agents.chat.new_chat")}
          </Button>
        </div>
      </div>

      {refusal && <ApiErrorMessage error={refusal} />}
      {missing && (
        <Banner tone="danger" urgent data-testid="chat-missing" title={t("agents.chat.not_found")} />
      )}

      <div ref={conversationBox} className="rounded-lg border border-border bg-surface p-4">
        {loadingHistory ? (
          // The conversation is being read (feedback states, loading A): nothing for 300 ms, then the bar,
          // the label and the shape of a few turns.
          <Loading
            data-testid="chat-loading"
            thing={t("agent_feedback.chat.loading_thing")}
            skeleton={
              <div className="grid gap-3">
                <Skeleton className="ml-auto h-8 w-1/2" />
                <Skeleton className="h-3 w-5/6" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            }
          />
        ) : history.length === 0 && inFlight === null && outgoing === null && unclearTurn === null ? (
          <p className="text-sm text-fg-muted">{t("agents.chat.empty")}</p>
        ) : (
          <ol aria-label={t("agents.chat.history")} className="grid gap-3">
            {chatEntries(history).map((entry) => (entry.kind === "steps" ? <StepsLine key={entry.key} steps={entry.steps} /> : <StoredTurn key={entry.key} role={entry.role} text={entry.text} agent={agent} />))}
            {(outgoing ?? unclearTurn?.question ?? null) !== null && inFlight === null && (
              <>
                <Turn role="user" text={outgoing ?? unclearTurn?.question ?? ""} />
                <li>
                  {/* The same card from the send to an unclear start, so the focus it holds stays (oaf-ui#99). */}
                  <RunStarting cancel={starting.view} />
                </li>
              </>
            )}
            {inFlight && (
              <>
                <Turn role="user" text={inFlight.question} files={inFlight.files} />
                <InFlightTurn
                  key={`${inFlight.runId}:${inFlight.attempt}`}
                  runId={inFlight.runId}
                  pollMs={pollMs}
                  checking={inFlight.checking}
                  onEnd={(run) => void onEnd(run)}
                  onLost={onLost}
                  trace={trace}
                  onLine={setLine}
                  agent={agent}
                  cancelRequested={inFlight.cancelRequested}
                  cancelFailed={inFlight.cancelFailed}
                />
              </>
            )}
          </ol>
        )}
      </div>

      {/* Mounted with the chat and filled as a turn moves, so each change is heard; never inside a busy part. */}
      <p role="status" className="sr-only" data-testid="chat-live-line">
        {line && <span key={line.key}>{line.words}</span>}
      </p>

      {turnEnd && (
        <div data-testid="chat-turn-end" className="grid gap-1">
          {turnEnd.status === "timed_out" ? (
            // Timed out is a warning of its own (approved 7c, 8): a limit stopped the turn, nothing broke, and
            // the main action is Try again, which sends the same message.
            // A note: the chat's status line has said the limit already.
            <Banner
              tone="warning"
              icon={TimerOff}
              note
              data-testid="chat-timed-out"
              title={<RunStatusBadge status={turnEnd.status} arrived />}
              actions={
                turnEnd.question !== null && canAsk ? (
                  <Button size="sm" variant="secondary" onClick={() => void send(turnEnd.question ?? "", turnEnd.files)}>
                    <RotateCcw aria-hidden />
                    {t("ds.retry")}
                  </Button>
                ) : undefined
              }
            >
              <p>{t("agent_feedback.chat.timed_out")}</p>
            </Banner>
          ) : (
            <>
              {turnEnd.error && <ApiErrorMessage error={turnEnd.error} />}
              <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
                {/* The outcome just arrived: a failure draws its X in with one ring. */}
                <RunStatusBadge status={turnEnd.status} arrived />
                {t("agents.chat.not_added")}
              </p>
              {/* Cancelled while it started (oaf-ui#99): it stopped as soon as it started; the words are back in the box. */}
              {turnEnd.cancelRequested && turnEnd.run && <CancelNote run={turnEnd.run} />}
            </>
          )}
        </div>
      )}
      {/* The cancel landed after the answer: the answer stays, and the line says why it was not cancelled. */}
      {finishedFirst && <CancelNote run={finishedFirst} />}
      {lateShown && (
        // F-041: a warning in its tone, with Reload busy while it reads.
        <Banner
          tone="warning"
          data-testid="chat-turns-late"
          actions={
            <Button variant="secondary" size="sm" busy={messages.isFetching} busyLabel={t("ds.busy.loading")} onClick={() => void messages.refetch()}>
              {t("agents.chat.reload")}
            </Button>
          }
        >
          <p>{t("agents.chat.turns_late")}</p>
        </Banner>
      )}
      {unconfirmed && (
        // F-041: the turn's ending could not be confirmed, a warning with the way to the run.
        <Banner
          tone="warning"
          data-testid="chat-unconfirmed"
          actions={
            <Link href={`/runs/${encodeURIComponent(unconfirmed)}`} className="inline-flex items-center gap-1 text-sm font-medium text-accent underline-offset-4 hover:underline">
              {t("agents.chat.open_run")}
              <ExternalLink aria-hidden className="size-3.5" />
            </Link>
          }
        >
          <p>{t("agents.chat.unconfirmed")}</p>
        </Banner>
      )}
      {error && <ApiErrorMessage error={error} />}

      {/* Blocked (F-088): the lock in its tone, and the words say why there is no message box. */}
      {version === null ? (
        <div>
          <LockLine data-testid="chat-blocked" message={t("agents.chat.not_published")} />
        </div>
      ) : readOnly ? (
        <div>
          <LockLine data-testid="chat-blocked" message={t("agents.chat.read_only")} />
        </div>
      ) : (
        <Composer
          label={t("agent_page.chat.composer_label", { name: agent.name })}
          value={question}
          onChange={setQuestion}
          onSend={() => void send()}
          disabled={!decided}
          busy={busy || held !== null}
          sending={sending || held !== null}
          context={context}
          placeholder={placeholder}
          attach={<AttachFiles attachments={attachments} disabled={!decided || busy || held !== null} />}
          note={composerNote}
        />
      )}
    </section>
  );
}
