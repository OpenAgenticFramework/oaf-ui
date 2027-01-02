// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Home's start** (Home v2, the mockup approved on 2026-12-26): the first and most
 * visible part of Home once the assistant is ready. A heading, one plain line, **New agent** (the one
 * primary) and **New workflow**, the profile's suggestion when there is one, four one-click examples and
 * the assistant's model. It replaces the centred "What would you like to build?" with its glowing mark and
 * icon cards: the accent is for the primary action, links, focus and the current item, never decoration
 * (`src/ds/TOKENS.md` rule 5).
 *
 * - **New agent opens the New agent modal** (redesign C4a), **New workflow the New workflow modal**
 *   (oaf-ui#121), over Home. An agent example opens the New agent modal with the example's title
 *   as the name and its line as the description, the assistant chosen; a workflow example opens the New
 *   workflow modal the same way. Nothing is created until the person confirms there.
 * - **Who may build what**: an agent needs `agent.edit`, a workflow `workflow.edit`, both with
 *   `assistant.converse` (the service decides either way). A role that may build one kind but not the other
 *   is told so in one lock line; a role that may build neither reads "Welcome back", the agents lock line,
 *   and no buttons, examples or model line (the model line is about building).
 * - **Each example card leads with its drawing** (decision 7, "Drawings, full scope"): a band-sized
 *   `Illustration`, blue for an agent and white-grey for a workflow, decorative and `aria-hidden`; the card's
 *   words carry the meaning (TOKENS.md "Illustrations"). Still: Home is seen often, so the four never draw in.
 *   Phones fold the cards to one line with the drawing as a 76 by 44 thumbnail beside the title.
 * - `level` 2 when the page already has its h1 (the onboarding wizard's end, inside Home's own page).
 * - **The document title is Home's** (WCAG 2.4.2): at level 1 this draws the page's h1, so it sets the title
 *   (`HomeTitle`), as `PageHeader` did before Home's heading became the start's own.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Bot, Plus, Workflow } from "lucide-react";
import { Suspense, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Illustration, type IllustrationName } from "../../ds/illustration";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { LockLine } from "../../ds/patterns/LockLine";
import { usePageTitle } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/home.json";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { lazyRoute } from "../../lazyRoute";
import { navigate } from "../../shell/router";
import type { NewAgentDialogProps } from "../m06/NewAgentDialog";
import type { NewWorkflowDialogProps } from "../m08/NewWorkflowDialog";
import { WORKFLOW_EDIT } from "../m08/workflows";
import { BuilderModelLine } from "./BuilderModelLine";
import { shortName } from "./suggestionName";
import { AGENT_EDIT, ASSISTANT_CONVERSE, ASSISTANT_READ, mayBuildAgent, BUILD_WORKFLOW_PATH, PROFILE_KEY, rememberSuggestionPrefill, useOnboardingProfileQuery, type OnboardingSuggestion } from "./assistant";

// Home's words load with Home, not with the first page (`check:bundle-size`).
addCatalogue(words);
addCatalogue(assistantScreenWords);

// The two create modals load with their own words when a button or an example opens them.
const NewAgentDialog = lazyRoute(() => import("../m06/NewAgentDialog"));
const NewWorkflowDialog = lazyRoute(() => import("../m08/NewWorkflowDialog"));

type NewAgentStart = Pick<NewAgentDialogProps, "fromSuggestion" | "initialWay"> & { name?: string; description?: string };
type NewWorkflowStart = Pick<NewWorkflowDialogProps, "initialWay"> & { name?: string; sentence?: string };

/** The examples as drawn (mockup v2): two agents, two workflows; the words are in `lazy/home.json`. */
export const HOME_EXAMPLES = [
  { key: "news", kind: "agent", drawing: "exampleNews" },
  { key: "emails", kind: "agent", drawing: "exampleEmail" },
  { key: "tickets", kind: "workflow", drawing: "exampleTriage" },
  { key: "meeting_notes", kind: "workflow", drawing: "exampleNotes" },
] as const satisfies readonly { key: string; kind: "agent" | "workflow"; drawing: IllustrationName }[];

/** Who may start what from Home; the service decides each call either way. */
export function useMayBuild(): { agent: boolean; workflow: boolean } {
  const actions = useMyActions();
  return { agent: mayBuildAgent(actions), workflow: actions.has(ASSISTANT_CONVERSE) && actions.has(WORKFLOW_EDIT) };
}

/** The lock line a role is shown, or `null` when it may build both kinds (answer 8 of the Home questions). */
export function lockLineKey(may: { agent: boolean; workflow: boolean }): string | null {
  if (!may.agent) return "assistant.onboarding.agent_not_allowed";
  if (!may.workflow) return "home.start.workflow_not_allowed";
  return null;
}

/** Sets the tab's title to "Home - <product>"; drawn only where HomeStart draws the page's h1 (a hook cannot be conditional). */
function HomeTitle() {
  usePageTitle(useT()("nav.home"));
  return null;
}

export function HomeStart({ level = 1, headingId = "home-start-title" }: { level?: 1 | 2; headingId?: string }) {
  const t = useT();
  const may = useMayBuild();
  // The profile (and its suggestion) is `assistant.read`: a role without it is not asked for it.
  const mayRead = useMyActions().has(ASSISTANT_READ);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [agentStart, setAgentStart] = useState<NewAgentStart | null>(null);
  const [workflowStart, setWorkflowStart] = useState<NewWorkflowStart | null>(null);
  const mayAny = may.agent || may.workflow;
  const lock = lockLineKey(may);
  const Heading = level === 1 ? "h1" : "h2";
  const examples = HOME_EXAMPLES.filter((example) => may[example.kind]);

  const openExample = (example: (typeof HOME_EXAMPLES)[number]) => {
    const name = t(`home.start.example.${example.key}.title`);
    const text = t(`home.start.example.${example.key}.text`);
    if (example.kind === "agent") setAgentStart({ name, description: text, initialWay: "assistant" });
    else setWorkflowStart({ name, sentence: text, initialWay: "assistant" });
  };

  return (
    <section aria-labelledby={headingId} className="home-start">
      {level === 1 && <HomeTitle />}
      <div className="home-intro">
        <Heading id={headingId} className="oaf-plate w-fit text-display font-semibold text-fg">
          {mayAny ? t("home.start.title") : t("home.start.welcome")}
        </Heading>
        {mayAny && <p className="oaf-plate w-fit max-w-prose text-body text-fg-muted">{t("home.start.lead")}</p>}
        {lock && (
          <div className="oaf-plate flex w-fit items-center py-stack-xs">
            <LockLine message={t(lock)} />
          </div>
        )}
        {mayAny && (
          <div className="home-cta">
            {may.agent && (
              <Button size="lg" aria-haspopup="dialog" disabled={busy} onClick={() => setAgentStart({})}>
                <Plus aria-hidden />
                {t("home.start.new_agent")}
              </Button>
            )}
            {may.workflow && (
              <Button size="lg" variant="secondary" aria-haspopup="dialog" disabled={busy} onClick={() => setWorkflowStart({})}>
                <Plus aria-hidden />
                {t("home.start.new_workflow")}
              </Button>
            )}
          </div>
        )}
      </div>
      {error && <ApiErrorMessage error={error} />}
      {mayRead && mayAny && (
        <OfferedSuggestion
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          onAgent={(offered) => setAgentStart({ name: shortName(offered.title), description: offered.request, fromSuggestion: true, initialWay: "assistant" })}
        />
      )}
      {examples.length > 0 && (
        <div className="home-examples">
          <h2 id={`${headingId}-examples`} className="oaf-plate w-fit text-ui font-semibold text-fg">
            {t("home.start.examples_title")}
          </h2>
          <ul aria-labelledby={`${headingId}-examples`} className="home-examples__list">
            {examples.map((example) => (
              <li key={example.key}>
                <button type="button" aria-haspopup="dialog" disabled={busy} className="home-example" onClick={() => openExample(example)}>
                  <Illustration name={example.drawing} draw={false} className="home-example__drawing" />
                  <span className="home-example__title text-body font-medium text-fg">{t(`home.start.example.${example.key}.title`)}</span>
                  <span className="home-example__text text-ui text-fg-muted">{t(`home.start.example.${example.key}.text`)}</span>
                  <span className="home-example__kind text-caption text-fg-muted">{t(example.kind === "agent" ? "home.start.kind_agent" : "home.start.kind_workflow")}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {mayAny && <BuilderModelLine home />}
      {agentStart && (
        <Suspense fallback={null}>
          <NewAgentDialog
            initialName={agentStart.name}
            initialDescription={agentStart.description}
            initialWay={agentStart.initialWay}
            fromSuggestion={agentStart.fromSuggestion}
            onClose={() => setAgentStart(null)}
          />
        </Suspense>
      )}
      {workflowStart && (
        <Suspense fallback={null}>
          <NewWorkflowDialog initialName={workflowStart.name} initialSentence={workflowStart.sentence} initialWay={workflowStart.initialWay} onClose={() => setWorkflowStart(null)} />
        </Suspense>
      )}
    </section>
  );
}

/** The profile's suggestion with Build this and Dismiss, when one is offered to this person. */
function OfferedSuggestion({ onAgent, ...rest }: Omit<Parameters<typeof SuggestionCard>[0], "suggestion" | "onAgent"> & { onAgent(offered: OnboardingSuggestion): void }) {
  const offered = useOfferedSuggestion();
  return offered ? <SuggestionCard suggestion={offered} onAgent={() => onAgent(offered)} {...rest} /> : null;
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
    <section aria-labelledby="suggestion-title" data-testid="onboarding-suggestion" className="grid gap-stack-sm rounded-lg border border-border bg-page p-inset-md">
      <div className="grid gap-stack-xs">
        <h2 id="suggestion-title" className="text-title font-semibold">
          {t("assistant.onboarding.suggestion_title")}
        </h2>
        <p className="text-base font-medium text-fg">{suggestion.title}</p>
        <p className="text-ui whitespace-pre-wrap text-fg-muted">{suggestion.request}</p>
      </div>
      <div className="flex flex-wrap items-center gap-inline-sm">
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
