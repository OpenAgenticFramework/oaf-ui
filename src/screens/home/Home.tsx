// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Home** (M16's landing, P1-31; grown by M15 in phase 3; Home v2 of 2026-12-26): the workspace's front
 * page. M17's last setup step lands here, so a fresh install's first admin meets the assistant — the
 * provider form, then onboarding — without being sent anywhere else.
 *
 * - With `assistant.read`, the assistant's place decides (`m15/AssistantPlace.tsx`): the provider form,
 *   the model picker or the onboarding at reading width, then Home's own view.
 * - Without it, Home's own view straight away (`HomeView.tsx`): nothing to start with the assistant, so
 *   "Welcome back", the lock line and "Since your last visit".
 *
 * Both load with Home, not with every first load (`check:bundle-size`).
 */
import { Suspense, type ReactNode } from "react";
import { useMyActions } from "../../api/react";
import { ReadErrorBoundary } from "../../ds/patterns/ErrorBoundary";
import { RouteFallback } from "../../ds/patterns/Loading";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { lazyRoute } from "../../lazyRoute";
import { ASSISTANT_READ } from "../m15/assistant";

const AssistantPlace = lazyRoute(() => import("../m15/AssistantPlace"));
const HomeView = lazyRoute(() => import("./HomeView"));

export default function Home() {
  const t = useT();
  const mayRead = useMyActions().has(ASSISTANT_READ);
  // A failed first read keeps the page and its title around the error (Home's own title is part of its view).
  const frame = (error: ReactNode) => (
    <Page width="content">
      <PageHeader title={t("nav.home")} />
      {error}
    </Page>
  );
  return (
    <ReadErrorBoundary inPage frame={frame}>
      {/* Nothing for 300 ms, then the activity bar (feedback states, loading A). */}
      <Suspense fallback={<RouteFallback />}>{mayRead ? <AssistantPlace /> : <HomeView />}</Suspense>
    </ReadErrorBoundary>
  );
}
