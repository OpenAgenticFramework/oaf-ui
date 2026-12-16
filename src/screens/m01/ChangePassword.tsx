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
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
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
  const ready = current !== "" && next !== "" && next === again && (!needsCode || code.trim() !== "");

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
        <p role="status" className="text-sm text-fg">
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
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && ready) void submit();
        }}
      >
        <Field label={t("password.change.current")}>
          {(p) => <Input {...p} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}
        </Field>
        <Field label={t("password.change.new")} description={t("auth.sign_up.password_hint")}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}
        </Field>
        <Field label={t("auth.sign_up.password_confirm")} error={again && again !== next ? t("auth.sign_up.password_mismatch") : undefined}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />}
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
        <Button type="submit" className="w-fit" disabled={busy || !ready}>
          {t("password.change.submit")}
        </Button>
      </Form>
    </Page>
  );
}
