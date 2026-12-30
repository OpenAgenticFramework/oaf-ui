// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Sign in: a password (`loginWithPassword`), or a provider the operator has configured
 * (`startRedirectLogin`, M01 section 3).
 *
 * `getSignInOptions` is what decides which provider buttons are drawn — the only answer a signed-out
 * visitor can read, and the server's to give. **The password form is drawn whatever it says**,
 * including when the read fails: that read is advisory, and a moment's trouble must not take away
 * the one door that works on every installation.
 *
 * **An unconfirmed address can be confirmed here with an invite code** (`confirmInvitationCode`). On
 * a server that cannot send email, the admin who invited the person passes on a one-time code; the
 * first sign-in answers `auth.email_not_verified`, and the code field appears beside it. The
 * password is kept for that one step, because the code is checked together with it.
 */
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApi, useSessionHolder } from "../../api/react";
import type { ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ActionLink } from "../../ds/patterns/ActionLink";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { useT } from "../../i18n";
import { leaveOrigin, Link } from "../../shell/router";
import { leaveSignIn, rememberReturnPath } from "./returnTo";
import { lastSignUp } from "./signUpOutcome";
import SecondFactor from "./SecondFactor";
import { asErrorBody, SignedOutFrame } from "./signed-out";

/**
 * The methods `getSignInOptions` can name that are a redirect login, in the order they are offered.
 *
 * Filtered from this list rather than mapped from the answer, so a method name this screen has no
 * button for is left alone instead of becoming a button labelled with a key that does not exist,
 * and the order is the same on every installation.
 */
const REDIRECT_PROVIDERS = ["google", "microsoft", "oidc"] as const;

/**
 * What this server offers. The read is **advisory**: it decides whether an optional link is shown,
 * and sign-in works without it.
 *
 * A refusal is thrown rather than turned into `null` data. Returning `null` would store a failure
 * as an answer, and with `staleTime: Infinity` beside it a moment's trouble would hide the sign-up
 * link for the rest of the page's life, looking exactly like an invitation-only install. A thrown
 * one is a failed query instead, which is asked again on the next mount.
 *
 * Its failure is deliberately not shown: it blocks nothing, and an alert over a sign-in form about
 * a read the person did not ask for is noise. What it costs is that the link stays hidden, which is
 * the same thing as not knowing.
 */
export function useSignInOptions() {
  const client = useApi();
  return useQuery({
    queryKey: ["sign-in-options"],
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/auth/sign-in-options");
      if (!data) throw error;
      return data;
    },
    staleTime: Infinity,
  });
}

/**
 * `auth.email_not_verified` in this screen's own words (oaf-ui#143, A5). The service's sentence says
 * a link was sent, which is false on a server that sends no email, and nothing a signed-out page may
 * read says which kind of server this is. So: what the sign-up on this page was told, when there was
 * one (`signUpOutcome`), and otherwise a sentence that is true on both kinds. The code and the
 * request id stay the service's.
 */
function inOwnWords(body: ApiErrorBody): ApiErrorBody {
  const told = lastSignUp()?.verification;
  if (told === "sent") return body;
  const key = told === "not_configured" ? "auth.sign_in.not_confirmed_no_email" : "auth.sign_in.not_confirmed";
  return { ...body, error: { ...body.error, message_key: key } };
}

/**
 * What the screen has to say that is not a failure (feedback states, F-066 and F-077): a session that
 * ended, an address not confirmed yet. Those are situations to act on, said in the info tone; a refusal
 * (a wrong password, the service down) stays the red alert. The session that ended is a polite status
 * (nobody pressed anything); "not confirmed" answers the person's own Sign in, so it is said at once
 * (`role="alert"`), still in the info tone.
 */
const SITUATIONS = new Set(["ui.session_expired", "auth.email_not_verified"]);

function isSituation(body: ApiErrorBody): boolean {
  return SITUATIONS.has(body.error.code);
}

/** A situation in the info tone; its reference (when the service gave one) under the technical details. */
function SituationNotice({ body }: { body: ApiErrorBody }) {
  const t = useT();
  const { message_key: key, request_id: requestId } = body.error;
  return (
    <Banner
      tone="info"
      urgent={body.error.code === "auth.email_not_verified"}
      title={t(key)}
      data-testid="sign-in-notice"
      technical={requestId ? <p className="m-0 font-mono text-caption text-fg-muted">{t("ds.error.reference", { request_id: requestId })}</p> : undefined}
    />
  );
}

export default function SignIn({ notice }: { notice?: ApiErrorBody }) {
  const t = useT();
  const client = useApi();
  const session = useSessionHolder();
  const options = useSignInOptions();
  // Just signed up on this page: the address is the one the account was made with.
  const [email, setEmail] = useState(() => lastSignUp()?.email ?? "");
  /** Read once: the focus starts on the first field left to fill. */
  const [prefilled] = useState(() => email !== "");
  const [password, setPassword] = useState("");
  const passwordField = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  /** Which button the work in flight came from, so that one shows it (busy) and the rest wait. */
  const [acting, setActing] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  /** The attempt stopped for a second factor: the challenge screen answers it, in place of this one. */
  const [secondFactor, setSecondFactor] = useState(false);
  const [tried, setTried] = useState(false);
  const [code, setCode] = useState("");
  /** The address is not confirmed yet: the invite code field is offered. */
  const [unconfirmed, setUnconfirmed] = useState(false);
  /** The code confirmed the address but the invite itself could no longer be used. */
  const [inviteRefused, setInviteRefused] = useState(false);
  const providers = REDIRECT_PROVIDERS.filter((provider) => options.data?.methods.includes(provider));

  // A notice from the root (a session that ended) stands until the person tries again, and is
  // derived rather than copied into state: an effect that copies a prop is a render out of date.
  const shown = error ?? (tried ? null : (notice ?? null));

  /**
   * Back to the password after an attempt that cleared it (oaf-ui#166): the person retypes it there, and
   * the keyboard is not left on the page. Only when the focus is where the attempt left it (on Sign in or
   * nowhere): a person who went to another field while it was checked is not taken from it. There is
   * nothing to select, the password having been cleared.
   */
  const refocusPassword = () => {
    const at = document.activeElement;
    if (!at || at === document.body || (at instanceof HTMLButtonElement && at.type === "submit")) passwordField.current?.focus();
  };

  const submit = async () => {
    setBusy(true);
    setActing("password");
    setTried(true);
    setError(null);
    setSecondFactor(false);
    try {
      const result = await session.signInWithPassword(email, password);
      // The password is not kept for a retry: the one in hand succeeded or is wrong.
      setPassword("");
      if (result === "second_factor") setSecondFactor(true);
      // Only an attempt that actually holds the session moves on. A superseded one belongs to a
      // form that has been left behind, and moving it would pull the person off whatever they went
      // to instead. A sign-in on a deep link stays on it (`leaveSignIn`, oaf-ui#143).
      else if (result === "signed_in") leaveSignIn();
    } catch (thrown) {
      const body = asErrorBody(thrown);
      const notConfirmed = body.error.code === "auth.email_not_verified";
      // Kept only for the code step, which checks it again with the code.
      if (!notConfirmed) {
        setPassword("");
        refocusPassword();
      }
      setUnconfirmed(notConfirmed);
      setError(notConfirmed ? inOwnWords(body) : body);
    } finally {
      setBusy(false);
    }
  };

  const confirmWithCode = async () => {
    setBusy(true);
    setActing("code");
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/auth/invitation-code", { body: { email, password, code } });
      if (!data) throw refused;
      setUnconfirmed(false);
      setCode("");
      if (data.invitation_error) {
        // The address is confirmed, but the invite could no longer be used: say so, and sign-in is
        // left to the person rather than landing them in no workspace.
        setPassword("");
        setInviteRefused(true);
        return;
      }
      // The code is spent and its field gone: from here the password is not kept, whatever happens.
      const signingIn = session.signInWithPassword(email, password);
      setPassword("");
      const result = await signingIn;
      if (result === "second_factor") setSecondFactor(true);
      else if (result === "signed_in") leaveSignIn();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const startRedirect = async (provider: (typeof REDIRECT_PROVIDERS)[number]) => {
    setBusy(true);
    setActing(provider);
    setTried(true);
    setError(null);
    try {
      // `busy` is deliberately left set on the way out: this document is about to be replaced by
      // the provider's, and there is nothing here to put back into a usable state. The page asked
      // for is kept for the way back through the callback.
      rememberReturnPath();
      leaveOrigin(await session.beginRedirectLogin(provider));
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };

  // The challenge replaces this screen rather than appearing beside it: the credentials are
  // accepted, and the only thing left to do is the code.
  if (secondFactor)
    return <SecondFactor onSignedIn={leaveSignIn} onStartAgain={() => setSecondFactor(false)} />;

  return (
    <SignedOutFrame title={t("auth.sign_in.title")}>
      {shown && (isSituation(shown) ? <SituationNotice body={shown} /> : <ApiErrorMessage error={shown} />)}
      {/* The address is confirmed and only the invite failed: something to know, in the warning tone. */}
      {inviteRefused && <Banner tone="warning" title={t("auth.verify.invite_refused_body")} data-testid="invite-refused" />}
      {providers.length > 0 && (
        <div className="grid gap-2">
          {providers.map((provider) => (
            <Button
              key={provider}
              variant="secondary"
              busy={busy && acting === provider}
              busyLabel={t("ds.busy.connecting")}
              disabled={busy && acting !== provider}
              onClick={() => void startRedirect(provider)}
            >
              {t(`auth.sign_in.with_${provider}`)}
            </Button>
          ))}
          <p className="text-sm text-fg-muted">{t("auth.sign_in.or")}</p>
        </div>
      )}
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && email && password) void submit();
        }}
      >
        <Field label={t("auth.sign_in.email")}>
          {(p) => (
            <Input
              {...p}
              type="email"
              autoComplete="username"
              autoFocus={!prefilled}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Field label={t("auth.sign_in.password")}>
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="current-password"
              autoFocus={prefilled}
              ref={passwordField}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" busy={busy && acting === "password"} busyLabel={t("ds.busy.checking")} disabled={busy && acting !== "password"}>
          {t("auth.sign_in.submit")}
        </Button>
      </Form>
      {unconfirmed && (
        <Form
          aria-labelledby="sign-in-code"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && code.trim() && password) void confirmWithCode();
          }}
        >
          <h2 id="sign-in-code" className="text-base font-semibold">
            {t("auth.sign_in.code_title")}
          </h2>
          <p className="text-sm text-fg-muted">{t("auth.sign_in.code_body")}</p>
          <Field label={t("auth.sign_in.code_label")}>
            {(p) => <Input {...p} autoComplete="one-time-code" spellCheck={false} className="font-mono" value={code} onChange={(e) => setCode(e.target.value)} />}
          </Field>
          <Button type="submit" busy={busy && acting === "code"} busyLabel={t("ds.busy.checking")} disabled={(busy && acting !== "code") || !code.trim() || !password}>
            {t("auth.sign_in.code_submit")}
          </Button>
        </Form>
      )}
      <ActionLink href="/reset-password" className="w-fit text-sm underline">
        {t("auth.sign_in.forgot")}
      </ActionLink>
      {/* Said only when the server says so: a failed read is not knowing, and stays quiet. */}
      {options.data?.sign_up === "invite_only" && <p className="text-sm text-fg-muted">{t("auth.sign_in.invite_only")}</p>}
      {options.data?.sign_up === "open" && (
        <p className="text-sm text-fg-muted">
          {t("auth.sign_in.no_account")}{" "}
          {/* eslint-disable-next-line oaf/control-target -- a link inside a sentence: inline text, the size of its words */}
          <Link href="/sign-up" className="text-accent underline underline-offset-4">
            {t("auth.sign_in.create_account")}
          </Link>
        </p>
      )}
    </SignedOutFrame>
  );
}
