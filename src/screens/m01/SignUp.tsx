// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Create an account with a password (`signUp`), and accept an invitation — which is the same
 * operation with the token from the invitation link, so there is no second screen for it.
 *
 * `signUp` answers **202 and no credential**: the account exists and is unverified, and what
 * happens next depends on whether this install can send email. `verification: "not_configured"` is
 * shown as what it is rather than as "check your email", which on such an install would be a
 * sentence nobody could act on.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useApi } from "../../api/react";
import type { ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form, useFormErrors } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { MailCheck } from "lucide-react";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { ErrorSummary } from "../../ds/patterns/ErrorSummary";
import { LANGUAGES, useT, type Language } from "../../i18n";
import { asErrorBody, SignedOutFrame, SignInLink, useLinkToken } from "./signed-out";
import { rememberSignUp } from "./signUpOutcome";

type Sent = { verification: "sent" | "not_configured"; email: string; invited: boolean };

/**
 * `tokenName` is where the invitation sits in the link: `invitation_token` on `/sign-up`, and `token`
 * on `/auth/invitation`, the address `createInvitation` hands out.
 */
export default function SignUp({ tokenName = "invitation_token" }: { tokenName?: string } = {}) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const invitation = useLinkToken(tokenName);
  // The address the invitation was sent to, when the link names it beside the token
  // (`#token=…&email=…`, oaf-ui#143 A6). Only a starting value: the service checks the address
  // against the invitation, and refuses any other.
  const invitedEmail = useLinkToken("email");
  const [name, setName] = useState("");
  const [email, setEmail] = useState(() => (invitation ? (invitedEmail ?? "") : ""));
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [language, setLanguage] = useState<Language>(i18n.language === "es" ? "es" : "en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  // Validation B: said on submit, then again as a marked field loses focus; never on a keystroke.
  const form = useFormErrors<"confirm">(() => ({
    confirm: confirmPassword !== password ? t("auth.sign_up.password_mismatch") : undefined,
  }));

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/auth/sign-up", {
        body: { name, email, password, language, invitation_token: invitation },
      });
      if (!data) throw refused;
      const outcome = { verification: data.verification, email, invited: invitation !== null };
      // For the sign-in that follows: what to say when it is refused for an unconfirmed address.
      rememberSignUp(outcome);
      setSent(outcome);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      // Every path, including one that threw before any answer arrived: an attempt that is over
      // must not leave the password in a field on a screen somebody walks away from.
      setPassword("");
      setConfirmPassword("");
      setBusy(false);
    }
  };

  if (sent) {
    // With no email, an invited account confirms with the invite code its inviter was given (the
    // server makes one for every invitation it cannot email), so that is the way to say; an account
    // that came without one has only the administrator (oaf-ui#143, A5).
    const key = sent.verification === "sent" ? "sent" : sent.invited ? "invited_code" : "not_configured";
    return (
      <SignedOutFrame title={t(`auth.sign_up.${key}_title`)}>
        {/* What to do next, in the info tone with its mark (F-037), not a grey line. */}
        <Banner tone="info" icon={sent.verification === "sent" ? MailCheck : undefined} data-testid="sign-up-next">
          <p>{t(`auth.sign_up.${key}_body`, { email: sent.email })}</p>
        </Banner>
        <SignInLink />
      </SignedOutFrame>
    );
  }

  return (
    <SignedOutFrame title={t(invitation ? "auth.sign_up.invited_title" : "auth.sign_up.title")}>
      {invitation && <p className="text-sm text-fg-muted">{t("auth.sign_up.invited_note")}</p>}
      {error && <ApiErrorMessage error={error} />}
      <ErrorSummary {...form.summary} />
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !form.submit()) return;
          if (name && email && password) void submit();
        }}
      >
        <Field label={t("auth.sign_up.name")}>
          {(p) => <Input {...p} autoComplete="name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label={t("auth.sign_up.email")}>
          {(p) => (
            <Input {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
        </Field>
        <Field label={t("auth.sign_up.password")} description={t("auth.sign_up.password_hint")}>
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Field
          label={t("auth.sign_up.password_confirm")}
          id={form.fieldId("confirm")}
          error={form.errors.confirm}
          announceError={form.announceFields}
        >
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              onBlur={() => form.blur("confirm")}
            />
          )}
        </Field>
        <Field label={t("auth.sign_up.language")}>
          {(p) => (
            <Select value={language} onValueChange={(v) => setLanguage(v as Language)}>
              <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGUAGES.map((lang) => (
                  <SelectItem key={lang} value={lang} lang={lang}>
                    {t(`shell.language_${lang}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Button type="submit" busy={busy} busyLabel={t("ds.busy.creating")}>
          {t("auth.sign_up.submit")}
        </Button>
      </Form>
      <p className="text-sm text-fg-muted">
        {t(invitation ? "auth.sign_up.have_account_invited" : "auth.sign_up.have_account")} <SignInLink labelKey="auth.sign_up.sign_in" />
      </p>
    </SignedOutFrame>
  );
}
