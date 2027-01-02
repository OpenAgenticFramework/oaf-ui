// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The onboarding wizard** (M15 rule 3; design 7.2): the assistant's first conversation with a
 * person, then the choice of what to build.
 *
 * - **Questions come one at a time from the assistant**, generated as the conversation goes; this
 *   screen asks nothing of its own. It opens (or picks up) the person's `onboarding` conversation,
 *   shows each question with a counter — "Question N of at most 5" — and sends each answer as the
 *   run's next message.
 * - **Never a sixth question.** The onboarding tool refuses a sixth `onboarding.ask`, but a model
 *   can still *write* one. So this screen shows at most five of the assistant's messages, and once
 *   the fifth has been answered the wizard is over whatever the run writes next (`wizardView`).
 * - **It ends** when the profile says `completed` (the onboarding tool saved it) or `skipped`, or
 *   when the fifth answer is in. Then Home's start (`HomeStart`): New agent, which opens the New agent
 *   modal (redesign C4a: the one way to create an agent), or New workflow, which opens the New workflow
 *   modal (oaf-ui#121), and the profile's suggestion. Building an agent needs `agent.edit` and a
 *   workflow `workflow.edit`; a role without one is told so.
 * - **Skip** is always there (`SkipLink`).
 * - **A run that stops ends the wizard's wait.** The service closes the conversation when its run
 *   ends, a failed one included; the wizard reads the conversation while it waits, and once it is
 *   closed says the assistant stopped and offers to start again, rather than "The assistant is
 *   thinking…" for good (oaf-api#599).
 * - **A drawing heads it** (TOKENS.md "Illustrations", electric blue, decoration): while it starts, describe the
 *   job, the assistant builds the steps, an agent comes out (`onboarding`); during the questions, a question and
 *   its answer, one at a time (`onboardingAsk`, left out on phones so the question and the answer field lead). It goes once Home's start is shown: its example cards carry
 *   their own drawings, and one kind of drawing at a time is enough.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { findInPages } from "../../api/paging";
import { useApi, useMe, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { Illustration } from "../../ds/illustration";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { LockLine } from "../../ds/patterns/LockLine";
import { Markdown, preloadMarkdown } from "../../ds/patterns/Markdown";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { HomeStart } from "./HomeStart";
import { AssistantStopped, useConversationEnd } from "./AssistantStopped";
import { NoReply } from "./AssistantChat";
import { AssistantWorking } from "./AssistantWorking";
import SkipLink from "./SkipLink";
import {
  ASSISTANT_CONVERSE,
  MAX_QUESTIONS,
  PROFILE_KEY,
  isSpoken,
  rawRequestOf,
  textOf,
  turnsKey,
  isStored,
  latestSeq,
  useOnboardingProfileQuery,
  useTurns,
  type Conversation,
  type OnboardingProfile,
  type Turn,
} from "./assistant";

addCatalogue(assistantScreenWords);



const PROFILE_POLL_MS = 2000;
/**
 * How many pages of onboarding conversations (20 each) are looked through for an open one. Past this,
 * the page says it could not tell rather than start a second onboarding beside one it did not reach.
 */
const ONBOARDING_PAGES = 10;

/**
 * How long, after the fifth answer, the wizard waits for the onboarding tool to save the profile
 * before it goes on anyway with a message; and how long it waits for an answer to be stored or a
 * question to arrive before it says the assistant is slow. An object so a test can shorten them.
 */
export const WIZARD_WAIT = { profileMs: 30_000, turnsMs: 120_000 };

/** What the wizard shows of a conversation: the questions and answers, capped, and whether it is over. */
export interface WizardView {
  /** The spoken turns shown, in `seq` order: at most five questions and the answers to them. */
  shown: Turn[];
  /** How many questions are on screen (0 to 5): the counter's N. */
  questions: number;
  /** The last thing shown is a question waiting for its answer. */
  awaitingAnswer: boolean;
  /**
   * The turn ended on a request written as text and nothing after it, with no question waiting
   * (oaf-ui#379): the assistant did not reply, and no question will come. The chat's rule.
   */
  noReply: boolean;
  /** The fifth question has been answered: nothing more is asked, the profile save is awaited. */
  finished: boolean;
  /** The wizard is over: the profile says completed or skipped. */
  done: boolean;
}

export function wizardView(turns: readonly Turn[], profile: Pick<OnboardingProfile, "completed" | "skipped">): WizardView {
  const shown: Turn[] = [];
  let questions = 0;
  let fifthAnswered = false;
  for (const turn of [...turns].sort((a, b) => a.seq - b.seq)) {
    if (!isSpoken(turn)) continue;
    if (turn.message.role === "assistant") {
      // Past the fifth question, nothing the assistant writes is shown as one.
      if (questions === MAX_QUESTIONS) break;
      questions += 1;
      shown.push(turn);
    } else {
      // An answer is shown only once there is a question for it to answer.
      if (questions === 0) continue;
      shown.push(turn);
      if (questions === MAX_QUESTIONS) {
        fifthAnswered = true;
        break;
      }
    }
  }
  const last = shown[shown.length - 1];
  const awaitingAnswer = !fifthAnswered && last !== undefined && last.message.role === "assistant";
  // The last thing said by either side, spoken or not: a JSON-only reply is not spoken, so it is not in `shown`.
  const latest = [...turns].filter((turn) => turn.message.role === "user" || turn.message.role === "assistant").sort((a, b) => a.seq - b.seq).at(-1);
  return {
    shown,
    questions,
    awaitingAnswer,
    noReply: !fifthAnswered && !awaitingAnswer && latest !== undefined && rawRequestOf(latest) !== null,
    finished: fifthAnswered,
    done: profile.completed || profile.skipped,
  };
}

/** The wizard, for a person whose profile is neither completed nor skipped. */
export default function OnboardingWizard() {
  const t = useT();
  const client = useApi();
  const me = useMe();
  const mayConverse = useMyActions().has(ASSISTANT_CONVERSE);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  /** Which part of the wizard is on screen, for its drawing: starting, the questions, or Home's start. */
  const [phase, setPhase] = useState<WizardPhase>("start");

  /**
   * **Find or start, decided on a fresh read.** The person's open onboarding conversation is looked
   * for with a read made now — never a cached list, which could predate one another tab or an
   * earlier visit started — and only if there is none is one started.
   *
   * **And once per arrival, even under StrictMode.** The effect runs twice on mount in development
   * and in the tests' StrictMode root; without the guard a person would get two onboarding runs
   * for one visit to Home.
   */
  const starting = useRef(false);
  useEffect(() => {
    if (!mayConverse || starting.current) return;
    starting.current = true;
    void (async () => {
      // Newest first; only the person's own, and only one still open, is picked up. A short or empty
      // page may have more after it, so the pages are read on until one is found or the list ends
      // (`findInPages`): a new conversation is started only when there is truly none open.
      let open;
      try {
        open = await findInPages(
          async (cursor) => {
            const { data, error: refused } = await client.GET("/v1/assistant/conversations", { params: { query: { mode: "onboarding", limit: 20, cursor } } });
            if (!data) throw refused;
            return data;
          },
          (c) => c.user_id === me.user_id && c.state === "open",
          ONBOARDING_PAGES,
        );
      } catch (thrown) {
        setError(asErrorBody(thrown));
        return;
      }
      if (open) {
        setConversation(open);
        return;
      }
      const { data, error: refused } = await client.POST("/v1/assistant/conversations", { body: { mode: "onboarding" } });
      if (data) setConversation(data);
      else setError(asErrorBody(refused));
    })();
  }, [client, me.user_id, mayConverse]);

  /** "Start again" after the run stopped: a new onboarding conversation in place of the closed one. */
  const restarting = useRef(false);
  const restart = async () => {
    if (restarting.current) return; // one new conversation per click, however many clicks land
    restarting.current = true;
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/assistant/conversations", { body: { mode: "onboarding" } });
      if (data) setConversation(data);
      else setError(asErrorBody(refused));
    } catch (thrown) {
      // No answer at all (the network dropped): said, and the button works again.
      setError(asErrorBody(thrown));
    } finally {
      restarting.current = false;
    }
  };

  return (
    <section aria-labelledby="onboarding-title" className="grid gap-4">
      {phase !== "done" && <Illustration key={phase} name={phase === "ask" ? "onboardingAsk" : "onboarding"} hideOnPhone={phase === "ask"} />}
      <div className="grid gap-1">
        <h2 id="onboarding-title" className="text-lg font-semibold">
          {t("assistant.onboarding.title")}
        </h2>
        <p className="text-sm text-fg-muted">{t("assistant.onboarding.intro")}</p>
      </div>
      {error && <ApiErrorMessage error={error} />}
      {!mayConverse ? (
        <LockLine message={t("assistant.chat.not_allowed")} />
      ) : conversation ? (
        <Questions key={conversation.id} conversation={conversation} onRestart={() => void restart()} onPhase={setPhase} />
      ) : (
        !error && (
          <AssistantWorking gerund={false}>{t("assistant.onboarding.starting")}</AssistantWorking>
        )
      )}
      <SkipLink />
    </section>
  );
}

type WizardPhase = "start" | "ask" | "done";

function Questions({ conversation, onRestart, onPhase }: { conversation: Conversation; onRestart(): void; onPhase(phase: WizardPhase): void }) {
  // The assistant's questions are markdown: start loading the renderer with the conversation.
  useEffect(preloadMarkdown, []);
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  /** The highest turn `seq` held when this screen last sent an answer, until that answer is stored. */
  const [sentAfter, setSentAfter] = useState<number | null>(null);
  /** Bounds on the two waits, from this mount (a reload resumes) or from the last answer. */
  const [turnsUntil, setTurnsUntil] = useState(() => Date.now() + WIZARD_WAIT.turnsMs);
  const [profileUntil, setProfileUntil] = useState(() => Date.now() + WIZARD_WAIT.profileMs);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const counter = useId();

  const turns = useTurns(conversation.id, (held, readAt) => {
    if (readAt > turnsUntil) return false;
    // An answer the service accepted is read back before anything else is decided from the turns.
    if (!isStored(held, sentAfter)) return true;
    const v = wizardView(held ?? [], { completed: false, skipped: false });
    return !v.finished && !v.awaitingAnswer && !v.noReply;
  });
  const stored = isStored(turns.data, sentAfter);
  // The profile is read again while the wizard is on screen, so a completion the onboarding tool
  // saves is seen; after the fifth answer, until it is saved or the bound runs out.
  const profileQuery = useOnboardingProfileQuery({ pollMs: PROFILE_POLL_MS, keepPolling: (readAt) => readAt <= profileUntil });
  const profile = profileQuery.data;
  const view = wizardView(turns.data ?? [], profile);
  const saveTimedOut = view.finished && !view.done && profileQuery.dataUpdatedAt > profileUntil;
  // Only once the person's last answer is stored: until then the reply is still due.
  const noReply = view.noReply && stored;
  const slow = !view.finished && !view.awaitingAnswer && !noReply && turns.dataUpdatedAt > turnsUntil;
  // The person's last answer, for Retry: what they wrote, in the envelope the run stored it as.
  const lastAnswer = [...(turns.data ?? [])].filter((turn) => turn.message.role === "user").sort((a, b) => b.seq - a.seq).map(textOf).find((said) => said.trim() !== "") ?? "";
  const historyRef = useRef<HTMLOListElement>(null);
  // Read while the wizard waits on the run, under the turns' bound: a closed one is a run that ended.
  const end = useConversationEnd(conversation, (readAt) => readAt <= Math.max(turnsUntil, profileUntil));
  const phase: WizardPhase = view.done || saveTimedOut ? "done" : "ask";
  useEffect(() => onPhase(phase), [onPhase, phase]);

  if (view.done) return <HomeStart level={2} />;
  // Once the fifth answer is in, a run that ends is the wizard finishing: the saving and build-choice
  // path below decides what is shown, never "stopped".
  if (end.ended && !view.finished) return <AssistantStopped end={end} onNew={onRestart} newLabel={t("assistant.stopped.restart")} nextStep="restart" />;
  if (saveTimedOut)
    return (
      <div className="grid gap-3">
        <Banner tone="warning" title={t("assistant.onboarding.not_saved")} />
        <HomeStart level={2} />
      </div>
    );
  if (view.finished)
    return (
      <AssistantWorking gerund={false}>{t("assistant.onboarding.saving")}</AssistantWorking>
    );

  /** Whether the answer was taken; a refusal, or nothing to send, is `false`. */
  const send = async (said = answer): Promise<boolean> => {
    const text = said.trim();
    if (text === "" || busy) return false;
    setBusy(true);
    setError(null);
    // Read before sending: the baseline is what the screen held when the answer left.
    const after = latestSeq(turns.data);
    try {
      const { data, error: refused } = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", {
        params: { path: { conversation_id: conversation.id } },
        body: { text },
      });
      if (!data) throw refused;
      setAnswer("");
      setSentAfter(after);
      setTurnsUntil(Date.now() + WIZARD_WAIT.turnsMs);
      setProfileUntil(Date.now() + WIZARD_WAIT.profileMs);
      await Promise.all([queryClient.invalidateQueries({ queryKey: turnsKey(conversation.id) }), queryClient.invalidateQueries({ queryKey: PROFILE_KEY })]);
      return true;
    } catch (thrown) {
      setError(asErrorBody(thrown));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-3">
      {view.questions > 0 && (
        <p id={counter} aria-live="polite" className="text-sm font-medium text-fg">
          {t("assistant.onboarding.counter", { n: view.questions, max: MAX_QUESTIONS })}
        </p>
      )}
      {turns.isError && <ApiErrorMessage error={asErrorBody(turns.error)} />}
      {/* Always present, so the words are announced as they appear (the chat's pattern). */}
      <span role="status" data-testid="wizard-status" className="sr-only">
        {noReply ? t("assistant.chat.no_reply") : ""}
      </span>
      <ol ref={historyRef} tabIndex={-1} aria-label={t("assistant.chat.history")} className="grid gap-3 focus:outline-none">
        {view.shown.map((turn) => (
          <li key={turn.seq} data-role={turn.message.role} className={turn.message.role === "user" ? "grid justify-items-end gap-stack-xs" : "grid gap-stack-xs"}>
            <span className="text-xs font-medium text-fg-muted">{turn.message.role === "user" ? t("assistant.chat.you") : t("assistant.chat.assistant")}</span>
            {turn.message.role === "user" ? (
              <p className="max-w-[85%] rounded-lg bg-surface-muted px-3 py-2 text-sm whitespace-pre-wrap text-fg">{textOf(turn)}</p>
            ) : (
              <div className="max-w-[85%] min-w-0 rounded-lg border border-border px-3 py-2">
                <Markdown source={textOf(turn)} compact testId="assistant-answer" />
              </div>
            )}
          </li>
        ))}
        {noReply && (
          // The chat's line and rule. Retry sends the last answer again; with none to send (the first question never
          // came) the way on is a new conversation. Focus goes to the conversation: this line goes away with it.
          <NoReply
            onRetry={lastAnswer === "" ? null : () => void send(lastAnswer).then((taken) => taken && historyRef.current?.focus())}
            busy={busy}
          >
            {lastAnswer === "" && <Button variant="secondary" size="sm" onClick={onRestart}>{t("assistant.stopped.restart")}</Button>}
          </NoReply>
        )}
      </ol>
      {(!view.awaitingAnswer || !stored) && !slow && !noReply && (
        // The one look for the assistant at work (gerund and dots), as in the chat and the builders.
        <AssistantWorking />
      )}
      {slow && (
        <Banner tone="info" title={t("builder_busy.slow_title")}>
          {t("builder_busy.slow_body")}
        </Banner>
      )}
      {error && <ApiErrorMessage error={error} />}
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <Field label={t("assistant.onboarding.answer")}>
          {(p) => (
            <Textarea
              {...p}
              aria-describedby={[p["aria-describedby"], view.questions > 0 ? counter : undefined].filter(Boolean).join(" ") || undefined}
              value={answer}
              // Closed until the answer just sent is stored and the next question has arrived.
              disabled={!stored || !view.awaitingAnswer}
              maxLength={20_000}
              onChange={(e) => setAnswer(e.target.value)}
            />
          )}
        </Field>
        <Button
          type="submit"
          className="w-fit"
          busy={busy}
          busyLabel={t("ds.busy.sending")}
          disabledReason={!busy && (!stored || !view.awaitingAnswer) ? t("builder_busy.send_wait") : undefined}
        >
          {t("assistant.onboarding.send")}
        </Button>
      </Form>
    </div>
  );
}
