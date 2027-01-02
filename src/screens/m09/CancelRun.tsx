// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Cancel a run that has not ended** (oaf-ui#9, M09 `cancelRun`). Shown only while the run is in a
 * status it can still leave, so a past run opens read-only: there is nothing on it to press.
 *
 * Asked once in a dialog, because a cancelled run cannot be resumed. The run page's own poll shows
 * the result (the badge moves to *cancelled* and the timeline gains `run.run.cancelled`); this
 * component does not write the run into any view itself, so the page shows what the service says
 * rather than what the button assumed. A refusal — the run ended between the click and the answer
 * is `run.not_cancellable` — is shown by its key inside the dialog, which stays open until closed.
 */
import { useQueryClient } from "@tanstack/react-query";
import { CircleStop } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { isRunOver, type Run } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";

addCatalogue(runsScreenWords);
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";

/**
 * `finishing`: the answer is in and the run is only wrapping up (the badge says Finishing, oaf-ui#144, A9). It is
 * treated as ended here: no button, and an open dialog says there is nothing left to cancel.
 */
export function CancelRun({ run, finishing = false }: { run: Run; finishing?: boolean }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  // Read-only once it has ended, or while it finishes: no button. But an open dialog stays open when the run ends
  // (or starts finishing) under it, so a refusal (`run.not_cancellable`, the run finished between the click and the
  // answer) is still read, and the dialog says the run has ended instead of offering to cancel it.
  const over = isRunOver(run) || finishing;
  if (over && !open) return null;

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/runs/{run_id}/cancel", {
        params: { path: { run_id: run.id } },
        body: {},
      });
      if (!data) throw refused;
      // Any runs list on screen is now out of date for this row.
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      setOpen(false);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!over && (
      <Button
        variant="secondary"
        className="w-fit"
        data-testid="run-cancel"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        <CircleStop aria-hidden />
        {t("runs.cancel.button")}
      </Button>
      )}
      {open && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && setOpen(false)}>
          <DialogContent>
            <DialogTitle>{t("runs.cancel.title")}</DialogTitle>
            <DialogDescription data-testid="run-cancel-description">{over ? t("runs.cancel.already_ended") : t("runs.cancel.body")}</DialogDescription>
            {error && <ApiErrorMessage error={error} />}
            <DialogFooter>
              {over ? (
                <Button variant="secondary" onClick={() => setOpen(false)} disabledReason={busy ? t("ds.disabled.busy") : undefined}>
                  {t("runs.cancel.close")}
                </Button>
              ) : (
                <>
                  <Button variant="secondary" onClick={() => setOpen(false)} disabledReason={busy ? t("ds.disabled.busy") : undefined}>
                    {t("runs.cancel.keep")}
                  </Button>
                  <Button onClick={() => void cancel()} busy={busy} busyLabel={t("run_page.feedback.cancelling")}>
                    {t("runs.cancel.confirm")}
                  </Button>
                </>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
