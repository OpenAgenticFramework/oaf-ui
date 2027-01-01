// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One conversation with the assistant** (M15 section 3; design 7.3): its turns, one line per tool
 * call it made, and the box to answer in. Home shows it after onboarding; the builder's split view
 * (oaf-ui#20) puts it in its left half.
 *
 * - **The memory is the service's.** A message is `sendAssistantMessage` (the run's next input); the
 *   screen never writes turns. It reads them with `listAssistantTurns`, ordered by `seq`, and reads
 *   again every second, for a bounded time, while the conversation itself says an answer is due:
 *   the message just sent is not stored yet, or the person's last message has no reply after it.
 * - **A conversation is private to its user.** The service lets a workspace admin read somebody
 *   else's and never write in it (M15 section 3), so the answer box is offered only to the
 *   conversation's own user; anybody else reading it is told whose it is not, and that only they
 *   can write. `listRoles` without `assistant.converse` gets no box either.
 * - **Tool calls are detail on demand.** Outside a builder each one is a line in words ("Created the
 *   agent", never the tool's id: `toolLabel`) with its arguments one click away; a technical reader
 *   sees the arguments open by default (M15 rule 3, through `DetailOnDemand`).
 * - **In a builder the chat holds the conversation, and the log holds the steps**
 *   (OpenAgenticFramework#600). With `onShowSteps`, a turn's tool calls are not chat entries: what
 *   the assistant did with one input (a message, or an approval) is one line ("12 steps · Show") that
 *   brings the builder's log into view, placed before the reply it led to.
 * - **The platform's approval signal is not the person's message.** An approval reaches the run as
 *   the input `{"approved_action_id": …}`, stored as a user turn; it reads as a small line, "You
 *   approved: <the request>", never as a "You" bubble holding JSON (`approvalOf`). An action nobody
 *   was asked about (`answered_by_kind = "setting"`) reads "Approved automatically", with the rule
 *   that approved it when the builder's events name it (OpenAgenticFramework#611, `approvalRules`).
 * - A closed conversation (its run ended) says so and offers a new one. While an answer is awaited
 *   the conversation itself is read too, so a run that fails says "The assistant stopped" and why,
 *   instead of the working line for good (oaf-api#599, `AssistantStopped`).
 * - **A builder is never a dead end** (OpenAgenticFramework#53): after its run ended, for whatever
 *   reason and with whatever code, Try again is offered for the last message and the box stays, and what
 *   is sent from it opens a new conversation about the same agent or workflow (`useSendInNew`).
 */
import { useIsMutating, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMe, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { MOBILE_QUERY, useMediaQuery } from "../../ds/components/layoutShared";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { sendOnEnter, sendShortcuts, useEnterSends } from "../../ds/components/sendOnEnter";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { DetailOnDemand } from "../../ds/patterns/DetailOnDemand";
import { LockLine } from "../../ds/patterns/LockLine";
import { Markdown, preloadMarkdown } from "../../ds/patterns/Markdown";
import { StickyScroll } from "../../ds/patterns/StickyScroll";
import { useT } from "../../i18n";
import { useCardTitle } from "./cardTitle";
import "./requestDock.css";
import { AssistantStopped, useConversationEnd, useSendInNew } from "./AssistantStopped";
import { AssistantWorking } from "./AssistantWorking";
import type { ModelFailure } from "./modelFailure";
import { scrollerOf } from "./panelScroller";
import { toolLabel } from "./assistantTools";
import {
  ASSISTANT_CONVERSE,
  PROFILE_KEY,
  approvalOf,
  buildSwitchKey,
  dropUnstored,
  forgetSuggestionPrefill,
  holds,
  isSpoken,
  lastUserSeq,
  latestSeq,
  rawCallOf,
  rawRequestOf,
  readingOrder,
  rememberUnstored,
  suggestionPrefillOf,
  textOf,
  turnsKey,
  unstoredOf,
  useTurns,
  type Conversation,
  type Turn,
} from "./assistant";

/** How long the screen reads every second for an answer before it says the assistant is taking a while. */
export const ANSWER_WAIT_MS = 120_000;
/**
 * After that, it still reads, less often, until this long after the send (or the mount): a long
 * multi-tool turn stores nothing until it ends (oaf-ui#123), and its answer should show without the
 * person doing anything. The conversation is read alongside, so a run that ends stops the reads.
 */
export const ANSWER_GIVE_UP_MS = 15 * 60_000;
export const ANSWER_SLOW_POLL_MS = 5_000;

/**
 * Whether `turns` hold something the assistant said after the person's message numbered `seq`. A
 * reply that is only a call's arguments (oaf-ui#379) is not words, but it is the end of the turn: a
 * turn is stored only once it ends, so the wait is over, as for any other reply.
 */
export function answeredAfter(turns: readonly Turn[], seq: number): boolean {
  return turns.some((turn) => turn.seq > seq && turn.message.role === "assistant" && (isSpoken(turn) || rawCallOf(turn) !== null));
}

/** Whether `held` says an answer is due: the message `sent` is not stored yet, or the person's last
 * message has no reply after it. */
export function awaitsAnswer(held: readonly Turn[] | undefined, sent: { text: string; after: number } | undefined): boolean {
  if (!held) return false;
  const last = lastUserSeq(held);
  return (sent && !holds(held, sent)) || (last !== null && !answeredAfter(held, last));
}

export function AssistantChat({
  conversation,
  onNew,
  draft,
  onShowSteps,
  approvalRules,
  besideSend,
  modelFailure,
  built,
  waitingForYou,
  outbox,
  footer,
  pinned,
  pinnedKey,
}: {
  conversation: Conversation;
  onNew?: () => void;
  /**
   * A message to put in the box for the person to read and send (Undo's "Ask the assistant to change
   * it"). A new `key` puts it there again; it is never sent on the person's behalf.
   */
  draft?: { text: string; key: number };
  /**
   * The builders' log shows the steps: given, the chat counts each stretch of the assistant's work
   * in one line whose "Show" calls this, instead of a line per tool call.
   */
  onShowSteps?: () => void;
  /** Which rule approved each action nobody was asked about, from the run's events (`approvalRulesOf`). */
  approvalRules?: ReadonlyMap<string, string>;
  /** What sits beside Send, on the same row: the builders' per-build switch (#610). */
  besideSend?: ReactNode;
  /** Why the run's model call failed, from the events a builder polls (#704, `modelFailureOf`). */
  modelFailure?: ModelFailure | null;
  /**
   * What the conversation is about by now: `null` nothing yet, `undefined` not known. A builder that
   * knows gives it, and a conversation that stopped at its model call offers Try again (#704).
   */
  built?: { kind: "agent" | "workflow"; id: string } | null;
  /**
   * The builders' line for the requests the run waits on (`WaitingForYou`), given while there is one.
   * It stands in place of "working" and "taking a while": the run goes no further until it is answered.
   */
  waitingForYou?: ReactNode;
  /**
   * A message to send now, from the person's own click elsewhere on the page (the builder's Publish,
   * which asks the assistant so its request comes back as an approval card). A new `key` sends it.
   */
  outbox?: { text: string; key: number };
  /** Below the conversation, inside its scroll (the builder's next steps). */
  footer?: ReactNode;
  /** Between the conversation and the box, out of its scroll (a request pinned above the box on a phone). */
  pinned?: ReactNode;
  /** Which requests `pinned` holds (their ids): a new one is brought on screen, even while another still waited. */
  pinnedKey?: string;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const me = useMe();
  const mayConverse = useMyActions().has(ASSISTANT_CONVERSE);
  // The build's switch being written (#610): Send waits for it, so the next turn runs under it.
  const switching = useIsMutating({ mutationKey: buildSwitchKey(conversation.id) }) > 0;
  const own = conversation.user_id === me.user_id;
  /**
   * The message last sent, from this screen or from the builder's start page, and the highest turn
   * `seq` held when it left, until that message is stored. It is shown as sent meanwhile.
   */
  const [sent, setSent] = useState(() => unstoredOf(conversation.id));
  /** The bounds on waiting, from this mount (a reload resumes) or from the last send. */
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const until = startedAt + ANSWER_WAIT_MS;
  const giveUpAt = startedAt + ANSWER_GIVE_UP_MS;
  // The time a person took to answer is not the assistant's: the bounds start over once they have.
  const heldByPerson = Boolean(waitingForYou);
  // On a phone's sheet (the panel's own breakpoint) a request waiting for the person comes first (oaf-ui#326):
  // the conversation steps away until it is answered, unless the person asks to see it. Wider panels keep
  // the conversation's own height, as before.
  const phone = useMediaQuery(MOBILE_QUERY);
  const enterSends = useEnterSends();
  const phoneRequest = phone && !!pinned && heldByPerson;
  // A wider panel keeps the conversation, and the request keeps its whole height, with a floor (oaf-ui#352): on a
  // short window (a phone on its side, a laptop) the tab's view scrolls rather than squeezing the request to a
  // strip, the one scroller, its Approve and Reject held at the view's foot (requestDock.css).
  const wideRequest = !phone && !!pinned && heldByPerson;
  const floorRef = useRef<HTMLDivElement>(null);
  // A request arriving below the view's edge is brought on screen: whole when it fits, so nothing of it sits under
  // its Approve and Reject; from its start (its title) when it is taller than the view, as on the phone.
  // The box that scrolls is the tab's view, or the panel itself when the view is at its floor (large text in a short
  // window, oaf-ui#405: the view then lays out at full height and does not scroll). The head can still grow after
  // the request lands (its Needs you badge), which moves the view between the two: until the person scrolls, touches
  // or types in the panel, the request is brought on screen again when the view or its content changes size.
  useLayoutEffect(() => {
    const floor = floorRef.current;
    const view = floor?.closest<HTMLElement>(".oaf-panel-view");
    if (!wideRequest || !floor || !view) return;
    const bring = () => {
      const scroller = scrollerOf(view);
      const at = floor.getBoundingClientRect();
      const within = scroller.getBoundingClientRect();
      if (at.bottom <= within.bottom) return;
      scroller.scrollTop += at.height + 16 <= within.height ? at.bottom - within.bottom + 8 : at.top - within.top - 8;
    };
    bring();
    if (typeof ResizeObserver === "undefined") return;
    const host = view.closest<HTMLElement>(".oaf-rpanel") ?? view;
    let personActed = false;
    const stop = () => {
      personActed = true;
    };
    const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const type of events) host.addEventListener(type, stop, { passive: true });
    const watch = new ResizeObserver(() => {
      if (!personActed) bring();
    });
    watch.observe(view);
    if (view.parentElement) watch.observe(view.parentElement);
    return () => {
      watch.disconnect();
      for (const type of events) host.removeEventListener(type, stop);
    };
  }, [wideRequest, pinnedKey]);
  const [conversationShown, setConversationShown] = useState(false);
  // Shown for this wait only: once it ends, the next request comes first again (adjusted while rendering).
  const [wasPhoneRequest, setWasPhoneRequest] = useState(phoneRequest);
  if (wasPhoneRequest !== phoneRequest) {
    setWasPhoneRequest(phoneRequest);
    if (!phoneRequest) setConversationShown(false);
  }
  const requestFirst = phoneRequest && !conversationShown;
  const historyId = useId();
  const showRef = useRef<HTMLButtonElement>(null);
  // The button pressed goes away with the change, so focus follows: to the conversation shown, or back to
  // Show conversation once it is hidden again. Only after a press, never on a wait starting or ending.
  const toggled = useRef(false);
  useEffect(() => {
    if (!toggled.current) return;
    toggled.current = false;
    if (conversationShown) document.getElementById(historyId)?.focus();
    else showRef.current?.focus();
  }, [conversationShown, historyId]);
  const showConversation = (shown: boolean) => {
    toggled.current = true;
    setConversationShown(shown);
  };
  // A request arriving while the person is in the conversation hides what held their focus (Messages, or its
  // New messages pill beside it): it moves to Show conversation, the control that stands in for it, never to
  // the page's body (reviews of oaf-ui#349 and #360). The whole of what hides counts, not only the Messages
  // region. The browser may already have dropped the focus by the time this runs, so where it last was is
  // kept as well.
  const focusInHistory = useRef(false);
  useEffect(() => {
    const track = () => {
      focusInHistory.current = inHistory(historyId, document.activeElement);
    };
    document.addEventListener("focusin", track);
    return () => document.removeEventListener("focusin", track);
  }, [historyId]);
  const wasRequestFirst = useRef(requestFirst);
  useLayoutEffect(() => {
    const arrived = requestFirst && !wasRequestFirst.current;
    wasRequestFirst.current = requestFirst;
    if (!arrived || toggled.current) return;
    const active = document.activeElement;
    const held = inHistory(historyId, active);
    if (held || ((!active || active === document.body) && focusInHistory.current)) showRef.current?.focus();
    focusInHistory.current = false;
  }, [requestFirst, historyId]);
  /**
   * How often the conversation and its turns are read while a request waits for the person. Not
   * every second: a run parked on an approval goes no further until it is answered, and the builder
   * reads the turns again whenever its run's log moves. Not never either: a request can also be asked
   * by a step that returns at once (a test or a publish), and the turn then ends with a reply.
   */
  const heldPollMs = ANSWER_SLOW_POLL_MS;
  useEffect(() => {
    if (!heldByPerson) return;
    return () => setStartedAt(Date.now());
  }, [heldByPerson]);
  // The assistant's answers are markdown: start loading the renderer with the conversation.
  useEffect(preloadMarkdown, []);
  const [refusedClosed, setClosed] = useState(conversation.state === "closed");
  // A suggestion's request Build this left for this conversation, prefilled and not sent (#569).
  const [text, setText] = useState(() => suggestionPrefillOf(conversation.id) ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  // A new draft replaces what is in the box, during render (not in an effect), and then takes focus.
  const [seenDraft, setSeenDraft] = useState<number | undefined>(undefined);
  if (draft && draft.key !== seenDraft) {
    setSeenDraft(draft.key);
    setText(draft.text);
  }
  useEffect(() => {
    if (seenDraft !== undefined) boxRef.current?.focus();
  }, [seenDraft]);

  // The conversation is read while this screen waits on an answer (the turns held now say whether
  // one is due), under the same bound.
  // Less often while a request waits for the person (`heldPollMs`).
  const end = useConversationEnd(
    conversation,
    (readAt) => !refusedClosed && readAt <= giveUpAt && awaitsAnswer(queryClient.getQueryData<Turn[]>(turnsKey(conversation.id)), sent) && (heldByPerson ? heldPollMs : true),
  );
  const closed = refusedClosed || end.ended;

  /**
   * Waiting is read **from the conversation**, not from what this screen remembers: the message
   * just sent is not stored yet, or the person's last message has no answer after it. So a reload,
   * or another tab's message, resumes the reads.
   */
  const awaiting = (held: readonly Turn[] | undefined) => !closed && awaitsAnswer(held, sent);
  const pending = (held: readonly Turn[] | undefined, readAt: number) => awaiting(held) && readAt <= until;
  // Every second at first; then every few seconds, saying it is taking a while; then not at all. Every
  // few seconds too while a request waits for the person (`heldPollMs`).
  const turns = useTurns(conversation.id, (held, readAt) => awaiting(held) && (heldByPerson ? readAt <= giveUpAt && heldPollMs : readAt <= until || (readAt <= giveUpAt && ANSWER_SLOW_POLL_MS)));
  const items = turns.data ?? [];
  const waiting = pending(turns.data, turns.dataUpdatedAt);
  const slow = awaiting(turns.data) && turns.dataUpdatedAt > until;
  // The message sent, until it is stored: shown at once, as the person wrote it.
  const isHeld = sent !== undefined && holds(items, sent);
  useEffect(() => {
    if (isHeld) dropUnstored(conversation.id);
  }, [isHeld, conversation.id]);
  const unsent = sent && !closed && !holds(items, sent) ? sent.text : null;
  // Shown where it was sent: above every turn stored after it, the steps it set off included.
  const shown = readingOrder(items);
  const cut = shown.filter((turn) => turn.seq <= (sent?.after ?? 1e9)).length;
  const stepsBefore = stepLines(shown);
  // The turn ended on a request written as text and nothing after it: say so, and offer the person's last
  // typed message again (oaf-ui#379). Never while a reply is due, a request waits for them, or a send is out.
  const last = shown.at(-1);
  const noReply = own && mayConverse && !closed && !heldByPerson && !unsent && !awaiting(turns.data) && last !== undefined && rawRequestOf(last) !== null;
  const lastUserTurn = items.filter((turn) => turn.message.role === "user").reduce<Turn | null>((latest, turn) => (latest === null || turn.seq > latest.seq ? turn : latest), null);
  const retryText = lastUserTurn !== null && approvalOf(lastUserTurn) === null ? textOf(lastUserTurn).trim() : "";
  // A message still in flight holds the box, for as long as it is read for: a second one sent then
  // would have nothing stored to be read against, and the first would drop out of sight.
  // What the person asked last: the message not stored yet, or their last stored one (never an approval).
  const lastAsked = sent && !holds(items, sent) ? sent.text : (items.filter((turn) => turn.message.role === "user" && approvalOf(turn) === null).map(textOf).filter((said) => said.trim() !== "").at(-1) ?? null);
  // Counted from the send, not from this mount: a reload must not hold the box for that long again.
  const inFlight = unsent && sent && turns.dataUpdatedAt <= sent.at + ANSWER_GIVE_UP_MS;

  /** Whether the message was taken: a refusal, or nothing to send, is `false`. */
  const send = async (typed = text, fromBox = true): Promise<boolean> => {
    const message = typed.trim();
    if (message === "" || busy || switching) return false;
    setBusy(true);
    setError(null);
    // Read before sending: the baseline is what the screen held when the message left.
    const after = latestSeq(turns.data);
    // Kept from here, so a reload while the send is in flight still has it; a refusal drops it.
    const at = Date.now();
    rememberUnstored(conversation.id, message, after, at);
    try {
      const { data, error: refused } = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", {
        params: { path: { conversation_id: conversation.id } },
        body: { text: message },
      });
      if (!data) throw refused;
      if (fromBox) setText("");
      if (suggestionPrefillOf(conversation.id) !== undefined) {
        // The first message of a conversation Build this opened: the suggestion is built, so Home
        // stops offering it (M15, OpenAgenticFramework#569). A failed clear leaves it offered.
        forgetSuggestionPrefill(conversation.id);
        void client
          .PUT("/v1/assistant/profile", { body: { question_asked: false, suggestion: null } })
          .then(() => queryClient.invalidateQueries({ queryKey: PROFILE_KEY }))
          .catch(() => undefined);
      }
      setSent({ text: message, after, at });
      setStartedAt(at);
      await queryClient.invalidateQueries({ queryKey: turnsKey(conversation.id) });
      return true;
    } catch (thrown) {
      const refusal = asErrorBody(thrown);
      dropUnstored(conversation.id);
      // What was typed stays: a refusal should cost a correction, not a retype.
      setError(refusal);
      if (refusal.error.code === "assistant.conversation_closed") setClosed(true);
      return false;
    } finally {
      setBusy(false);
    }
  };

  // The page's own send (Publish): once per key, never again on a re-render.
  const sentOutbox = useRef(outbox?.key);
  useEffect(() => {
    if (!outbox || outbox.key === sentOutbox.current) return;
    sentOutbox.current = outbox.key;
    void send(outbox.text, false);
    // `send` is read, not watched: only a new key sends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outbox]);

  // A builder knows what it built (`built` is given): after its run ended the box stays, and sends in a new
  // conversation about it (#53).
  const builder = built !== undefined;
  const target = built ?? null;
  const elsewhere = useSendInNew(conversation, target);

  /**
   * The answer box. Send is never simply greyed out (feedback states, 7a): while the message leaves it is
   * busy ("Sending"); when it cannot be used it says why under it (`held`); with an empty box it takes
   * the person to the box.
   */
  const box = (onSend: () => void, held: ReactNode, sending: boolean, extra?: ReactNode) => (
    <Form
      data-composer=""
      onSubmit={(e) => {
        e.preventDefault();
        // Send is not greyed out for an empty box (feedback states, 7a): pressed, it takes the person there.
        if (text.trim() === "") boxRef.current?.focus();
        else onSend();
      }}
    >
      {/* While a request docked above it waits, the box cannot send ("answer first"), so it gives the request two
          of its four rows, on a phone's sheet (oaf-ui#326) and in a wider panel (oaf-ui#352); it can still be
          written in, and its handle still enlarges it. */}
      <Field label={t("assistant.chat.message")}>
        {(p) => (
          <Textarea
            {...p}
            ref={boxRef}
            rows={phoneRequest || wideRequest ? 2 : undefined}
            value={text}
            onChange={(e) => setText(e.target.value)}
            // The key rule of the agent chat too (oaf-ui#381): Enter sends, Shift+Enter adds a line. While the
            // button is held (it says why under itself) or sending, Enter sends nothing.
            aria-keyshortcuts={sendShortcuts(enterSends)}
            onKeyDown={(e) => sendOnEnter(e, text.trim() !== "" && !sending && (held == null || held === false), onSend, enterSends)}
            maxLength={20_000}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-4">
        <Button
          type="submit"
          className="w-fit"
          busy={sending}
          busyLabel={t("ds.busy.sending")}
          disabledReason={sending ? undefined : held}
        >
          <Send aria-hidden />
          {t("assistant.chat.send")}
        </Button>
        {enterSends && (
          <span className="text-caption text-fg-muted" aria-hidden>
            {t("assistant.chat.send_hint")}
          </span>
        )}
        {extra}
      </div>
    </Form>
  );

  return (
    <section aria-label={t("assistant.chat.history")} className={onShowSteps ? "flex h-full min-h-0 flex-col gap-3" : "grid gap-3"}>
      {turns.isError && <ApiErrorMessage error={asErrorBody(turns.error)} />}
      {/* Said when a request arrives on a phone's sheet: the conversation, where "Waiting for you" would be
          read, has stepped away. Always present (out of the flow), so the words are announced as they change. */}
      <span role="status" data-testid="conversation-status" className="sr-only">
        {requestFirst ? t("assistant.chat.away_status") : noReply ? t("assistant.chat.no_reply") : ""}
      </span>
      {requestFirst && (
        // What stands in for the conversation while it gives way: why it is away, and the way back to it.
        <p data-testid="conversation-away" className="mt-auto flex flex-wrap items-center gap-x-2 text-xs text-fg-muted">
          {t("assistant.chat.away")}
          <Button ref={showRef} variant="link" size="link" className="text-xs" aria-expanded={false} aria-controls={historyId} onClick={() => showConversation(true)}>
            {t("assistant.chat.away_show")}
          </Button>
        </p>
      )}
      {phoneRequest && conversationShown && (
        <Button variant="link" size="link" className="w-fit text-xs" aria-expanded aria-controls={historyId} onClick={() => showConversation(false)}>
          {t("assistant.chat.away_hide")}
        </Button>
      )}
      <History scroll={!!onShowSteps} count={shown.length + (unsent ? 1 : 0)} away={requestFirst} id={historyId}>
      {items.length === 0 && unsent === null && !turns.isPending ? (
        // A change conversation is about something that exists (#643): its words load with the builder.
        <p className="text-sm text-fg-muted">{t(conversation.mode.startsWith("change_") ? "builder_words.empty_change" : "assistant.chat.empty")}</p>
      ) : (
        <ol aria-label={t("assistant.chat.history")} className="grid grid-cols-1 gap-3">
          {shown.map((turn, i) => (
            <Fragment key={turn.seq}>
              {i === cut && unsent && <TurnView turn={{ seq: 0, message: { role: "user", parts: [{ type: "text", text: unsent }] } } as Turn} sent />}
              {onShowSteps && stepsBefore.get(i) !== undefined && <StepsLine count={stepsBefore.get(i)!} onShow={onShowSteps} />}
              <TurnView turn={turn} steps={onShowSteps ? "log" : "inline"} approvalRules={approvalRules} />
            </Fragment>
          ))}
          {onShowSteps && stepsBefore.get(shown.length) !== undefined && <StepsLine count={stepsBefore.get(shown.length)!} onShow={onShowSteps} />}
          {noReply && <NoReply onRetry={retryText === "" ? null : () => void send(retryText, false).then((taken) => taken && boxRef.current?.focus())} busy={busy} />}
          {cut === shown.length && unsent && <TurnView turn={{ seq: 0, message: { role: "user", parts: [{ type: "text", text: unsent }] } } as Turn} sent />}
        </ol>
      )}
      {!closed && waitingForYou}
      {/* One look for the assistant at work (activity tone, spinner, gerund and dots). After the fast
          reads it still works, and an info notice says it is taking a while. */}
      {(waiting || slow) && !heldByPerson && <AssistantWorking data-testid="assistant-working" />}
      {slow && !heldByPerson && <Banner tone="info" data-testid="assistant-slow" title={t("builder_busy.slow_title")}>{t("builder_busy.slow_body")}</Banner>}
      {footer}
      </History>
      {pinned && (
        // While a request waits on a phone's sheet it has a floor (its title and Approve and Reject), in rem so it
        // grows with the text, whether the conversation is away or shown: when the two do not fit (large text, or
        // the conversation shown), the sheet scrolls rather than squeezing the request to a strip. The wrapper
        // stays either way, so the request keeps where it was scrolled.
        // A wider panel's floor is oaf-request-floor (requestDock.css).
        <div ref={floorRef} className={phoneRequest ? "flex min-h-[min(12rem,45dvh)] flex-col" : wideRequest ? "oaf-request-floor flex flex-col" : "flex min-h-0 flex-col"}>
          {pinned}
        </div>
      )}
      {error && <ApiErrorMessage error={error} />}

      {!own ? (
        // Blocked (feedback states, blocked B): the lock in its tone, and the words say why.
        <div>
          <LockLine message={t("assistant.chat.read_only")} />
        </div>
      ) : !mayConverse ? (
        <div>
          <LockLine message={t("assistant.chat.not_allowed")} />
        </div>
      ) : closed ? (
        <>
          <AssistantStopped end={end} onNew={onNew} reason={modelFailure} retryAny={builder} retry={built === undefined || lastAsked === null ? null : { conversation, text: lastAsked, target: built }} />
          {builder && (
            <>
              {elsewhere.error && <ApiErrorMessage error={elsewhere.error} />}
              <p className="text-sm text-fg-muted">{t("builder_words.box_after_end")}</p>
              {box(() => void elsewhere.send(text.trim()), undefined, elsewhere.busy)}
            </>
          )}
        </>
      ) : (
        box(() => void send(), switching ? t("ds.disabled.busy") : heldByPerson && (waiting || inFlight) ? t("builder_busy.answer_first") : waiting || inFlight ? t("builder_busy.send_wait") : undefined, busy, besideSend)
      )}
    </section>
  );
}

/** Whether `el` is anywhere in the conversation that steps away: its Messages region or the pill beside it. */
function inHistory(historyId: string, el: Element | null): boolean {
  return !!el && !!document.getElementById(historyId)?.closest("[data-sticky-scroll-root]")?.contains(el);
}

/**
 * In a builder the history scrolls inside its panel and sticks to the newest message, with the
 * answer box always below it (OpenAgenticFramework#600); elsewhere it is part of the page.
 */
function History({ scroll, count, away, id, children }: { scroll: boolean; count: number; away: boolean; id: string; children: ReactNode }) {
  const t = useT();
  if (!scroll) return <>{children}</>;
  return (
    // The conversation keeps some height of its own (oaf-ui#134): a request docked above the box scrolls
    // inside its dock rather than squeezing the conversation to nothing on a short window. On a phone's sheet
    // the request comes first (oaf-ui#326): the conversation steps away (out of view, the tab order and the
    // accessibility tree) until the person answers or asks to see it.
    <StickyScroll id={id} hidden={away} className="min-h-32" count={count} label={t("assistant.chat.messages_scroll")} newLabel={t("assistant.chat.new_messages")}>
      <div className="grid grid-cols-1 gap-3 pr-1">{children}</div>
    </StickyScroll>
  );
}

const callCount = (turn: Turn) => (turn.message.role === "assistant" ? turn.message.parts.filter((p) => p.type === "tool_call").length : 0);

/**
 * Where each stretch's one steps line goes, as `index in shown -> how many steps`: a stretch is what
 * the run did with one input, between two user turns (a message, or an approval), and its line
 * sits before the first thing the assistant said in it, or after its last step when it said nothing
 * yet (index `shown.length` is the end of the list).
 */
export function stepLines(shown: readonly Turn[]): Map<number, number> {
  const at = new Map<number, number>();
  let start = 0;
  const close = (end: number) => {
    const stretch = shown.slice(start, end);
    const count = stretch.reduce((n, turn) => n + callCount(turn), 0);
    if (count === 0) return;
    // The reply the steps led to: the first thing said from the first step on, not a word before it.
    const firstStep = stretch.findIndex((turn) => callCount(turn) > 0);
    const after = stretch.slice(firstStep).findIndex((turn) => turn.message.role === "assistant" && textOf(turn).trim() !== "");
    const firstSaid = after === -1 ? -1 : firstStep + after;
    let place = firstSaid === -1 ? end : start + firstSaid;
    // After the last step when nothing is said yet: just after the last turn holding a call.
    if (firstSaid === -1) for (let i = end - 1; i >= start; i--) if (callCount(shown[i]) > 0) { place = i + 1; break; }
    at.set(place, count);
  };
  shown.forEach((turn, i) => {
    if (turn.message.role === "user") {
      close(i);
      start = i + 1;
    }
  });
  close(shown.length);
  return at;
}

function StepsLine({ count, onShow }: { count: number; onShow(): void }) {
  const t = useT();
  return (
    <li data-testid="assistant-steps" className="flex items-center gap-2 text-xs text-fg-muted">
      <span>{t("assistant.chat.steps", { count })}</span>
      <span aria-hidden>·</span>
      <Button variant="link" size="sm" className="h-auto px-0 text-xs" onClick={onShow} aria-label={t("assistant.chat.steps_show_label", { count })}>
        {t("assistant.chat.steps_show")}
      </Button>
    </li>
  );
}

/**
 * The platform's approval input: "You approved: <the request>", read from the pending action; while
 * that read is out, or when it fails, it says only "A request was approved" (who answered is unknown). Only when the service answers that no such
 * pending action exists is the turn not taken for one, and it shows as it was stored (`fallback`).
 */
function ApprovalLine({ actionId, fallback, rule }: { actionId: string; fallback: ReactNode; rule?: string }) {
  const t = useT();
  const client = useApi();
  const action = useQuery({
    queryKey: ["pending-action", actionId],
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/pending-actions/{action_id}", { params: { path: { action_id: actionId } } });
      if (!data) throw error;
      return data;
    },
    staleTime: Infinity,
    retry: false,
  });
  // In the person's language where the request is a known one (OpenAgenticFramework#654).
  const subject = useCardTitle(action.data);
  // Who answered (OpenAgenticFramework#611): only a person's answer is "You approved". The served
  // schema predates `setting`, so the kind is read as a plain string.
  const answeredBy: string | null | undefined = action.data?.answered_by_kind;
  const automatic = answeredBy === "setting" || rule !== undefined;
  // "You approved" only once the action says a person answered: while it loads, or when it cannot
  // be read, who answered is not known and the line says only that something was approved.
  const person = answeredBy !== undefined && answeredBy !== null && answeredBy !== "setting";
  // Only "there is no such pending action" means the turn was not an approval; any other failure
  // (the network, a permission) is still an approval whose subject could not be read.
  if (action.isError && asErrorBody(action.error).error.code === "pending_action.not_found") return fallback;
  return (
    <li data-role="system" data-testid="assistant-approval" className="text-center text-xs text-fg-muted">
      {automatic ? automaticLine(t, rule, subject) : person && subject ? t("assistant.chat.approved", { subject }) : t("assistant.chat.approved_unknown")}
    </li>
  );
}

/** The keys of the automatic approval lines, by the rule the run's event names. */
const AUTOMATIC_KEYS: Record<string, string> = {
  act_without_asking: "assistant.chat.approved_setting",
  first_build: "assistant.chat.approved_first_build",
  build_without_asking: "assistant.chat.approved_build_without_asking",
  change_without_asking: "assistant.chat.approved_change_without_asking",
};

/** "Approved automatically (<the rule>): <the request>"; without a known rule, without the bracket. */
function automaticLine(t: ReturnType<typeof useT>, rule: string | undefined, subject: string | undefined): string {
  if (!subject) return t("assistant.chat.approved_auto_generic");
  return t((rule !== undefined && AUTOMATIC_KEYS[rule]) || "assistant.chat.approved_auto", { subject });
}

/**
 * One stored message: what was said, and one line per tool call (tool results are not shown). `sent`
 * marks the person's message shown as sent, before the turn that holds it is stored (oaf-ui#123).
 */
function TurnView({
  turn,
  sent,
  steps = "inline",
  approvalRules,
}: {
  turn: Turn;
  sent?: boolean;
  steps?: "inline" | "log";
  approvalRules?: ReadonlyMap<string, string>;
}) {
  const role = turn.message.role;
  if (role !== "user" && role !== "assistant") return null;
  const said = textOf(turn);
  const approved = approvalOf(turn);
  if (approved !== null)
    return <ApprovalLine actionId={approved} rule={approvalRules?.get(approved)} fallback={<Bubble role="user" said={said} sent={sent} calls={[]} />} />;
  // In a builder the steps are the log's; the chat's line for them is `StepsLine`.
  const calls: ToolCallPart[] = steps === "log" ? [] : turn.message.parts.flatMap((p) => (p.type === "tool_call" ? [p] : []));
  // A reply that is only a call's arguments (oaf-ui#379) is not words and not a step: it is a line
  // that says so, in a builder too, with the JSON behind the toggle. A turn that holds a real call
  // already did something, so the same arguments written as text add nothing.
  const raw = rawRequestOf(turn);
  if (raw !== null) return <RawRequest role={role} raw={raw} />;
  if (said.trim() === "" && calls.length === 0) return null;
  return <Bubble role={role} said={said} sent={sent} calls={calls} />;
}

/** What the assistant wrote when it meant to make a call and made none (oaf-ui#379): one line, the JSON one click away. */
function RawRequest({ role, raw }: { role: "user" | "assistant"; raw: Record<string, unknown>[] }) {
  const t = useT();
  return (
    <li data-role={role} data-testid="assistant-raw-request" className="grid min-w-0 grid-cols-1 gap-1">
      <span className="text-xs font-medium text-fg-muted">{t("assistant.chat.assistant")}</span>
      <div className="max-w-[85%] min-w-0 text-sm wrap-break-word text-fg-muted">
        <DetailOnDemand summary={<span>{t("assistant.chat.wrote_request")}</span>} raw={raw.length === 1 ? raw[0] : raw} />
      </div>
    </li>
  );
}

/**
 * **The turn ended on a request and no answer** (oaf-ui#379): says so, and Retry sends the person's
 * last message again in this conversation (their click; never on its own), and focus goes to the message
 * box once it is taken, since this line goes away. No Retry when that message is not theirs to resend:
 * an approval, or nothing typed.
 */
export function NoReply({ onRetry, busy, children }: { onRetry: (() => void) | null; busy: boolean; children?: ReactNode }) {
  const t = useT();
  return (
    <li data-testid="assistant-no-reply" className="grid justify-items-start gap-2">
      {/* Announced through the conversation's always-present status region, so it is read as it appears. */}
      <p className="text-sm text-fg-muted">{t("assistant.chat.no_reply")}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} busy={busy} busyLabel={t("assistant.chat.no_reply_retrying")}>
          {t("assistant.chat.no_reply_retry")}
        </Button>
      )}
      {children}
    </li>
  );
}

type ToolCallPart = Extract<Turn["message"]["parts"][number], { type: "tool_call" }>;

function Bubble({ role, said, sent, calls }: { role: "user" | "assistant"; said: string; sent?: boolean; calls: ToolCallPart[] }) {
  const t = useT();
  return (
    <li data-role={role} data-testid={sent && "assistant-sent"} className={role === "user" ? "grid min-w-0 grid-cols-1 justify-items-end gap-1" : "grid min-w-0 grid-cols-1 gap-1"}>
      <span className="text-xs font-medium text-fg-muted">{role === "user" ? t("assistant.chat.you") : t("assistant.chat.assistant")}</span>
      {calls.map((call) => (
        <div key={call.id} data-testid="assistant-tool-call" className="max-w-[85%] min-w-0 text-sm wrap-break-word text-fg-muted">
          <DetailOnDemand summary={<span>{toolLabel(call.name, t)}</span>} raw={call.arguments} />
        </div>
      ))}
      {/* The person's words as typed; the assistant's as markdown (bold, code, lists), never raw markers. */}
      {said.trim() !== "" && role === "user" && <p className="max-w-[85%] rounded-lg bg-surface-muted px-3 py-2 text-sm wrap-break-word whitespace-pre-wrap text-fg">{said}</p>}
      {said.trim() !== "" && role === "assistant" && (
        <div className="max-w-[85%] min-w-0 rounded-lg border border-border px-3 py-2">
          <Markdown source={said} compact testId="assistant-answer" />
        </div>
      )}
    </li>
  );
}
