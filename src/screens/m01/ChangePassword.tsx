// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Account → Change password** (`changePassword`, M01 section 3): the current password, the new one
 * twice, and a current code when the person has two-factor. The service signs out every other
 * sign-in of the person and keeps this one, so the screen says so and stays signed in.
 *
 * Loaded with its route, and its words with it (`lazy/password.json`), so the first load does not
 * grow.
 */
import { useState } from "react";
import { useApi, useMe } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { CircleCheck } from "lucide-react";
import { Field, Form, useFormErrors } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { ErrorSummary } from "../../ds/patterns/ErrorSummary";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/password.json";
import { Link } from "../../shell/router";

addCatalogue(words);

export default function ChangePassword() {
  const t = useT();
  const client = useApi();
  const me = useMe();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [done, setDone] = useState(false);
  const needsCode = me.two_factor_enrolled;
  /** Every field has something in it; whether the two new ones match is said on submit (validation B). */
  const complete = current !== "" && next !== "" && again !== "" && (!needsCode || code.trim() !== "");
  const form = useFormErrors<"again">(() => ({ again: again !== next ? t("auth.sign_up.password_mismatch") : undefined }));

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { response, error: refused } = await client.POST("/v1/me/password", {
        body: { current_password: current, new_password: next, ...(needsCode ? { code: code.trim() } : {}) },
      });
      if (!response.ok) throw refused;
      setDone(true);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      // Passwords never stay on screen after a try; a refused one is typed again.
      setCurrent("");
      setNext("");
      setAgain("");
      setCode("");
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Page width="form">
        <PageHeader title={t("password.change.title")} />
        {/* Done in the success look: the check draws once. */}
        <p role="status" data-testid="password-changed" className="inline-flex items-start gap-inline-xs text-sm text-fg">
          <DrawIcon icon={CircleCheck} className="mt-0.5 size-icon-sm shrink-0 text-success" />
          {t("password.change.done")}
        </p>
        <Link href="/account" className="w-fit text-sm text-accent underline underline-offset-4">
          {t("password.change.back")}
        </Link>
      </Page>
    );
  }

  return (
    <Page width="form">
      <PageHeader title={t("password.change.title")} />
      {error && <ApiErrorMessage error={error} />}
      <ErrorSummary {...form.summary} />
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !complete || !form.submit()) return;
          void submit();
        }}
      >
        <Field label={t("password.change.current")}>
          {(p) => <Input {...p} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}
        </Field>
        <Field label={t("password.change.new")} description={t("auth.sign_up.password_hint")}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}
        </Field>
        <Field label={t("auth.sign_up.password_confirm")} id={form.fieldId("again")} error={form.errors.again} announceError={form.announceFields}>
          {(p) => (
            <Input {...p} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} onBlur={() => form.blur("again")} />
          )}
        </Field>
        {needsCode && (
          <Field label={t("password.change.code")} description={t("password.change.code_hint")}>
            {(p) => (
              <Input
                {...p}
                inputMode="numeric"
                autoComplete="one-time-code"
                className="sm:w-40"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            )}
          </Field>
        )}
        <Button type="submit" className="w-fit" busy={busy} busyLabel={t("ds.busy.saving")} disabled={!busy && !complete}>
          {t("password.change.submit")}
        </Button>
      </Form>
    </Page>
  );
}
