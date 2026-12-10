// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The assistant's place on Home** (M15 rule 2 and 3; design 6.7, 7.1–7.3). What it shows follows
 * `getAssistantStatus`:
 *
 * - `needs_provider` → the short provider form, then the assistant's model (`ProviderFormGate`);
 * - `model_cannot_use_tools` → "This model can't use tools, so it can't build for you. Pick
 *   another." with the provider and model picker (`ModelCannotUseTools`);
 * - `ready` → the onboarding wizard for somebody who has neither finished nor skipped it, and
 *   otherwise the choice of what to build, or a way back to the agent they are building.
 *
 * **Building happens in the agent builder** (`/agents/build/<conversation>`), never in a chat on
 * Home: the assistant's requests (create, test, publish) wait for a person on approval cards, and
 * only the builder shows them. A chat here left the first `agents.create` waiting on a card nobody
 * could see (oaf-ui#112). "Build an agent" opens the conversation and goes to the builder.
 *
 * Every write it offers is gated by what `listRoles` gives the person's role, and the server
 * decides each call either way. Here that is `assistant.converse`, which `discardAssistantConversation`
 * and `createConversation` both check: without it the build notice still reads — the notice itself is
 * `assistant.read` — but Discard and "Build something new" are not offered, because a control that can
 * only be refused is worse than no control. **"Continue building" is not a write and stays**: reading a
 * conversation is `assistant.read`, so taking the link away would remove what the person may do. The
 * builder gates its own writes.
 */
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Bot, Plus, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { Link, navigate } from "../../shell/router";
import AssistantNotInstalled, { useAssistantPackage } from "./AssistantNotInstalled";
import { BuilderModelLine } from "./BuilderModelLine";
import ModelCannotUseTools from "./ModelCannotUseTools";
import OnboardingWizard, { BuildChoice, useOfferedSuggestion } from "./OnboardingWizard";
import ProviderFormGate from "./ProviderFormGate";
import { ASSISTANT_CONVERSE, BUILDS_KEY, agentBuilderPath, useAssistantStatus, useOnboardingProfile, type Conversation } from "./assistant";

type Build = components["schemas"]["AssistantBuild"];

export default function AssistantPlace() {
  const status = useAssistantStatus();
  if (status.state === "needs_provider") return <ProviderFormGate />;
  if (status.state === "model_cannot_use_tools") return <ModelCannotUseTools model={status.model} />;
  return <ReadyPlace />;
}

function ReadyPlace() {
  const profile = useOnboardingProfile();
  // Whether the assistant's own package is here at all (OpenAgenticFramework#725). Read before the
  // wizard is rendered, so a release that cannot run the assistant does not start a conversation
  // that is refused and then tell the person to try again shortly.
  const assistantPackage = useAssistantPackage();
  /** `"choice"` after "Start a new one". */
  const [choosing, setChoosing] = useState(false);
  // A conversation "Build an agent" opened is built in the agent builder, where its requests show.
  const started = (conversation: Conversation) => navigate(agentBuilderPath(conversation.id));
  return <ReadyBody choosing={choosing} setChoosing={setChoosing} started={started} profile={profile} assistantPackage={assistantPackage} />;
}

function ReadyBody({
  choosing,
  setChoosing,
  started,
  profile,
  assistantPackage,
}: {
  choosing: boolean;
  setChoosing(v: boolean): void;
  started(conversation: Conversation): void;
  profile: ReturnType<typeof useOnboardingProfile>;
  assistantPackage: ReturnType<typeof useAssistantPackage>;
}) {
  const t = useT();
  if (choosing) return <BuildChoice onStarted={started} />;
  if (!profile.completed && !profile.skipped) {
    // `unreadable` keeps the wizard: a refused read of the package list says nothing about this
    // installation, and must not print a permanent verdict. `loading` holds the wizard back rather
    // than starting a conversation we may be about to replace.
    if (assistantPackage === "absent") return <AssistantNotInstalled />;
    if (assistantPackage === "loading") return <p className="text-sm text-fg-muted">{t("assistant.onboarding.starting")}</p>;
    return <OnboardingWizard onStarted={started} />;
  }
  return <Latest onStarted={started} onNew={() => setChoosing(true)} />;
}

/**
 * After onboarding: the person's newest build in progress, or the choice of what to build. Which
 * builds are in progress is the server's answer (`listAssistantBuilds`, OpenAgenticFramework#664): a
 * draft never published, or a conversation waiting on the person. An open conversation alone is not.
 */
function Latest({ onStarted, onNew }: { onStarted(conversation: Conversation): void; onNew(): void }) {
  const client = useApi();
  const latest = useSuspenseQuery({
    queryKey: BUILDS_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/assistant/builds", { params: { query: { mode: "build_agent" } } });
      if (!data) throw error;
      return data.items[0] ?? null;
    },
  }).data;
  // A suggestion still offered is shown first, with Continue building under it, never hidden by
  // the open build (OpenAgenticFramework#569).
  const offered = useOfferedSuggestion();
  if (!latest) return <BuildChoice onStarted={onStarted} />;
  if (!offered) return <Building build={latest} onNew={onNew} showModel />;
  return (
    <div className="grid gap-6">
      <BuildChoice onStarted={onStarted} />
      <Building build={latest} />
    </div>
  );
}

/**
 * The person's build in progress, named: back to it in the agent builder, Discard, or a new one.
 * `showModel` puts the assistant's model under the buttons; off when the build choice above it
 * already shows that line.
 */
function Building({ build, onNew, showModel = false }: { build: Build; onNew?(): void; showModel?: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const { conversation, draft } = build;
  // `discardAssistantConversation` checks `assistant.converse`, and so does the `createConversation`
  // behind "Build something new"; a role without it is not offered either (the service still decides).
  const mayConverse = useMyActions().has(ASSISTANT_CONVERSE);

  // Closes the conversation; the draft stays where it is.
  const discard = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/assistant/conversations/{conversation_id}/discard", { params: { path: { conversation_id: conversation.id } } });
      if (!data) throw refused;
      await queryClient.invalidateQueries({ queryKey: ["assistant"] });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="assistant-building" className="grid gap-3">
      <h2 id="assistant-building" className="text-lg font-semibold">
        {t("assistant.build.title")}
      </h2>
      <p className="text-sm text-fg-muted">
        {draft
          ? t("assistant.build.draft", { name: draft.name, when: new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(draft.updated_at)) })
          : t("assistant.build.waiting")}{" "}
        {/* Both of these name Discard, so neither is said to a role that is not offered it. */}
        {mayConverse && t(draft ? "assistant.build.discard_keeps_draft" : "assistant.build.discard_closes")}
      </p>
      {error && <ApiErrorMessage error={error} />}
      <div className="flex flex-wrap items-start gap-3">
        <Button asChild>
          <Link href={agentBuilderPath(conversation.id)}>
            <Bot aria-hidden />
            {t("assistant.build.continue")}
          </Link>
        </Button>
        {onNew && mayConverse && (
          <Button variant="secondary" onClick={onNew}>
            <Plus aria-hidden />
            {t("assistant.build.new")}
          </Button>
        )}
        {mayConverse && (
          <Button variant="ghost" disabled={busy} onClick={() => void discard()}>
            <X aria-hidden />
            {t("assistant.build.discard")}
          </Button>
        )}
      </div>
      {showModel && <BuilderModelLine />}
    </section>
  );
}
