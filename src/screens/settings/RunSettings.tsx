// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Settings → Runs** (oaf-ui#10, M09 `getRunSettings` / `updateRunSettings`): how many days an ended
 * run is kept (Gaps G12: 30 by default, 1 to 365). A section of the settings page (`Settings.tsx`,
 * oaf-ui#109), no longer a page of its own reached from a card.
 *
 * **The range is the service's to refuse.** `run_settings.retention_out_of_range` is a 400 from
 * `oaf-orchestrator`, and the published document deliberately declares no bound, so this screen
 * sends what was typed and shows the refusal by its key. What it refuses itself is only what cannot
 * be a number of days at all (empty, a fraction, a word): there is nothing to send.
 *
 * **Shortening it is confirmed.** Fewer days means ended runs past the new limit are deleted with
 * their files, which nothing brings back; a longer retention is saved straight away.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";

export const RUN_SETTINGS_KEY = ["settings", "runs"] as const;

/** A whole number of days as typed, or `null` when the text is not one. */
export function wholeNumber(text: string): number | null {
  const trimmed = text.trim();
  return /^\d{1,6}$/.test(trimmed) ? Number(trimmed) : null;
}

export default function RunSettings() {
  const t = useT();
  const client = useApi();
  const query = useQuery({
    queryKey: RUN_SETTINGS_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/settings/runs");
      if (!data) throw error;
      return data;
    },
  });

  return (
    <section className="grid gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="settings-runs-title">
      <h2 id="settings-runs-title" className="text-base font-semibold text-fg">
        {t("settings.runs_section.title")}
      </h2>
      {query.isPending && <p className="text-sm text-fg-muted">{t("shell.loading")}</p>}
      {query.isError && <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />}
      {query.data && <RetentionForm current={query.data.retention_days} />}
    </section>
  );
}

function RetentionForm({ current }: { current: number }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState(String(current));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const days = wholeNumber(typed);

  const save = async (value: number) => {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const { data, error: refused } = await client.PUT("/v1/settings/runs", { body: { retention_days: value } });
      if (!data) throw refused;
      queryClient.setQueryData(RUN_SETTINGS_KEY, data);
      setTyped(String(data.retention_days));
      setSaved(data.retention_days);
      setConfirming(null);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (days === null || busy) return;
          // Only a shorter retention deletes anything, so only that one asks first.
          if (days < current) setConfirming(days);
          else void save(days);
        }}
      >
        <Field label={t("settings.runs.retention")} description={t("settings.runs.retention_help")}>
          {(p) => (
            <Input
              {...p}
              className="w-32"
              inputMode="numeric"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                setSaved(null);
              }}
            />
          )}
        </Field>
        {!confirming && error && <ApiErrorMessage error={error} />}
        {saved !== null && (
          <p role="status" className="text-sm text-fg">
            {t("settings.runs.saved", { days: saved })}
          </p>
        )}
        <Button type="submit" className="w-fit" disabled={busy || days === null}>
          {t("settings.runs.save")}
        </Button>
      </Form>
      {confirming !== null && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && setConfirming(null)}>
          <DialogContent>
            <DialogTitle>{t("settings.runs.confirm_title")}</DialogTitle>
            <DialogDescription>{t("settings.runs.confirm_body", { days: confirming })}</DialogDescription>
            {error && <ApiErrorMessage error={error} />}
            <DialogFooter>
              <Button variant="secondary" onClick={() => setConfirming(null)} disabled={busy}>
                {t("settings.runs.keep")}
              </Button>
              <Button variant="danger" onClick={() => void save(confirming)} disabled={busy}>
                {t("settings.runs.confirm", { days: confirming })}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
