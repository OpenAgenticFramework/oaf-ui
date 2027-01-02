// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Where the draft's save is** (P4S-22): saving, saved, or why it could not be saved, with "Load the newest
 * version" when somebody else's save came first (`workflow.stale_draft`). The workflow page shows it in the
 * head's second row; the builder's embedded editor above its canvas.
 *
 * The autosave look (feedback states, saving A, as the agent page's): Saving in the activity tone with its
 * spinner and moving dots; then "All changes saved" in green, its check drawn in once when a save that was
 * seen here lands (a page that opens saved stays still); offline in the amber offline tone with the cloud
 * crossed out while the browser has no connection; an error in red with its icon. Under reduced motion the
 * spinner and dots stand still and the check is simply there.
 */
import { CheckCircle2, CircleAlert, CloudOff, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../ds/components/button";
import { cn } from "../../ds/cn";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { ThinkingDots } from "../../ds/patterns/ThinkingDots";
import { useNetworkStatus } from "../../ds/patterns/useNetworkStatus";
import { useT } from "../../i18n";

addCatalogue(workflowsScreenWords);
import { addCatalogue } from "../../i18n/lazy";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";

export function SaveStatus({ status, error, onReload }: { status: string; error: string | null; onReload(): void }) {
  const t = useT();
  const { i18n } = useTranslation();
  const { online } = useNetworkStatus();
  // A save seen in flight here: the "saved" after it is news, and its check draws in.
  const [sawSaving, setSawSaving] = useState(status === "saving");
  if (status === "saving" && !sawSaving) setSawSaving(true);
  const errorKey = error && i18n.exists(`errors.${error}`) ? `errors.${error}` : error ? error : null;
  // Not saved and no connection: the offline look says why, rather than a spinner that cannot finish.
  const offline = !online && status !== "saved";
  const look = offline ? "offline" : status;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm" data-testid="save-status" data-status={status} data-look={look}>
      <p role="status" className={cn("inline-flex items-center gap-inline-sm", TONE[look] ?? "text-fg-muted")}>
        {offline ? (
          <>
            <CloudOff aria-hidden className="size-4 shrink-0" />
            {t("ds.offline.title")}
          </>
        ) : status === "saving" ? (
          <>
            <LoaderCircle aria-hidden className="fb-spin size-4 shrink-0" />
            <span>
              {t("ds.busy.saving")}
              <ThinkingDots />
            </span>
          </>
        ) : status === "loading" ? (
          <>
            <LoaderCircle aria-hidden className="fb-spin size-4 shrink-0" />
            {t("workflows.editor.status_loading")}
          </>
        ) : status === "saved" ? (
          <>
            {sawSaving ? <DrawIcon icon={CheckCircle2} className="size-4 shrink-0" /> : <CheckCircle2 aria-hidden className="size-4 shrink-0" />}
            {t("workflows.editor.status_saved")}
          </>
        ) : status === "error" ? (
          <>
            <CircleAlert aria-hidden className="fb-pop size-4 shrink-0 text-danger" />
            <span className="text-fg">{errorKey ? t(errorKey) : t("workflows.editor.status_error")}</span>
          </>
        ) : (
          t(`workflows.editor.status_${status}`)
        )}
      </p>
      {error === "workflow.stale_draft" && (
        <Button size="sm" variant="secondary" onClick={onReload}>
          {t("workflows.editor.load_newest")}
        </Button>
      )}
    </div>
  );
}

/** Each look's tone: working in activity, done in success, offline in its amber, else muted. */
const TONE: Record<string, string> = {
  saving: "text-activity",
  loading: "text-activity",
  saved: "text-success",
  offline: "text-offline",
};
