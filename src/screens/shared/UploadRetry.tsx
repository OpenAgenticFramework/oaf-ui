// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An upload that stopped half way, and the two ways on** (oaf-ui#62, M18 `createUploadLink` and `deleteFile`).
 *
 * Shown under the refusal when a file was reserved and its bytes did not arrive. **Try again** carries on with the
 * same reservation (`uploadFile` with `resume`: a fresh link, no second file), and **Discard** deletes the
 * reservation so nothing is left pending. Neither asks first: the person's own file is untouched either way.
 *
 * Try again is the caller's: a form's submit button (`retrySubmits`) where the form sends more than the file, or a
 * plain button that uploads again. Discard is done here.
 */
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { ReservedUpload } from "../../api/upload";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";

addCatalogue(uploadsScreenWords);
import { addCatalogue } from "../../i18n/lazy";
import uploadsScreenWords from "../../i18n/lazy/uploadsScreen.json";

export function UploadRetry({
  reserved,
  busy,
  retrySubmits = false,
  onRetry,
  onDiscarded,
}: {
  reserved: ReservedUpload;
  /** The upload is being tried again: both ways wait. */
  busy: boolean;
  retrySubmits?: boolean;
  onRetry?: () => void;
  onDiscarded: () => void;
}) {
  const t = useT();
  const client = useApi();
  const [discarding, setDiscarding] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const discard = async () => {
    setDiscarding(true);
    setError(null);
    try {
      const { response, error: refused } = await client.DELETE("/v1/files/{file_id}", { params: { path: { file_id: reserved.meta.id } } });
      // A reservation the service no longer holds is already gone: that is what Discard wanted.
      if (!response.ok && refused?.error.code !== "file.not_found") throw refused;
      onDiscarded();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setDiscarding(false);
    }
  };

  return (
    <div data-testid="upload-retry" className="grid gap-stack-sm">
      <p className="text-sm text-fg wrap-anywhere">{t("uploads.stopped", { name: reserved.file.name })}</p>
      <div className="flex flex-wrap gap-inline-sm">
        <Button
          type={retrySubmits ? "submit" : "button"}
          variant="secondary"
          size="sm"
          busy={busy}
          busyLabel={t("ds.busy.importing")}
          disabled={discarding}
          onClick={retrySubmits ? undefined : onRetry}
        >
          {t("uploads.try_again")}
        </Button>
        <Button type="button" variant="ghost" size="sm" busy={discarding} busyLabel={t("ds.busy.discarding")} disabled={busy} onClick={() => void discard()}>
          {t("uploads.discard")}
        </Button>
      </div>
      {error && <ApiErrorMessage error={error} />}
    </div>
  );
}
