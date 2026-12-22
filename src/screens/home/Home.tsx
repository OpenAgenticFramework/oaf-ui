// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Home** (M16's landing, P1-31; grown by M15 in phase 3): the workspace's front page, where the
 * assistant lives. M17's last setup step lands here, so a fresh install's first admin meets the
 * assistant — the provider form, then onboarding — without being sent anywhere else.
 *
 * A role `listRoles` does not give `assistant.read` keeps the teaching empty state Home had before.
 */
import { Suspense } from "react";
import { useMyActions } from "../../api/react";
import { ReadErrorBoundary } from "../../ds/patterns/ErrorBoundary";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { RouteFallback } from "../../ds/patterns/Loading";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { helpUrl } from "../../shell/help";
import { ActWithoutAskingBanner } from "../m15/actWithoutAsking";
import { ASSISTANT_READ } from "../m15/assistant";
import { lazyRoute } from "../../lazyRoute";

// Loaded with Home, not with every first load (`check:bundle-size`).
const AssistantPlace = lazyRoute(() => import("../m15/AssistantPlace"));

export default function Home() {
  const t = useT();
  const mayRead = useMyActions().has(ASSISTANT_READ);
  return (
    <Page width="content">
      <PageHeader title={t("nav.home")} />
      {mayRead && <ActWithoutAskingBanner />}
      {mayRead ? (
        <section aria-label={t("assistant.label")} className="grid">
          <ReadErrorBoundary inPage>
            {/* Nothing for 300 ms, then the activity bar on the section's top edge (feedback states, loading A). */}
            <Suspense fallback={<RouteFallback />}>
              <AssistantPlace />
            </Suspense>
          </ReadErrorBoundary>
        </section>
      ) : (
        <EmptyState titleKey="pages.home.title" bodyKey="pages.home.body" helpHref={helpUrl("home")} />
      )}
    </Page>
  );
}
