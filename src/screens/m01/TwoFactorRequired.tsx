// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What a member of a workspace that requires two-factor sees before they have enrolled
 * (oaf-api#122, oaf-ui#56): the enrolment, and a way out.
 *
 * **It is drawn outside the app shell**, for the reason the first-run wizard is: this session is
 * refused everything but the person's own profile, the two enrolment calls, refresh and logout, so a
 * shell that read the workspace, the memberships and the role catalogue to draw its top bar would
 * show a refusal nobody had earned. The person is not even told which workspace asked, because the
 * workspace is one of the things they cannot read.
 *
 * **It offers a log out and nothing else.** They cannot list their workspaces, so they cannot switch
 * to one that would let them in — leaving means signing out.
 *
 * **Confirming the code is enough.** `confirmTwoFactorEnrollment` records the factor on this
 * session's family, so the same session works afterwards with no new login: the holder is told the
 * refusal no longer stands, everything read under it is dropped, and the shell reads again.
 */
import { useQueryClient } from "@tanstack/react-query";
import { ME_KEY, useSessionHolder, type Me } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Banner } from "../../ds/patterns/Banner";
import { usePageTitle } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/twoFactor.json";
import TwoFactorStep from "../setup/TwoFactorStep";

addCatalogue(words);

export default function TwoFactorRequired() {
  const t = useT();
  const session = useSessionHolder();
  const queryClient = useQueryClient();
  usePageTitle(t("two_factor.required.title"));

  const enrolled = () => {
    // The cached profile says so in the same step, so nothing between here and the shell reads the
    // answer this session was admitted on.
    queryClient.setQueryData<Me>(ME_KEY, (me) => (me ? { ...me, two_factor_enrolled: true } : me));
    // The refusal no longer stands; this is what takes this screen off and the shell back on.
    session.enrolled();
    // Everything the shell tried to read while it was refused is an error in the cache. Reset rather
    // than invalidate: a failed query is not refetched by invalidation while nothing is mounted.
    void queryClient.resetQueries();
  };

  return (
    <main className="oaf-plate mx-auto grid w-full max-w-md gap-4 p-6 md:p-8">
      <p className="text-sm font-medium text-fg-muted">{t("app.title")}</p>
      <h1 className="text-2xl font-semibold text-fg">{t("two_factor.required.title")}</h1>
      <section className="grid gap-4 rounded-lg border border-border bg-surface p-4 md:p-6">
        {/* A hard block: nothing else is reachable until this is done, so it is said in the blocked tone (F-089). */}
        <Banner tone="blocked" data-testid="two-factor-required">
          <p>{t("two_factor.required.body")}</p>
        </Banner>
        <TwoFactorStep onEnrolled={enrolled} note={<p className="text-sm text-fg-muted">{t("two_factor.required.other_sessions")}</p>} />
      </section>
      <Button variant="secondary" className="w-fit" onClick={() => void session.logout()}>
        {t("two_factor.required.logout")}
      </Button>
    </main>
  );
}
