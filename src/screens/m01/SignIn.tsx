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
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApi, useSessionHolder } from "../../api/react";
import type { ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { leaveOrigin, Link, navigate } from "../../shell/router";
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

export default function SignIn({ notice }: { notice?: ApiErrorBody }) {
  const t = useT();
  const session = useSessionHolder();
  const options = useSignInOptions();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  /** The attempt stopped for a second factor: the challenge screen answers it, in place of this one. */
  const [secondFactor, setSecondFactor] = useState(false);
  const [tried, setTried] = useState(false);
  const providers = REDIRECT_PROVIDERS.filter((provider) => options.data?.methods.includes(provider));

  // A notice from the root (a session that ended) stands until the person tries again, and is
  // derived rather than copied into state: an effect that copies a prop is a render out of date.
  const shown = error ?? (tried ? null : (notice ?? null));

  const submit = async () => {
    setBusy(true);
    setTried(true);
    setError(null);
    setSecondFactor(false);
    try {
      const result = await session.signInWithPassword(email, password);
      // The password is not kept for a retry: the one in hand succeeded or is wrong.
      setPassword("");
      if (result === "second_factor") setSecondFactor(true);
      // Only an attempt that actually holds the session navigates. A superseded one belongs to a
      // form that has been left behind, and sending it home would pull the person off whatever
      // they went to instead.
      else if (result === "signed_in") navigate("/");
    } catch (thrown) {
      setPassword("");
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const startRedirect = async (provider: (typeof REDIRECT_PROVIDERS)[number]) => {
    setBusy(true);
    setTried(true);
    setError(null);
    try {
      // `busy` is deliberately left set on the way out: this document is about to be replaced by
      // the provider's, and there is nothing here to put back into a usable state.
      leaveOrigin(await session.beginRedirectLogin(provider));
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };

  // The challenge replaces this screen rather than appearing beside it: the credentials are
  // accepted, and the only thing left to do is the code.
  if (secondFactor)
    return <SecondFactor onSignedIn={() => navigate("/")} onStartAgain={() => setSecondFactor(false)} />;

  return (
    <SignedOutFrame title={t("auth.sign_in.title")}>
      {shown && <ApiErrorMessage error={shown} />}
      {providers.length > 0 && (
        <div className="grid gap-2">
          {providers.map((provider) => (
            <Button key={provider} variant="secondary" disabled={busy} onClick={() => void startRedirect(provider)}>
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
              autoFocus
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
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" disabled={busy}>
          {t("auth.sign_in.submit")}
        </Button>
      </Form>
      <Link href="/reset-password" className="w-fit text-sm text-accent underline underline-offset-4">
        {t("auth.sign_in.forgot")}
      </Link>
      {options.data?.sign_up === "open" && (
        <p className="text-sm text-fg-muted">
          {t("auth.sign_in.no_account")}{" "}
          <Link href="/sign-up" className="text-accent underline underline-offset-4">
            {t("auth.sign_in.create_account")}
          </Link>
        </p>
      )}
    </SignedOutFrame>
  );
}
