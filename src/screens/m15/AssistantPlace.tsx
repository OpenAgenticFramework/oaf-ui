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
 *   otherwise Home's own view (`home/HomeView.tsx`, Home v2): the start (New agent, New workflow,
 *   examples) and "Since your last visit", whose Drafts rows lead back to the builds in progress.
 *
 * **The first three states keep Home's reading width** (`content`, a `PageHeader` "Home"): a form or a
 * conversation reads at 760. Only Home's own view takes the wider Home width (`list`, LAYOUT.md).
 *
 * **The model picker is here only while the assistant cannot work** (the first two states). Once it
 * is ready, the model is named under the build buttons and "Change model" links to Settings → Models,
 * the one place it is changed (`BuilderModelLine`; oaf-ui#109, decision 20).
 *
 * **Building happens in the agent builder** (`/agents/build/<conversation>`), never in a chat on
 * Home: the assistant's requests (create, test, publish) wait for a person on approval cards, and
 * only the builder shows them. A chat here left the first `agents.create` waiting on a card nobody
 * could see (oaf-ui#112). "New agent" opens the New agent modal (redesign C4a), whose assistant
 * option opens the conversation with the description as its first message and goes to the builder.
 *
 * Every write Home offers is gated by what `listRoles` gives the person's role, and the server decides
 * each call either way (`HomeStart.tsx`). **"Continue" on a draft is not a write and stays** for anybody
 * who may read the assistant: the builder gates its own writes.
 */
import type { ReactNode } from "react";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import HomeView from "../home/HomeView";
import { ActWithoutAskingBanner } from "./actWithoutAsking";
import AssistantNotInstalled, { useAssistantPackage } from "./AssistantNotInstalled";
import ModelCannotUseTools from "./ModelCannotUseTools";
import OnboardingWizard from "./OnboardingWizard";
import ProviderFormGate from "./ProviderFormGate";
import { useAssistantStatus, useOnboardingProfile } from "./assistant";

addCatalogue(assistantScreenWords);

export default function AssistantPlace() {
  const status = useAssistantStatus();
  if (status.state === "needs_provider")
    return (
      <AssistantFrame>
        <ProviderFormGate />
      </AssistantFrame>
    );
  if (status.state === "model_cannot_use_tools")
    return (
      <AssistantFrame>
        <ModelCannotUseTools model={status.model} />
      </AssistantFrame>
    );
  return <ReadyPlace />;
}

/** Home at reading width, as before Home v2, for the provider form, the model picker and the onboarding. */
function AssistantFrame({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <Page width="content">
      <PageHeader title={t("nav.home")} />
      <ActWithoutAskingBanner />
      <section aria-label={t("assistant.label")} className="oaf-plate grid">
        {children}
      </section>
    </Page>
  );
}

function ReadyPlace() {
  const t = useT();
  const profile = useOnboardingProfile();
  // Whether the assistant's own package is here at all (OpenAgenticFramework#725). Read before the
  // wizard is rendered, so a release that cannot run the assistant does not start a conversation
  // that is refused and then tell the person to try again shortly.
  const assistantPackage = useAssistantPackage();
  if (profile.completed || profile.skipped) return <HomeView />;
  // `unreadable` keeps the wizard: a refused read of the package list says nothing about this
  // installation, and must not print a permanent verdict. `loading` holds the wizard back rather
  // than starting a conversation we may be about to replace.
  return (
    <AssistantFrame>
      {assistantPackage === "absent" ? (
        <AssistantNotInstalled />
      ) : assistantPackage === "loading" ? (
        <p className="text-sm text-fg-muted">{t("assistant.onboarding.starting")}</p>
      ) : (
        <OnboardingWizard />
      )}
    </AssistantFrame>
  );
}
