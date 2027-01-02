// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Step 2, first half: create the installation's first admin from the setup link (`createFirstAdmin`).
 *
 * **The link is the credential**, presented as `Authorization: Setup <token>` and accepted nowhere
 * else. It is read out of the URL **fragment** and taken out of the address bar at once — by the
 * wizard, before it draws any step (`takeSetupToken`), so it arrives here as a prop (rule 2);
 * holding it is proof of control of the server, which is why this account needs no email
 * verification (design 6.1).
 *
 * **Setup sets no cookie.** The call answers a one-time handoff code, and the browser's session is
 * minted by `completeLogin` with the verifier whose hash went out with the form — ADR 0009 point 4.
 * The verifier never leaves the session holder (`signInWithHandoff`), and is never stored.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useApi, useSessionHolder } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form, useFormErrors } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { ErrorSummary } from "../../ds/patterns/ErrorSummary";
import { LANGUAGES, useT, type Language } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import setupScreenWords from "../../i18n/lazy/setupScreen.json";
import { Link } from "../../shell/router";
import { forgetSetupToken } from "./setup";

addCatalogue(setupScreenWords);

export default function FirstAdmin({ token }: { token: string | null }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const session = useSessionHolder();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [workspace, setWorkspace] = useState("");
  const [language, setLanguage] = useState<Language>(i18n.language === "es" ? "es" : "en");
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
        const { data, error: refused } = await client.POST("/v1/setup/admin", {
          params: { header: { authorization: `Setup ${token ?? ""}` } },
          body: {
            name,
            email,
            password,
            language,
            verifier_hash: verifierHash,
            // The UI's own address, recorded by M17 and then used for CORS, the refresh cookie's
            // SameSite and the provider callback (ADR 0009 points 3, 5, 11). The browser knows it;
            // nobody should have to type it.
            ui_origin: window.location.origin,
            workspace_name: workspace.trim() || null,
          },
        });
        if (!data) throw refused;
        // The account exists from here on, so the link can open nothing more. It is dropped from
        // memory even if the sign-in that follows fails: that path goes through `/sign-in`.
        forgetSetupToken();
        return data.handoff_code;
      });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      // Whatever happened, the password does not stay in a field on a screen somebody walks away
      // from — including the path that threw before any answer came back.
      setPassword("");
      setConfirmPassword("");
      setBusy(false);
    }
  };

  if (token === null) return <NeedsLink />;

  return (
    <>
      <h2 className="text-lg font-semibold">{t("setup.admin.title")}</h2>
      <p className="text-sm text-fg-muted">{t("setup.admin.body")}</p>
      {error && <ApiErrorMessage error={error} nextStep="setup" />}
      {/* The account already exists — a double submit, or the sign-in after it failed. The link
          cannot help any more; signing in with that account's password can, and the app sends
          an un-enrolled first admin straight back here to finish two-factor. */}
      {error?.error.code === "auth.setup_already_done" && <SignInInstead />}
      <ErrorSummary {...form.summary} />
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !form.submit()) return;
          if (name && email && password) void submit();
        }}
      >
        <Field label={t("setup.admin.name")}>
          {(p) => <Input {...p} autoComplete="name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label={t("setup.admin.email")} description={t("setup.admin.email_hint")}>
          {(p) => <Input {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Field label={t("setup.admin.password")} description={t("setup.admin.password_hint")}>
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
        <Field label={t("setup.admin.workspace")} description={t("setup.admin.workspace_hint")}>
          {(p) => <Input {...p} autoComplete="off" value={workspace} onChange={(e) => setWorkspace(e.target.value)} />}
        </Field>
        <Field label={t("setup.admin.language")}>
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
          {t("setup.admin.submit")}
        </Button>
      </Form>
    </>
  );
}

/**
 * The page was opened without the link. There is no form to offer: the only way in is the token
 * `first-boot` printed, or a fresh one from the setup-link command, so say exactly that.
 */
function NeedsLink() {
  const t = useT();
  return (
    <>
      <h2 className="text-lg font-semibold">{t("setup.link_missing.title")}</h2>
      <p className="text-sm text-fg-muted">{t("setup.link_missing.body")}</p>
      <pre tabIndex={0} role="group" aria-label={t("setup.link_missing.command_label")} className="overflow-x-auto rounded-md border border-border bg-surface-muted px-3 py-2 font-mono text-xs text-fg">
        {t("setup.link_missing.command")}
      </pre>
      <SignInInstead />
    </>
  );
}

/**
 * The way back for somebody whose first account was created but who holds no session: the
 * handoff after `createFirstAdmin` failed, or the browser was closed before two-factor. Signing in
 * lands them on this wizard again (`App`'s enrolment gate), at the step the server says is next.
 */
function SignInInstead() {
  const t = useT();
  return (
    <p className="text-sm text-fg-muted">
      {t("setup.admin.already_created")}{" "}
      <Link href="/sign-in" className="text-accent underline underline-offset-4">
        {t("auth.sign_in.submit")}
      </Link>
    </p>
  );
}
