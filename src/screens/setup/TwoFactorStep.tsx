// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Step 2, second half: enrol the installation operator in two-factor verification.
 *
 * **It is not optional here.** Two-factor is required for the installation operator (design 6.1),
 * and the step is complete only when `require_operator(recent_second_factor=True)` passes — so
 * until the code is confirmed this session can reach `getCurrentUser`, this pair, `logout` and
 * `getSetupStatus`, and nothing else. There is therefore nowhere else to go from this screen, and
 * no "later" to offer.
 *
 * `confirmTwoFactorEnrollment` records the factor's time on the session's family exactly as a
 * successful step-up does, so the operator operations of step 3 pass straight afterwards without a
 * second prompt (M01 section 2 *Operator two-factor*).
 *
 * **The secret is shown as a QR code and as text.** The QR code is the quick path for a phone. The
 * text stays, because a key that can be read, selected and typed works for somebody on a screen
 * reader or a keyboard, and a picture of squares does not. The `otpauth://` link is offered too, for
 * an authenticator that registers the scheme.
 */
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { ME_KEY, useApi, useMe, useSessionHolder } from "../../api/react";
import type { PendingEnrolment } from "../../api/session";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form, Label } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import setupScreenWords from "../../i18n/lazy/setupScreen.json";
import { lazyRoute } from "../../lazyRoute";
import { useCompleteStep } from "./setup";

addCatalogue(setupScreenWords);

// Loaded with this step only, so the QR encoder is not part of every page's first download. If the
// file cannot be loaded the QR is left out: the key and the link below still enrol, and a reload or
// an error page here would cost the person the secret they may already have half typed.
const QrCode = lazyRoute(() => import("./QrCode").catch(() => ({ default: () => null })));

/**
 * `onEnrolled` replaces recording step 2, for the callers that enrol after setup is finished:
 * operator recovery, where the step is long done and there is nothing to record, and the account
 * and workspace screens of oaf-ui#56.
 *
 * `note` replaces the line under the heading that says the step cannot be skipped. That sentence is
 * about the **installation operator** (design 6.1), so a caller enrolling somebody else has to be
 * able to say something true instead — `null` for an account screen where enrolment is a choice, or
 * the workspace's own reason where it is not. Left out, the operator's sentence stands, which is
 * what the wizard wants.
 */
export default function TwoFactorStep({ onEnrolled, note, focusOnStart }: { onEnrolled?: () => void; note?: ReactNode; focusOnStart?: boolean } = {}) {
  const me = useMe();
  if (onEnrolled) return <Enrol onEnrolled={onEnrolled} note={note} focusOnStart={focusOnStart} />;
  // Already enrolled while step 2 is still pending — a reload between confirming the code and the
  // step being recorded. There is nothing to enrol: `startTwoFactorEnrollment` would be refused
  // `auth.two_factor_already_enrolled`, and asking for another code would be asking twice for work
  // that is done. So the step is recorded instead, and nothing is created a second time.
  if (me.two_factor_enrolled) return <AlreadyEnrolled />;
  return <Enrol note={note} />;
}

function AlreadyEnrolled() {
  const t = useT();
  const completeStep = useCompleteStep();
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const recorded = useRef(false);
  useEffect(() => {
    if (recorded.current) return;
    recorded.current = true;
    void completeStep(2, "done").catch((thrown: unknown) => setError(asErrorBody(thrown)));
  }, [completeStep]);
  return (
    <>
      <h2 className="text-lg font-semibold">{t("setup.two_factor.title")}</h2>
      <p className="text-sm text-fg-muted">{t("setup.two_factor.already")}</p>
      {error && <ApiErrorMessage error={error} />}
    </>
  );
}

/**
 * `focusOnStart` is for a step drawn by a button press (the account screen's **Set up**): the button
 * is gone, so focus goes to this step's heading, and the code field does not take it when the secret
 * arrives. Reading on from the heading then passes the QR code and the typed key before the field,
 * which is the order somebody needs them in. Without it the field takes focus, as the wizard's
 * screens have it, where the step is the whole page.
 */
function Enrol({ onEnrolled, note, focusOnStart = false }: { onEnrolled?: () => void; note?: ReactNode; focusOnStart?: boolean }) {
  const t = useT();
  const client = useApi();
  const session = useSessionHolder();
  const me = useMe();
  const queryClient = useQueryClient();
  const completeStep = useCompleteStep();
  const [enrolment, setEnrolment] = useState<PendingEnrolment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const started = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (focusOnStart) heading.current?.focus();
  }, [focusOnStart]);

  // Started once, on arrival: a second call would hand out a second secret and leave the person
  // holding the one their authenticator no longer matches. The ref is what makes a second pass in
  // StrictMode harmless, and the session holder is what keeps the browser's other tabs, and this
  // screen drawn again, on the same one.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        const started = await session.startEnrolment(me.user_id, async () => {
          const { data, error: refused } = await client.POST("/v1/me/two-factor");
          if (!data) throw refused;
          return data;
        });
        setEnrolment(started);
      } catch (thrown) {
        setError(asErrorBody(thrown));
      }
    })();
  }, [client, session, me.user_id]);

  // Another tab started a new one, which cancels the secret on screen here: show the live one.
  useEffect(
    () =>
      session.subscribe((e) => {
        if (e.type !== "enrolment_replaced") return;
        const live = session.pendingEnrolment(me.user_id);
        if (live) setEnrolment((shown) => (shown === null ? shown : live));
      }),
    [session, me.user_id],
  );

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const { response, error: refused } = await client.POST("/v1/me/two-factor/confirmation", {
        body: { enrollment_id: enrolment!.enrollment_id, code: code.replace(/\s/g, "") }, // apps show it as "123 456"
      });
      if (!response.ok) throw refused;
      session.enrolmentConfirmed();
      if (onEnrolled) {
        onEnrolled();
        return;
      }
      // Enrolled: `two_factor_enrolled` has changed, and so has what this session may call.
      await queryClient.invalidateQueries({ queryKey: ME_KEY });
      await completeStep(2, "done");
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const secret = secretOf(enrolment?.otpauth_uri);

  return (
    <>
      <h2 ref={heading} tabIndex={focusOnStart ? -1 : undefined} className="text-lg font-semibold">
        {t("setup.two_factor.title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("setup.two_factor.body")}</p>
      {note === undefined ? <p className="text-sm text-fg-muted">{t("setup.two_factor.required")}</p> : note}
      {error && <ApiErrorMessage error={error} />}
      {/* Present from the first render, so the word is announced when it appears and not missed. */}
      <p role="status" aria-busy={enrolment === null && !error ? true : undefined} className={enrolment === null && !error ? "m-0 inline-flex items-center gap-inline-xs text-sm font-medium text-activity" : "sr-only"}>
        {enrolment === null && !error && (
          <>
            <LoaderCircle aria-hidden className="size-icon-sm shrink-0 fb-spin" />
            {t("ds.loading.generic")}
          </>
        )}
      </p>
      {enrolment !== null && (
        <>
          <div className="grid gap-stack-sm">
            <Suspense fallback={<div className="h-48 w-48" />}>
              <QrCode value={enrolment.otpauth_uri} label={t("setup.two_factor.qr")} />
            </Suspense>
            <Label>{t("setup.two_factor.secret")}</Label>
            <p className="break-all rounded-md border border-border bg-surface-muted px-3 py-2 font-mono text-sm text-fg select-all">{secret}</p>
            <p className="text-xs text-fg-muted">{t("setup.two_factor.secret_hint", { account: me.email })}</p>
            <a href={enrolment.otpauth_uri} className="w-fit text-sm text-accent underline underline-offset-4">
              {t("setup.two_factor.open_app")}
            </a>
          </div>
          <Form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && code.trim()) void confirm();
            }}
          >
            <Field label={t("setup.two_factor.code")}>
              {(p) => (
                <Input
                  {...p}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus={!focusOnStart}
                />
              )}
            </Field>
            <Button type="submit" busy={busy} busyLabel={t("ds.busy.checking")} disabled={!busy && !code.trim()}>
              {t("setup.two_factor.submit")}
            </Button>
          </Form>
        </>
      )}
    </>
  );
}

/**
 * The shared secret out of the `otpauth://` URI, for somebody typing it in by hand.
 *
 * Parsed rather than assumed: the URI is the authenticator's own format and the secret is one
 * parameter of it. A URI this cannot parse yields nothing rather than a plausible-looking string —
 * the link beside it still works, and a wrong secret typed into an authenticator is a locked
 * account to recover from.
 */
function secretOf(uri: string | undefined): string {
  if (!uri) return "";
  try {
    return new URL(uri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

