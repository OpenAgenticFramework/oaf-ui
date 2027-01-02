// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the onboarding wizard is replaced by when this installation carries no `oaf/assistant`
 * package (OpenAgenticFramework#725).
 *
 * **Why a screen of its own rather than an error.** A release that pins no platform root
 * (`platform_root_fingerprint` all zeros, OpenAgenticFramework#77) stores neither platform package,
 * so every assistant run is refused with `platform.unavailable` before any engine is assigned. That
 * code is also what a brief outage answers with, and the only message we have for it says *"Try
 * again shortly"* — which is false here and will stay false for the whole release. Starting the
 * wizard anyway produced a failed run, a sentence telling the person to retry, and a **Start again**
 * button for something that cannot succeed.
 *
 * So this says it is the version rather than their installation, and offers the way forward the
 * wizard already had: `SkipLink`, which records the skip and opens Agents.
 */
import { useQuery } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import { Banner } from "../../ds/patterns/Banner";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { extensionPackagesQuery } from "../m05/data";
import SkipLink from "./SkipLink";

addCatalogue(assistantScreenWords);

/** The platform package an assistant run pins its tools from (M05 section 2, publisher `oaf`). */
export const ASSISTANT_PACKAGE = "oaf/assistant";

/**
 * Whether this installation holds the assistant's package.
 *
 * Four answers, not two, and the distinction is the point: **`unreadable` is not `absent`**. A read
 * that was refused tells us nothing about the installation, so it must leave the wizard alone rather
 * than claim a permanent fault — a 503 on this list would otherwise print "the assistant isn't part
 * of this version" on an installation where it is. `loading` is held separately so the wizard is not
 * rendered, and no onboarding conversation started, before the answer is in.
 */
export type AssistantPackage = "installed" | "absent" | "unreadable" | "loading";

export function useAssistantPackage(): AssistantPackage {
  const client = useApi();
  // The key is the Extensions screen's too, so a visit there can leave an answer in the cache that
  // the server no longer gives: a `[]` from before the package was installed, or a list that still
  // has it after it was removed. `refetchOnMount: "always"` asks again whatever the cache holds, and
  // nothing is decided until that read has landed (`isFetchedAfterMount`), failed or not. Only that
  // first read: a later refetch (an invalidation, a reconnect) keeps the verdict, so an onboarding
  // conversation already under way is not swapped for the holding line.
  const { data, isError, isFetchedAfterMount } = useQuery({ ...extensionPackagesQuery(client), retry: false, refetchOnMount: "always" });
  if (!isFetchedAfterMount) return "loading";
  if (isError) return "unreadable";
  if (!data) return "loading";
  if (data.items.some((p) => p.package === ASSISTANT_PACKAGE)) return "installed";
  // A list the read cut short cannot show that the package is missing: it may be on a later page.
  // Finding it is a verdict either way; not finding it is one only when the whole list was read.
  return data.truncated ? "unreadable" : "absent";
}

export default function AssistantNotInstalled() {
  const t = useT();
  return (
    <section aria-labelledby="assistant-unavailable-title" className="grid gap-4">
      <div className="grid gap-1">
        <h2 id="assistant-unavailable-title" className="text-lg font-semibold">
          {t("assistant.onboarding.unavailable_title")}
        </h2>
        {/* Blocked until an operator installs it (feedback states, blocked): the lock and what to do. */}
        <Banner tone="blocked">{t("assistant.onboarding.unavailable_body")}</Banner>
      </div>
      <SkipLink />
    </section>
  );
}
