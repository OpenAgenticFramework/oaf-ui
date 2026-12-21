// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Account → Two-factor verification** (oaf-ui#56): set it up, and remove it.
 *
 * Enrolment is the wizard's own `TwoFactorStep` (`startTwoFactorEnrollment` then
 * `confirmTwoFactorEnrollment`), with its "this step cannot be skipped" line replaced: that sentence
 * is about the installation operator, and here enrolment is usually a choice. It begins when the
 * person presses **Set up**, not when the page opens, and a setup already in progress is said and
 * offered to continue or start over rather than replaced (see `Add`).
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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ME_KEY, useApi, useMe, useSessionHolder, type Me } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { CircleCheck, Lock } from "lucide-react";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { Loading } from "../../ds/patterns/Loading";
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
        <p role="status" data-testid="two-factor-outcome" className="inline-flex items-start gap-inline-xs text-sm text-fg">
          <DrawIcon icon={CircleCheck} className="mt-0.5 size-icon-sm shrink-0 text-success" />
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

/** `getTwoFactorStatus`: on, off, and whether a started setup is waiting. Never the secret. */
const STATUS_KEY = ["me", "two-factor"] as const;

/**
 * **Visiting this page starts nothing.** `startTwoFactorEnrollment` hands out a secret and the
 * service keeps one pending secret per person, so every start replaces the one before it: a page
 * that started on arrival made a new enrolment for every visit, and invalidated the secret in the
 * authenticator of somebody who had only come back to look. So the page reads where things stand
 * (`getTwoFactorStatus`, which never sends the secret again), and `TwoFactorStep` (which starts on
 * mount) is not drawn until a button is pressed.
 *
 * **A setup already in progress is said, not silently replaced.** The page offers to continue it when
 * this browser still holds its secret (the session holder keeps it in memory for a few minutes and
 * shares it between tabs), and to start over in any case. Starting over cancels the pending one
 * first (`cancelTwoFactorEnrollment`) and tells the other tabs to let go of it, so the next start
 * asks the server for a new secret instead of being handed back the dead one.
 *
 * If the state cannot be read the page offers **Set up** as it did before there was a read: the read
 * only spares a pending setup, and a page with no way forward would spare nothing.
 */
function Add({ onAdded }: { onAdded(): void }) {
  const t = useT();
  const client = useApi();
  const session = useSessionHolder();
  const me = useMe();
  const queryClient = useQueryClient();
  const [starting, setStarting] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Which action `busy` belongs to, so its own button says so and the others wait. */
  const [acting, setActing] = useState<"start_over" | "finish" | "set_up" | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const status = useQuery({
    queryKey: STATUS_KEY,
    refetchOnMount: "always",
    // Forgotten when the page is left: drawn from the cache on the way back, an answer from before a
    // start would offer Set up for a setup now in progress until the new read lands.
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error: refused } = await client.GET("/v1/me/two-factor", { signal });
      if (!data) throw refused;
      return data;
    },
  });
  const enrolled = () => {
    // The profile is what every other screen reads `two_factor_enrolled` from, so it says so in the
    // same step as this screen does rather than one read later.
    queryClient.setQueryData<Me>(ME_KEY, (me) => (me ? { ...me, two_factor_enrolled: true } : me));
    onAdded();
    void queryClient.invalidateQueries({ queryKey: ME_KEY });
    void queryClient.invalidateQueries({ queryKey: STATUS_KEY });
  };
  const startOver = async () => {
    setBusy(true);
    setActing("start_over");
    setError(null);
    try {
      const { response, error: refused } = await client.DELETE("/v1/me/two-factor/enrollment");
      if (!response.ok) throw refused;
      session.enrolmentDropped(me.user_id);
      queryClient.setQueryData(STATUS_KEY, { enrolled: false, pending: false });
      setStarting(true);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };
  const pending = status.data?.pending === true;
  const held = pending && session.pendingEnrolment(me.user_id) !== null;
  // After a reload the secret is gone from memory but this tab still knows which setup it started
  // (oaf-ui#223): the entry the person already added to their app finishes it, with no new QR code.
  const keptId = pending && !held ? session.pendingEnrolmentId(me.user_id) : null;
  const [code, setCode] = useState("");
  const finish = async () => {
    if (keptId === null) return;
    setBusy(true);
    setActing("finish");
    setError(null);
    try {
      const { response, error: refused } = await client.POST("/v1/me/two-factor/confirmation", {
        body: { enrollment_id: keptId, code: code.replace(/\s/g, "") }, // apps show it as "123 456"
      });
      if (!response.ok) throw refused;
      session.enrolmentConfirmed();
      enrolled();
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setCode("");
    } finally {
      setBusy(false);
    }
  };
  // Drawn again when Continue finds the secret gone (it is let go ten minutes after its start, and
  // nothing redraws this page then): starting without it would replace the pending setup silently.
  const [, recheck] = useState(0);
  const continueSetup = () => {
    if (session.pendingEnrolment(me.user_id) === null) recheck((n) => n + 1);
    else setStarting(true);
  };
  const setUp = async () => {
    if (session.pendingEnrolment(me.user_id) !== null) {
      // Asked again rather than trusted from the page's first read: another tab may have started a
      // setup since, and that secret is live. Only when the server says nothing is pending now
      // (cancelled or spent elsewhere) is the secret this browser holds dead, so let go of it and
      // the start is new instead of handing back one that would be refused.
      setBusy(true);
      setActing("set_up");
      const fresh = await status.refetch();
      setBusy(false);
      if (fresh.isSuccess && !fresh.data.pending) session.enrolmentDropped(me.user_id);
    }
    setStarting(true);
  };
  return (
    <section className="grid gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="two-factor-add">
      <h2 id="two-factor-add" className="sr-only">
        {t("two_factor.add")}
      </h2>
      <p className="text-sm text-fg-muted">{t("two_factor.add_body")}</p>
      {starting ? (
        <TwoFactorStep onEnrolled={enrolled} focusOnStart note={<p className="text-sm text-fg-muted">{t("two_factor.required.other_sessions")}</p>} />
      ) : status.isPending ? (
        <Loading />
      ) : pending ? (
        <>
          <p className="text-sm text-fg">{t("two_factor.pending")}</p>
          <p className="text-sm text-fg-muted">{t("two_factor.pending_hint")}</p>
          {error && <ApiErrorMessage error={error} />}
          {keptId !== null && (
            <Form
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy && code.trim()) void finish();
              }}
            >
              <p className="text-sm text-fg">{t("two_factor.pending_finish")}</p>
              <Field label={t("two_factor.remove_code")}>
                {(p) => <Input {...p} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" />}
              </Field>
              <Button
                type="submit"
                className="w-fit"
                busy={busy && acting === "finish"}
                busyLabel={t("ds.busy.checking")}
                disabled={(busy && acting !== "finish") || !code.trim()}
              >
                {t("two_factor.finish")}
              </Button>
            </Form>
          )}
          <div className="flex flex-wrap gap-2">
            {held && (
              <Button type="button" className="w-fit" onClick={continueSetup}>
                {t("two_factor.continue")}
              </Button>
            )}
            <Button type="button" variant={held || keptId !== null ? "secondary" : undefined} className="w-fit"
              busy={busy && acting === "start_over"}
              busyLabel={t("ds.busy.starting")}
              disabled={busy && acting !== "start_over"}
              onClick={() => void startOver()}
            >
              {t("two_factor.start_over")}
            </Button>
          </div>
        </>
      ) : (
        <Button type="button" className="w-fit" busy={busy && acting === "set_up"} busyLabel={t("ds.busy.starting")} onClick={() => void setUp()}>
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
        // Removal is not allowed here: the lock in the blocked tone beside the reason (F-089).
        <p role={error ? "alert" : undefined} data-testid="two-factor-kept" className="inline-flex items-start gap-inline-xs text-sm text-fg">
          <Lock aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-blocked" />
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
            <Button type="submit" variant="danger" className="w-fit" busy={busy} busyLabel={t("ds.busy.deleting")} disabled={!busy && code.trim() === ""}>
              {t("two_factor.remove_submit")}
            </Button>
          </Form>
        </>
      )}
    </section>
  );
}
