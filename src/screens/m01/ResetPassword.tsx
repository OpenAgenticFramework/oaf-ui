// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Reset a forgotten password: ask for the link (`requestPasswordReset`), then set the new password
 * from the token the link carries (`confirmPasswordReset`).
 *
 * **The request answers 202 for every address**, known or not, and this screen says the same thing
 * back for every address for the same reason: a different message for an unknown one would hand
 * out the account list the API deliberately withholds. The sentence is conditional — *if that
 * address has an account* — so it is true either way rather than reassuring and wrong.
 */
import { useState } from "react";
import { useApi } from "../../api/react";
import type { ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { asErrorBody, SignedOutFrame, SignInLink, useLinkToken } from "./signed-out";

export default function ResetPassword() {
  const t = useT();
  const client = useApi();
  const token = useLinkToken("token");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [done, setDone] = useState<{ kind: "requested"; email: string } | { kind: "changed" } | null>(null);
  /** The link is spent (`auth.token_invalid`, `auth.token_expired`): a retry cannot help. */
  const [spent, setSpent] = useState(false);
  /** Asking for a fresh link, which is the same screen with its dead token put down. */
  const [restart, setRestart] = useState(false);

  const request = async () => {
    setBusy(true);
    setError(null);
    try {
      // Named for the message: this render's `email` is what the body carries, and the alias says
      // so where it is used. (The closure already holds this render's value, so editing the field
      // afterwards could not have changed the body — an earlier comment here claimed it could.)
      const sent = email;
      const { response, error: refused } = await client.POST("/v1/auth/password-reset", { body: { email: sent } });
      if (!response.ok) throw refused;
      setDone({ kind: "requested", email: sent });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const { response, error: refused } = await client.POST("/v1/auth/password-reset/confirm", {
        body: { token: token ?? "", password },
      });
      if (!response.ok) throw refused;
      setDone({ kind: "changed" });
    } catch (thrown) {
      const body = asErrorBody(thrown);
      setError(body);
      // A refused *link* is final, so the form goes away and the person is sent to ask for a new
      // one. A refused *request* — a password the server would not take, a connection that
      // dropped — leaves the form, because trying again with the same link is exactly the remedy.
      if (body.error.code === "auth.token_invalid" || body.error.code === "auth.token_expired") setSpent(true);
    } finally {
      setPassword("");
      setConfirmPassword("");
      setBusy(false);
    }
  };

  if (done?.kind === "changed") {
    return (
      <SignedOutFrame title={t("auth.reset.done_title")}>
        <p className="text-sm text-fg-muted">{t("auth.reset.done_body")}</p>
        <SignInLink labelKey="auth.reset.sign_in" />
      </SignedOutFrame>
    );
  }

  if (done?.kind === "requested") {
    return (
      <SignedOutFrame title={t("auth.reset.sent_title")}>
        <p className="text-sm text-fg-muted">{t("auth.reset.sent_body", { email: done.email })}</p>
        <SignInLink labelKey="auth.reset.sign_in" />
      </SignedOutFrame>
    );
  }

  if (token !== null && spent && !restart) {
    return (
      <SignedOutFrame title={t("auth.reset.new_title")}>
        {error && <ApiErrorMessage error={error} />}
        <p className="text-sm text-fg-muted">{t("auth.reset.spent_body")}</p>
        {/*
          A link to this same path would do nothing — the address is already `/reset-password`
          after the token was scrubbed out of it, so navigating there keeps this very component and
          its dead token. Putting the token down is a state change, so this is a button.
        */}
        <Button
          variant="secondary"
          className="w-fit"
          onClick={() => {
            setRestart(true);
            setError(null);
          }}
        >
          {t("auth.reset.request_submit")}
        </Button>
      </SignedOutFrame>
    );
  }

  if (token !== null && !restart) {
    return (
      <SignedOutFrame title={t("auth.reset.new_title")}>
        {error && <ApiErrorMessage error={error} />}
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && password && password === confirmPassword) void confirm();
          }}
        >
          <Field label={t("auth.reset.new_password")} description={t("auth.sign_up.password_hint")}>
            {(p) => (
              <Input
                {...p}
                type="password"
                autoComplete="new-password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
          </Field>
          <Field
            label={t("auth.sign_up.password_confirm")}
            error={confirmPassword && confirmPassword !== password ? t("auth.sign_up.password_mismatch") : undefined}
          >
            {(p) => (
              <Input
                {...p}
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" disabled={busy || password !== confirmPassword}>
            {t("auth.reset.new_submit")}
          </Button>
        </Form>
      </SignedOutFrame>
    );
  }

  return (
    <SignedOutFrame title={t("auth.reset.request_title")}>
      {error && <ApiErrorMessage error={error} />}
      <p className="text-sm text-fg-muted">{t("auth.reset.request_body")}</p>
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && email) void request();
        }}
      >
        <Field label={t("auth.reset.email")}>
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
        <Button type="submit" disabled={busy}>
          {t("auth.reset.request_submit")}
        </Button>
      </Form>
      <SignInLink labelKey="auth.reset.sign_in" />
    </SignedOutFrame>
  );
}
