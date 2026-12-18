// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Where the draft's save is** (P4S-22): saving, saved, or why it could not be saved, with "Load the newest
 * version" when somebody else's save came first (`workflow.stale_draft`). The workflow page shows it in the
 * head's second row; the builder's embedded editor above its canvas.
 */
import { CheckCircle2, CircleAlert, LoaderCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";

export function SaveStatus({ status, error, onReload }: { status: string; error: string | null; onReload(): void }) {
  const t = useT();
  const { i18n } = useTranslation();
  const errorKey = error && i18n.exists(`errors.${error}`) ? `errors.${error}` : error ? error : null;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm" data-testid="save-status" data-status={status}>
      <p role="status" className="inline-flex items-center gap-inline-sm text-fg-muted">
        {status === "saving" && <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />}
        {status === "saved" && <CheckCircle2 aria-hidden className="size-4" />}
        {status === "error" && <CircleAlert aria-hidden className="size-4 text-danger" />}
        {status === "error" && errorKey ? t(errorKey) : t(`workflows.editor.status_${status}`)}
      </p>
      {error === "workflow.stale_draft" && (
        <Button size="sm" variant="secondary" onClick={onReload}>
          {t("workflows.editor.load_newest")}
        </Button>
      )}
    </div>
  );
}
