// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The account screen: the person's own name and reading language (`PATCH /v1/me`).
 *
 * **Only what changed is sent.** `PATCH /v1/me` takes a partial, and the shell writes to the same
 * resource when somebody switches theme or language from the top bar — so sending the whole form
 * would let this screen put back a value the shell had just changed in another tab.
 *
 * The **email** is shown and not editable: the published document has no operation that changes it.
 *
 * **Two-factor verification has a card and not a control.** Setting it up and removing it are a
 * screen of their own (`/account/two-factor`, oaf-ui#56), loaded with its address: a QR code
 * encoder, an enrolment and a removal are not things every first page load should carry for a
 * screen most people open once.
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ME_KEY, useApi, useMe } from "../../api/react";
import type { ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form, Label } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { LANGUAGES, useT, type Language } from "../../i18n";
import { Link } from "../../shell/router";
import { asErrorBody } from "./signed-out";

export default function Profile() {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const me = useMe();
  /**
   * Only the fields the person has actually edited. Everything else is read from `me` on each
   * render, so a change the top bar makes to the same resource shows up here instead of being
   * compared against a value this form captured when it opened — which is what made "only what
   * changed is sent" untrue: saving a name would have put back the language as it was at mount.
   */
  const [draft, setDraft] = useState<{ name?: string; language?: Language }>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  /** The draft that was saved, so "Saved" cannot end up beside something else that was typed. */
  const [savedDraft, setSavedDraft] = useState<{ name?: string; language?: Language } | null>(null);

  const name = draft.name ?? me.name;
  const language: Language = draft.language ?? (me.language === "es" ? "es" : "en");
  const patch: { name?: string; language?: Language } = {};
  if (draft.name !== undefined && draft.name !== me.name) patch.name = draft.name;
  if (draft.language !== undefined && draft.language !== me.language) patch.language = draft.language;
  // Saved when what is on screen is still what was saved. Comparing the *effective* values and
  // not the two drafts is what makes this survive the draft being emptied below — and comparing
  // drafts would also call a form "Saved" after a later top-bar change made the screen disagree.
  const saved =
    savedDraft !== null &&
    (savedDraft.name === undefined || savedDraft.name === name) &&
    (savedDraft.language === undefined || savedDraft.language === language);

  const save = async () => {
    setBusy(true);
    setError(null);
    setSavedDraft(null);
    // What is being saved, as it is now: the fields stay editable while the call is in flight, so
    // reading the draft again afterwards could report a later edit as saved.
    const sending = { ...draft };
    try {
      const { data, error: refused } = await client.PATCH("/v1/me", { body: patch });
      if (!data) throw refused;
      queryClient.setQueryData(ME_KEY, data);
      if (patch.language) void i18n.changeLanguage(patch.language);
      setSavedDraft(sending);
      // A field that has just been saved **stops being a draft**, so it follows the server again.
      // Keeping it would mean that selecting a language here, saving, and then changing it from the
      // top bar would send this screen's value back on the next save — the same defect this
      // screen's docstring claims not to have, one save later. A field edited again while the save
      // was in flight stays, because that edit is newer than the answer.
      setDraft((d) => {
        const next = { ...d };
        for (const key of Object.keys(sending) as (keyof typeof sending)[]) {
          if (next[key] === sending[key]) delete next[key];
        }
        return next;
      });
    } catch (thrown) {
      // What the person typed stays on screen: a refusal should cost a click, not a retype.
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <PageHeader title={t("auth.account.title")} />
      {error && <ApiErrorMessage error={error} />}
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && name) void save();
        }}
      >
        <Field label={t("auth.account.name")}>
          {(p) => (
            <Input
              {...p}
              autoComplete="name"
              value={name}
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            />
          )}
        </Field>
        <div className="grid gap-1.5">
          <Label>{t("auth.account.email")}</Label>
          <p className="text-sm text-fg">{me.email}</p>
        </div>
        <Field label={t("auth.account.language")}>
          {(p) => (
            <Select value={language} onValueChange={(v) => setDraft((d) => ({ ...d, language: v as Language }))}>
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
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy}>
            {t("auth.account.save")}
          </Button>
          {saved && <p className="text-sm text-fg-muted">{t("auth.account.saved")}</p>}
        </div>
      </Form>
      <section className="grid gap-1 rounded-lg border border-border bg-surface p-4" aria-labelledby="account-role">
        <h2 id="account-role" className="text-base font-semibold">
          <Link href="/account/role" className="text-accent underline-offset-4 hover:underline">
            {t("shell.your_role", { role: t(`settings.people.role_${me.role}`) })}
          </Link>
        </h2>
        <p className="text-sm text-fg-muted">{t("shell.your_role_summary")}</p>
      </section>
      <section className="grid gap-1 rounded-lg border border-border bg-surface p-4" aria-labelledby="account-password">
        <h2 id="account-password" className="text-base font-semibold">
          <Link href="/account/password" className="text-accent underline-offset-4 hover:underline">
            {t("auth.account.password_title")}
          </Link>
        </h2>
        <p className="text-sm text-fg-muted">{t("auth.account.password_summary")}</p>
      </section>
      <section className="grid gap-1 rounded-lg border border-border bg-surface p-4" aria-labelledby="account-two-factor">
        <h2 id="account-two-factor" className="text-base font-semibold">
          <Link href="/account/two-factor" className="text-accent underline-offset-4 hover:underline">
            {t("auth.account.two_factor_title")}
          </Link>
        </h2>
        <p className="text-sm text-fg-muted">{t("auth.account.two_factor_summary")}</p>
      </section>
      <section className="grid gap-1 rounded-lg border border-border bg-surface p-4" aria-labelledby="account-notifications">
        <h2 id="account-notifications" className="text-base font-semibold">
          <Link href="/account/notifications" className="text-accent underline-offset-4 hover:underline">
            {t("notifications.title")}
          </Link>
        </h2>
        <p className="text-sm text-fg-muted">{t("notifications.summary")}</p>
      </section>
    </Page>
  );
}
