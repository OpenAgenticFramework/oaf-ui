// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Settings → Runs** (oaf-ui#10, M09 `getRunSettings` / `updateRunSettings`): how many days an ended
 * run is kept (Gaps G12: 30 by default, 1 to 365). A section of the settings page (`Settings.tsx`,
 * oaf-ui#109), no longer a page of its own reached from a card.
 *
 * **Saved when the field is left** (oaf-ui#135, mockup `settings.html?state=runs`, decision 3): Tab away or
 * press Enter and the days go; there is no Save button. One status at the head of the section says
 * Saving… or Saved. What is not a number of days is said under the field and not sent; a refusal is
 * said there too, the typed value kept so it can be fixed, and the last saved value still applies.
 *
 * **The range is the service's to refuse.** `run_settings.retention_out_of_range` is a 400 from
 * `oaf-orchestrator`, and the published document deliberately declares no bound, so this screen
 * sends what was typed and shows the refusal by its key. What it refuses itself is only what cannot
 * be a number of days at all (empty, a fraction, a word): there is nothing to send.
 *
 * **Shortening it is confirmed.** Fewer days means ended runs past the new limit are deleted with
 * their files, which nothing brings back; a longer retention is saved straight away. Going back from
 * the question puts the saved value back in the field.
 *
 * Its words load with it (`lazy/settingsRuns.json`).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { cn } from "../../ds/cn";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/settingsRuns.json";
import frameWords from "../../i18n/lazy/settingsFrame.json";

addCatalogue(words);
addCatalogue(frameWords);

export const RUN_SETTINGS_KEY = ["settings", "runs"] as const;

/** A whole number of days as typed, or `null` when the text is not one. */
export function wholeNumber(text: string): number | null {
  const trimmed = text.trim();
  return /^\d{1,6}$/.test(trimmed) ? Number(trimmed) : null;
}

type SaveState = "idle" | "saving" | "saved" | "failed";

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
  const [save, setSave] = useState<SaveState>("idle");

  return (
    <section className="grid gap-4" aria-labelledby="settings-runs-title">
      <div className="flex min-h-control-md flex-wrap items-center gap-3">
        <h2 id="settings-runs-title" className="mr-auto text-base font-semibold text-fg">
          {t("settings.runs_section.title")}
        </h2>
        <SaveStatus save={save} days={query.data?.retention_days} />
      </div>
      {query.isPending && <Loading />}
      {query.isError && <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />}
      {query.data && <RetentionForm current={query.data.retention_days} onSave={setSave} />}
    </section>
  );
}

/** Saving in the activity tone, saved in success with its check drawn, failed in danger (feedback states, saving A). */
const SAVE_TONE: Record<SaveState, string> = { idle: "text-fg-muted", saving: "text-activity", saved: "text-success", failed: "text-danger" };

/** The section's one status: mounted always, only its words change. */
function SaveStatus({ save, days }: { save: SaveState; days: number | undefined }) {
  const t = useT();
  return (
    <p role="status" data-state={save} className={cn("inline-flex items-center gap-inline-sm text-sm", SAVE_TONE[save])}>
      {save === "saving" && (
        <>
          <LoaderCircle aria-hidden data-spinner="" className="size-4 fb-spin" />
          {t("settings.runs.saving")}
        </>
      )}
      {save === "saved" && days !== undefined && (
        <>
          <DrawIcon icon={CircleCheck} className="size-4" />
          {t("settings.runs.saved", { days })}
        </>
      )}
      {save === "failed" && (
        <>
          <CircleAlert aria-hidden className="size-4 fb-pop" />
          {t("settings.runs.failed")}
        </>
      )}
    </p>
  );
}

function RetentionForm({ current, onSave }: { current: number; onSave(state: SaveState): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState(String(current));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [notNumber, setNotNumber] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);
  const days = wholeNumber(typed);

  const save = async (value: number) => {
    setBusy(true);
    setError(null);
    onSave("saving");
    try {
      const { data, error: refused } = await client.PUT("/v1/settings/runs", { body: { retention_days: value } });
      if (!data) throw refused;
      queryClient.setQueryData(RUN_SETTINGS_KEY, data);
      setTyped(String(data.retention_days));
      onSave("saved");
      setConfirming(null);
    } catch (thrown) {
      setError(asErrorBody(thrown));
      onSave("failed");
    } finally {
      setBusy(false);
    }
  };

  /** Leaving the field (or Enter): what was typed goes, when it is a change and a number of days. */
  const commit = () => {
    if (busy || confirming !== null) return;
    if (days === null) {
      setNotNumber(true);
      return;
    }
    setNotNumber(false);
    if (days === current) return;
    // Only a shorter retention deletes anything, so only that one asks first.
    if (days < current) setConfirming(days);
    else void save(days);
  };


  return (
    <>
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          commit();
        }}
      >
        <Field label={t("settings.runs.retention")} description={t("settings.runs.retention_help")} error={notNumber ? t("settings.runs.not_number", { days: current }) : undefined}>
          {(p) => (
            <Input
              {...p}
              className="w-32"
              inputMode="numeric"
              value={typed}
              readOnly={busy}
              onChange={(e) => {
                setTyped(e.target.value);
                setNotNumber(false);
              }}
              onBlur={commit}
            />
          )}
        </Field>
        {/* A refusal in place, under the field, the typed value kept so it can be fixed. */}
        {confirming === null && error && (
          <ApiErrorMessage error={error}>
            <p className="text-fg">{t("settings.runs.not_saved", { days: current })}</p>
          </ApiErrorMessage>
        )}
      </Form>
      {confirming !== null && (
        <Dialog
          open
          onOpenChange={(isOpen) => {
            if (isOpen || busy) return;
            // Not shortened: the field shows what is saved again.
            setConfirming(null);
            setTyped(String(current));
          }}
        >
          <DialogContent>
            <DialogTitle>{t("settings.runs.confirm_title")}</DialogTitle>
            <DialogDescription>{t("settings.runs.confirm_body", { days: confirming })}</DialogDescription>
            {error && <ApiErrorMessage error={error} />}
            <DialogFooter>
              <Button
                variant="secondary"
                onClick={() => {
                  setConfirming(null);
                  setTyped(String(current));
                }}
                disabled={busy}
              >
                {t("settings.runs.keep")}
              </Button>
              {/* Red: deleting older runs is a side effect of a shorter keep time, not the action picked (COMPONENTS.md, Button, destructive). */}
              <Button variant="danger" onClick={() => void save(confirming)} busy={busy} busyLabel={t("ds.busy.saving")}>
                {t("settings.runs.confirm", { days: confirming })}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
