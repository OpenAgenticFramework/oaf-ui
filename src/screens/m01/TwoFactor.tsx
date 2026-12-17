// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Account → Two-factor verification** (oaf-ui#56): set it up, and remove it.
 *
 * Enrolment is the wizard's own `TwoFactorStep` (`startTwoFactorEnrollment` then
 * `confirmTwoFactorEnrollment`), with its "this step cannot be skipped" line replaced: that sentence
 * is about the installation operator, and here enrolment is usually a choice. It begins when the
 * person presses **Set up**, not when the page opens (see `Add`).
 *
 * **Removal says why before it refuses.** `removeTwoFactor` is answered
 * `auth.two_factor_required_for_role` while something requires the enrolment — the workspace's own
 * policy, or being the operator of the server. Both are knowable before the person types a code:
 * `is_operator` is on their profile and the policy is a read. So where the reason is known the
 * removal is not offered at all, with the reason in its place; where it is not, the form stands, and
 * a refusal reads the policy again so the workspace is named only when it is the workspace.
 *
 * Loaded with its route, and its words with it (`lazy/twoFactor.json`), so the first load does not
 * grow by a screen most people open once.
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ME_KEY, useApi, useMe, type Me } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/twoFactor.json";
import { Link } from "../../shell/router";
import { useAuthPolicy } from "../settings/authPolicy";
import TwoFactorStep from "../setup/TwoFactorStep";

addCatalogue(words);

/**
 * The refusal `removeTwoFactor` answers while something requires the enrolment: the workspace, the
 * installation, or owning a workspace that publishes. It does not say which.
 */
const REQUIRED_FOR_ROLE = "auth.two_factor_required_for_role";

/**
 * **What just happened is held here and not in the two sections**, because the section is chosen by
 * `two_factor_enrolled` and each outcome changes it: a removal that said so inside `Remove` would be
 * unmounted by its own success and replaced by a fresh enrolment nobody asked to start.
 */
type Outcome = "added" | "removed";

export default function TwoFactor() {
  const t = useT();
  const me = useMe();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  return (
    <Page width="form">
      <PageHeader title={t("two_factor.title")} />
      <Badge tone={me.two_factor_enrolled ? "ok" : "neutral"}>{me.two_factor_enrolled ? t("two_factor.on") : t("two_factor.off")}</Badge>
      {outcome !== null && (
        <p role="status" className="text-sm text-fg">
          {t(outcome === "added" ? "two_factor.added" : "two_factor.removed")}
        </p>
      )}
      {outcome === null && (me.two_factor_enrolled ? <Remove me={me} onRemoved={() => setOutcome("removed")} /> : <Add onAdded={() => setOutcome("added")} />)}
      <Link href="/account" className="w-fit text-sm text-accent underline underline-offset-4">
        {t("two_factor.back")}
      </Link>
    </Page>
  );
}

/**
 * **Visiting this page starts nothing.** `startTwoFactorEnrollment` hands out a secret and the
 * service keeps one pending secret per person, so every start replaces the one before it: a page
 * that started on arrival made a new enrolment for every visit, and invalidated the secret in the
 * authenticator of somebody who had only come back to look. The contract has no call to read or
 * cancel a pending enrolment, so the only way to not create one is not to ask. The page therefore
 * states where things stand, and `TwoFactorStep` (which starts on mount) is not drawn until the
 * button is pressed.
 *
 * Pressing it again after leaving is answered from the session holder, which keeps the secret in
 * memory for a few minutes and shares it between tabs, so the same secret comes back rather than a
 * new one. After a reload that memory is gone and the press starts a new one, replacing the old.
 */
function Add({ onAdded }: { onAdded(): void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [starting, setStarting] = useState(false);
  const enrolled = () => {
    // The profile is what every other screen reads `two_factor_enrolled` from, so it says so in the
    // same step as this screen does rather than one read later.
    queryClient.setQueryData<Me>(ME_KEY, (me) => (me ? { ...me, two_factor_enrolled: true } : me));
    onAdded();
    void queryClient.invalidateQueries({ queryKey: ME_KEY });
  };
  return (
    <section className="grid gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="two-factor-add">
      <h2 id="two-factor-add" className="sr-only">
        {t("two_factor.add")}
      </h2>
      <p className="text-sm text-fg-muted">{t("two_factor.add_body")}</p>
      {starting ? (
        <TwoFactorStep onEnrolled={enrolled} note={<p className="text-sm text-fg-muted">{t("two_factor.required.other_sessions")}</p>} />
      ) : (
        <Button type="button" className="w-fit" onClick={() => setStarting(true)}>
          {t("two_factor.set_up")}
        </Button>
      )}
    </section>
  );
}

function Remove({ me, onRemoved }: { me: Me; onRemoved(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const policy = useAuthPolicy();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  // Known before anything is typed. The operator's own enrolment is required by the installation
  // (design 6.1) and outranks the workspace's policy, so it is read first and said first.
  const kept = me.is_operator ? "operator" : policy.data?.require_two_factor ? "workspace" : null;

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const { response, error: refused } = await client.DELETE("/v1/me/two-factor", { body: { code: code.trim() } });
      if (!response.ok) throw refused;
      queryClient.setQueryData<Me>(ME_KEY, (current) => (current ? { ...current, two_factor_enrolled: false } : current));
      onRemoved();
      void queryClient.invalidateQueries({ queryKey: ME_KEY });
    } catch (thrown) {
      const refused = asErrorBody(thrown);
      // An owner may have turned the setting on while this screen was open.
      if (refused.error.code === REQUIRED_FOR_ROLE) await policy.refetch();
      setError(refused);
    } finally {
      // A code is good for thirty seconds; a refused one is never the one to send again.
      setCode("");
      setBusy(false);
    }
  };

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="two-factor-remove">
      <h2 id="two-factor-remove" className="text-base font-semibold">
        {t("two_factor.remove_title")}
      </h2>
      {kept !== null ? (
        <p role={error ? "alert" : undefined} className="text-sm text-fg">
          {t(kept === "operator" ? "two_factor.kept_operator" : "two_factor.kept_workspace")}
        </p>
      ) : (
        <>
          <p className="text-sm text-fg-muted">{t("two_factor.remove_body")}</p>
          {error && <ApiErrorMessage error={error} />}
          <Form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && code.trim()) void remove();
            }}
          >
            <Field label={t("two_factor.remove_code")} description={t("two_factor.remove_code_hint")}>
              {(p) => (
                <Input
                  {...p}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  className="sm:w-40"
                />
              )}
            </Field>
            <Button type="submit" variant="danger" className="w-fit" disabled={busy || code.trim() === ""}>
              {t("two_factor.remove_submit")}
            </Button>
          </Form>
        </>
      )}
    </section>
  );
}
