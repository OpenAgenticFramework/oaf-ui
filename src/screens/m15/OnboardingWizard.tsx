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
 *   when the fifth answer is in. Then: "Build an agent", which opens the New agent modal (redesign C4a:
 *   the one way to create an agent), or "Build a workflow", which opens the workflow builder
 *   (`/workflows/build`, oaf-ui#28). Building an agent
 *   needs `agent.edit` and a workflow `workflow.edit`; a role with neither is told so.
 * - **Skip** is always there (`SkipLink`).
 * - **A run that stops ends the wizard's wait.** The service closes the conversation when its run
 *   ends, a failed one included; the wizard reads the conversation while it waits, and once it is
 *   closed says the assistant stopped and offers to start again, rather than "The assistant is
 *   thinking…" for good (oaf-api#599).
 */
import { useQueryClient } from "@tanstack/react-query";
import { Bot, Sparkles, Workflow } from "lucide-react";
import { Suspense, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { findInPages } from "../../api/paging";
import { useApi, useMe, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { LockLine } from "../../ds/patterns/LockLine";
import { Markdown, preloadMarkdown } from "../../ds/patterns/Markdown";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/buildChoice.json";
import { navigate } from "../../shell/router";
import { lazyRoute } from "../../lazyRoute";
import type { NewAgentDialogProps } from "../m06/NewAgentDialog";
import { WORKFLOW_EDIT } from "../m08/workflows";
import { BuilderModelLine } from "./BuilderModelLine";
import { shortName } from "./suggestionName";
import { AssistantStopped, useConversationEnd } from "./AssistantStopped";
import { AssistantWorking } from "./AssistantWorking";
import SkipLink from "./SkipLink";
import {
  AGENT_EDIT,
  ASSISTANT_CONVERSE,
  BUILD_WORKFLOW_PATH,
  MAX_QUESTIONS,
  PROFILE_KEY,
  isSpoken,
  rememberSuggestionPrefill,
  textOf,
  turnsKey,
  isStored,
  latestSeq,
  useOnboardingProfileQuery,
  useTurns,
  type Conversation,
  type OnboardingProfile,
  type OnboardingSuggestion,
  type Turn,
} from "./assistant";

// The choice cards' descriptions load with this screen, not with the first page (`check:bundle-size`).
addCatalogue(words);

// The New agent modal (redesign C4a) loads with its own words when "Build an agent" or "Build this" opens it.
const NewAgentDialog = lazyRoute(() => import("../m06/NewAgentDialog"));
type NewAgentStart = Pick<NewAgentDialogProps, "fromSuggestion"> & { name?: string; description?: string };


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
  return {
    shown,
    questions,
    awaitingAnswer: !fifthAnswered && last !== undefined && last.message.role === "assistant",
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
        <Questions key={conversation.id} conversation={conversation} onRestart={() => void restart()} />
      ) : (
        !error && (
          <AssistantWorking gerund={false}>{t("assistant.onboarding.starting")}</AssistantWorking>
        )
      )}
      <SkipLink />
    </section>
  );
}

function Questions({ conversation, onRestart }: { conversation: Conversation; onRestart(): void }) {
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
    return !v.finished && !v.awaitingAnswer;
  });
  const stored = isStored(turns.data, sentAfter);
  // The profile is read again while the wizard is on screen, so a completion the onboarding tool
  // saves is seen; after the fifth answer, until it is saved or the bound runs out.
  const profileQuery = useOnboardingProfileQuery({ pollMs: PROFILE_POLL_MS, keepPolling: (readAt) => readAt <= profileUntil });
  const profile = profileQuery.data;
  const view = wizardView(turns.data ?? [], profile);
  const saveTimedOut = view.finished && !view.done && profileQuery.dataUpdatedAt > profileUntil;
  const slow = !view.finished && !view.awaitingAnswer && turns.dataUpdatedAt > turnsUntil;
  // Read while the wizard waits on the run, under the turns' bound: a closed one is a run that ended.
  const end = useConversationEnd(conversation, (readAt) => readAt <= Math.max(turnsUntil, profileUntil));

  if (view.done) return <BuildChoice />;
  // Once the fifth answer is in, a run that ends is the wizard finishing: the saving and build-choice
  // path below decides what is shown, never "stopped".
  if (end.ended && !view.finished) return <AssistantStopped end={end} onNew={onRestart} newLabel={t("assistant.stopped.restart")} />;
  if (saveTimedOut)
    return (
      <div className="grid gap-3">
        <Banner tone="warning" title={t("assistant.onboarding.not_saved")} />
        <BuildChoice />
      </div>
    );
  if (view.finished)
    return (
      <AssistantWorking gerund={false}>{t("assistant.onboarding.saving")}</AssistantWorking>
    );

  const send = async () => {
    const text = answer.trim();
    if (text === "" || busy) return;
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
    } catch (thrown) {
      setError(asErrorBody(thrown));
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
      <ol aria-label={t("assistant.chat.history")} className="grid gap-3">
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
      </ol>
      {(!view.awaitingAnswer || !stored) && !slow && (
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

/**
 * After onboarding: what to build. **The profile's suggestion first** (M15, amended 2026-11-27,
 * OpenAgenticFramework#569): one concrete thing the assistant made from the person's answers, with
 * **Build this** and **Dismiss**. Below it, "Or start from scratch": an agent or a workflow in the
 * workflow builder. No suggestion, or one the person may not build, is the generic choice alone.
 *
 * **An agent starts in the New agent modal** (redesign C4a): "Build an agent" opens it, and an agent
 * suggestion's Build this opens it with the suggestion's title as the name and its request as the
 * description, so the assistant starts from that text rather than an empty builder.
 */
export function BuildChoice() {
  const t = useT();
  const actions = useMyActions();
  const mayBuild = actions.has(AGENT_EDIT) && actions.has(ASSISTANT_CONVERSE);
  const mayBuildWorkflow = actions.has(WORKFLOW_EDIT) && actions.has(ASSISTANT_CONVERSE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const offered = useOfferedSuggestion();
  /** The New agent modal while it is open, with what it starts from. */
  const [creating, setCreating] = useState<NewAgentStart | null>(null);
  const buildAgent = () => setCreating({});
  const modal = creating && (
    <Suspense fallback={null}>
      <NewAgentDialog
        initialName={creating.name}
        initialDescription={creating.description}
        initialWay={creating.fromSuggestion ? "assistant" : undefined}
        fromSuggestion={creating.fromSuggestion}
        onClose={() => setCreating(null)}
      />
    </Suspense>
  );

  if (!offered) {
    return (
      <>
        <BuildHero mayBuild={mayBuild} mayBuildWorkflow={mayBuildWorkflow} busy={busy} error={error} onAgent={buildAgent} onWorkflow={() => navigate(BUILD_WORKFLOW_PATH)} />
        {modal}
      </>
    );
  }

  return (
    <div className="grid gap-6">
      {modal}
      {error && <ApiErrorMessage error={error} />}
      {offered && (
        <SuggestionCard
          suggestion={offered}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          onAgent={() => setCreating({ name: shortName(offered.title), description: offered.request, fromSuggestion: true })}
        />
      )}
      <section aria-labelledby="build-choice-title" className="grid gap-3">
        <div className="grid gap-1">
          <h2 id="build-choice-title" className={offered ? "text-base font-semibold" : "text-lg font-semibold"}>
            {offered ? t("assistant.onboarding.scratch_title") : t("assistant.onboarding.done_title")}
          </h2>
          {!offered && <p className="text-sm text-fg-muted">{t("assistant.onboarding.done_body")}</p>}
        </div>
        <div className="flex flex-wrap items-start gap-3">
          {mayBuild && (
            <Button variant={offered ? "secondary" : "primary"} aria-haspopup="dialog" disabled={busy} onClick={buildAgent}>
              <Bot aria-hidden />
              {t("assistant.onboarding.build_agent")}
            </Button>
          )}
          {mayBuildWorkflow && (
            <Button variant="secondary" disabled={busy} onClick={() => navigate(BUILD_WORKFLOW_PATH)}>
              <Workflow aria-hidden />
              {t("assistant.onboarding.build_workflow")}
            </Button>
          )}
        </div>
        <BuilderModelLine />
        {!mayBuild && (
          <div>
            <LockLine message={t("assistant.onboarding.agent_not_allowed")} />
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * The choice of what to build when nothing is suggested: a centred title beside a soft mark, and one
 * large card per kind. **A card starts its build at once** (no select-then-Continue step), so it keeps
 * the name and the action the button had: its accessible name is still "Build an agent" or "Build a
 * workflow" (`aria-label`), and the line under it is its description, not part of the name.
 */
function BuildHero({
  mayBuild,
  mayBuildWorkflow,
  busy,
  error,
  onAgent,
  onWorkflow,
}: {
  mayBuild: boolean;
  mayBuildWorkflow: boolean;
  busy: boolean;
  error: ApiErrorBody | null;
  onAgent(): void;
  onWorkflow(): void;
}) {
  const t = useT();
  const agentBody = useId();
  const workflowBody = useId();
  return (
    <section aria-labelledby="build-choice-title" className="mx-auto grid w-full max-w-4xl gap-stack-xl py-stack-lg">
      <div className="flex flex-col items-center gap-6 text-center sm:flex-row sm:justify-center sm:text-left">
        <div aria-hidden className="relative grid size-28 shrink-0 place-items-center">
          <div className="absolute inset-0 rounded-full bg-accent-subtle blur-xl" />
          <div className="relative grid size-24 place-items-center rounded-full border border-border bg-surface">
            <Sparkles className="size-8 text-accent" />
          </div>
        </div>
        <div className="grid max-w-md gap-2">
          <h2 id="build-choice-title" className="text-2xl font-semibold text-fg">
            {t("assistant.onboarding.done_title")}
          </h2>
          <p className="text-fg-muted">{t("assistant.onboarding.done_body")}</p>
        </div>
      </div>
      {error && <ApiErrorMessage error={error} />}
      <div className="grid gap-4 sm:grid-cols-2">
        {mayBuild && (
          <ChoiceCard icon={<Bot aria-hidden className="size-6" />} label={t("assistant.onboarding.build_agent")} body={t("assistant.build_choice.agent_body")} bodyId={agentBody} disabled={busy} onClick={onAgent} />
        )}
        {mayBuildWorkflow && (
          <ChoiceCard icon={<Workflow aria-hidden className="size-6" />} label={t("assistant.onboarding.build_workflow")} body={t("assistant.build_choice.workflow_body")} bodyId={workflowBody} disabled={busy} onClick={onWorkflow} />
        )}
      </div>
      <BuilderModelLine centered />
      {!mayBuild && (
        <div className="text-center">
          <LockLine message={t("assistant.onboarding.agent_not_allowed")} />
        </div>
      )}
    </section>
  );
}

function ChoiceCard({ icon, label, body, bodyId, disabled, onClick }: { icon: ReactNode; label: string; body: string; bodyId: string; disabled: boolean; onClick(): void }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-describedby={bodyId}
      disabled={disabled}
      onClick={onClick}
      className="group flex items-center gap-4 rounded-lg border border-border bg-surface p-inset-md text-left transition-colors hover:border-accent hover:bg-accent-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-md bg-accent-subtle text-accent">{icon}</span>
      <span className="grid gap-1">
        <span className="font-semibold text-fg">{label}</span>
        <span id={bodyId} className="text-sm text-fg-muted">
          {body}
        </span>
      </span>
    </button>
  );
}

/**
 * The profile's suggestion when the person may build its kind (`agent.edit` or `workflow.edit`, and
 * `assistant.converse`), else `null`: what Home offers with **Build this**.
 */
export function useOfferedSuggestion(): OnboardingSuggestion | null {
  const actions = useMyActions();
  const suggestion = useOnboardingProfileQuery().data.suggestion ?? null;
  if (!suggestion || !actions.has(ASSISTANT_CONVERSE)) return null;
  return actions.has(suggestion.kind === "agent" ? AGENT_EDIT : WORKFLOW_EDIT) ? suggestion : null;
}

/**
 * The suggestion, **Build this** and **Dismiss** (M15, amended 2026-11-27, OpenAgenticFramework#569).
 *
 * - **Build this sends nothing by itself.** For an agent it opens the New agent modal with the
 *   suggestion's title as the name and its request as the description (`onAgent`); starting with the
 *   assistant there sends them as the first message and clears the suggestion, and closing the modal
 *   keeps it offered. For a workflow it opens a new `build_workflow` conversation and goes to its
 *   builder with the request prefilled in the message box (`rememberSuggestionPrefill`); the chat
 *   clears the suggestion when that first message is sent (`AssistantChat`).
 * - **Dismiss** clears it (`saveOnboardingProfile` with `suggestion: null`).
 */
function SuggestionCard({
  suggestion,
  busy,
  setBusy,
  setError,
  onAgent,
}: {
  suggestion: OnboardingSuggestion;
  busy: boolean;
  setBusy(busy: boolean): void;
  setError(error: ApiErrorBody | null): void;
  onAgent(): void;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();

  // Which button started the call, so that one is busy and the other only waits.
  const [doing, setDoing] = useState<"build" | "dismiss" | null>(null);
  const build = async () => {
    if (busy) return;
    if (suggestion.kind === "agent") return onAgent();
    setDoing("build");
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/assistant/conversations", { body: { mode: "build_workflow" } });
      if (!data) throw refused;
      rememberSuggestionPrefill(data.id, suggestion.request);
      navigate(`${BUILD_WORKFLOW_PATH}/${encodeURIComponent(data.id)}`);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
      setDoing(null);
    }
  };

  const dismiss = async () => {
    if (busy) return;
    setDoing("dismiss");
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.PUT("/v1/assistant/profile", { body: { question_asked: false, suggestion: null } });
      if (!data) throw refused;
      await queryClient.invalidateQueries({ queryKey: PROFILE_KEY });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
      setDoing(null);
    }
  };

  return (
    <section aria-labelledby="suggestion-title" data-testid="onboarding-suggestion" className="grid gap-3 rounded-lg border border-border p-4">
      <div className="grid gap-1">
        <h2 id="suggestion-title" className="text-lg font-semibold">
          {t("assistant.onboarding.suggestion_title")}
        </h2>
        <p className="text-base font-medium text-fg">{suggestion.title}</p>
        <p className="text-sm whitespace-pre-wrap text-fg-muted">{suggestion.request}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          className="w-fit"
          aria-haspopup={suggestion.kind === "agent" ? "dialog" : undefined}
          busy={doing === "build"}
          busyLabel={t("ds.busy.starting")}
          disabled={busy && doing !== "build"}
          onClick={() => void build()}
        >
          {suggestion.kind === "agent" ? <Bot aria-hidden /> : <Workflow aria-hidden />}
          {t("assistant.onboarding.build_this")}
        </Button>
        <Button variant="ghost" busy={doing === "dismiss"} busyLabel={t("ds.busy.updating")} disabled={busy && doing !== "dismiss"} onClick={() => void dismiss()}>
          {t("assistant.onboarding.dismiss")}
        </Button>
      </div>
    </section>
  );
}
