// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Operator recovery: what a setup link opens once setup is finished (`recoverOperatorAccess`).
 *
 * `oaf-admin setup-link` prints a **recovery** link after setup. Whoever holds it sets a new password
 * for the installation operator; the service revokes every session they had and removes their
 * two-factor enrolment. Like `createFirstAdmin` it answers a one-time handoff code, spent with the
 * verifier by `signInWithHandoff`, so the browser ends up signed in as the operator.
 *
 * That session is held to the first-admin exception until two-factor is enrolled again, so the
 * enrolment is the next screen and there is no way past it (`RecoveryTwoFactor`).
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ME_KEY, useApi, useSessionHolder, type Me } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form, useFormErrors } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { ErrorSummary } from "../../ds/patterns/ErrorSummary";
import { usePageTitle } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import setupScreenWords from "../../i18n/lazy/setupScreen.json";
import { Link, navigate } from "../../shell/router";
import TwoFactorStep from "./TwoFactorStep";
import { forgetSetupToken } from "./setup";

addCatalogue(setupScreenWords);

/** Refusals after which this link can do nothing more: refused outright, or spent on a wrong address. */
const LINK_SPENT = new Set(["setup.token_invalid", "auth.user_not_found"]);

export default function RecoverAccess({ token }: { token: string }) {
  const t = useT();
  const client = useApi();
  const session = useSessionHolder();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  // Validation B: the mismatch is said on submit, then again as the marked field loses focus.
  const form = useFormErrors<"confirm">(() => ({
    confirm: confirmPassword !== password ? t("auth.sign_up.password_mismatch") : undefined,
  }));
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await session.signInWithHandoff(async (verifierHash) => {
        const { data, error: refused } = await client.POST("/v1/setup/recovery", {
          params: { header: { authorization: `Setup ${token}` } },
          body: { email, password, verifier_hash: verifierHash },
        });
        if (!data) throw refused;
        // The password is reset and the link is spent, even if the sign-in that follows fails.
        forgetSetupToken();
        return data.handoff_code;
      });
    } catch (thrown) {
      const refusal = asErrorBody(thrown);
      if (LINK_SPENT.has(refusal.error.code)) forgetSetupToken();
      setError(refusal);
    } finally {
      setPassword("");
      setConfirmPassword("");
      setBusy(false);
    }
  };

  if (error && LINK_SPENT.has(error.error.code)) return <LinkRefused error={error} />;

  return (
    <RecoveryFrame>
      <p className="text-sm text-fg-muted">{t("setup.recovery.body")}</p>
      {error && <ApiErrorMessage error={error} />}
      <ErrorSummary {...form.summary} />
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !form.submit()) return;
          if (email && password) void submit();
        }}
      >
        <Field label={t("setup.recovery.email")} description={t("setup.recovery.email_hint")}>
          {(p) => <Input {...p} type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Field label={t("setup.recovery.password")} description={t("setup.admin.password_hint")}>
          {(p) => (
            <Input {...p} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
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
        <Button type="submit" busy={busy} busyLabel={t("ds.busy.saving")}>
          {t("setup.recovery.submit")}
        </Button>
      </Form>
      <SignInLink />
    </RecoveryFrame>
  );
}

/**
 * Signed in after a reset, with no second factor: enrol again before anything else. Once the code
 * is confirmed the cached user says so in the same step as the move to Home, so the enrolment gate
 * never sees the old answer and sends the person back here.
 */
export function RecoveryTwoFactor() {
  const queryClient = useQueryClient();
  const enrolled = () => {
    queryClient.setQueryData<Me>(ME_KEY, (me) => (me ? { ...me, two_factor_enrolled: true } : me));
    navigate("/");
    void queryClient.invalidateQueries({ queryKey: ME_KEY });
  };
  return (
    <RecoveryFrame>
      <TwoFactorStep onEnrolled={enrolled} />
    </RecoveryFrame>
  );
}

/** The link was refused or is spent. Only a new one can help, so say how to print it. */
function LinkRefused({ error }: { error: ApiErrorBody }) {
  const t = useT();
  return (
    <RecoveryFrame>
      {error.error.code === "auth.user_not_found" ? (
        <p role="alert" className="text-sm text-danger">
          {t("setup.recovery.wrong_email")}
        </p>
      ) : (
        <ApiErrorMessage error={error} />
      )}
      <p className="text-sm text-fg-muted">{t("setup.recovery.new_link")}</p>
      <pre tabIndex={0} role="group" aria-label={t("setup.link_missing.command_label")} className="overflow-x-auto rounded-md border border-border bg-surface-muted px-3 py-2 font-mono text-xs text-fg">
        {t("setup.link_missing.command")}
      </pre>
      <SignInLink />
    </RecoveryFrame>
  );
}

function SignInLink() {
  const t = useT();
  return (
    <Link href="/sign-in" className="w-fit text-sm text-accent underline underline-offset-4">
      {t("auth.sign_in.submit")}
    </Link>
  );
}

function RecoveryFrame({ children }: { children: React.ReactNode }) {
  const t = useT();
  usePageTitle(t("setup.recovery.title"));
  return (
    <main className="oaf-plate mx-auto grid w-full max-w-md gap-4 p-6 md:p-8">
      <p className="text-sm font-medium text-fg-muted">{t("app.title")}</p>
      <h1 className="text-2xl font-semibold text-fg">{t("setup.recovery.title")}</h1>
      <section className="grid gap-4 rounded-lg border border-border bg-surface p-4 md:p-6">{children}</section>
    </main>
  );
}
