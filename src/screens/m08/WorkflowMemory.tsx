// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What a workflow remembers** (`listWorkflowMemory`, `clearWorkflowMemory`; oaf-ui#81): the text its
 * runs kept under a key for the next ones, newest first, with one key or all of them to clear. Shown
 * only when something is kept, since most workflows keep nothing. Clearing is offered to whoever may
 * edit the workflow; the service decides.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/workflowMemory.json";
import { Link } from "../../shell/router";
import { WORKFLOW_EDIT } from "./workflows";

addCatalogue(words);

/** What a person asked to clear: one key, or everything. */
type Asked = { key: string | null };

export function WorkflowMemory({ workflowId }: { workflowId: string }) {
  const t = useT();
  const id = useId();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const mayClear = useMyActions().has(WORKFLOW_EDIT);
  const queryKey = ["workflow-memory", workflowId] as const;
  const [asked, setAsked] = useState<Asked | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<ApiErrorBody | null>(null);
  const memory = useQuery({
    queryKey,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}/memory", { params: { path: { workflow_id: workflowId } } });
      if (!data) throw error;
      return data.items;
    },
  });
  const items = memory.data ?? [];
  if (!memory.isError && items.length === 0) return null;

  const ask = (key: string | null) => {
    setRefused(null);
    setAsked({ key });
  };
  const clear = async ({ key }: Asked) => {
    setBusy(true);
    setRefused(null);
    try {
      const { error, response } = await client.DELETE("/v1/workflows/{workflow_id}/memory", {
        params: { path: { workflow_id: workflowId }, query: key === null ? {} : { key } },
      });
      if (!response.ok) throw error;
      setAsked(null);
      await queryClient.invalidateQueries({ queryKey });
    } catch (thrown) {
      setRefused(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });

  return (
    <section aria-labelledby={`${id}-memory`} className="grid gap-3 rounded-lg border border-border bg-surface p-4" data-testid="workflow-memory">
      <div className="flex flex-wrap items-start gap-3">
        <div className="grid gap-1">
          <h2 id={`${id}-memory`} className="text-base font-semibold">
            {t("workflowMemory.title")}
          </h2>
          <p className="text-sm text-fg-muted">{t("workflowMemory.about")}</p>
        </div>
        {mayClear && items.length > 0 && (
          <Button variant="secondary" size="sm" className="ml-auto" onClick={() => ask(null)}>
            <Trash2 aria-hidden />
            {t("workflowMemory.clear_all")}
          </Button>
        )}
      </div>
      {memory.isError && <ApiErrorMessage error={asErrorBody(memory.error)} />}
      {items.length > 0 && (
        <ul className="grid gap-2" aria-label={t("workflowMemory.list")}>
          {items.map((entry) => (
            <li key={entry.key} className="grid gap-1 rounded-md border border-border p-3 text-sm">
              <p className="break-all font-medium">{entry.key}</p>
              <p className="line-clamp-3 break-words text-fg-muted">{entry.preview}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
                <span>{t("workflowMemory.characters", { count: entry.characters })}</span>
                <time dateTime={entry.saved_at}>{date.format(new Date(entry.saved_at))}</time>
                <Link href={`/runs/${encodeURIComponent(entry.run_id)}`} className="text-accent underline-offset-4 hover:underline">
                  {t("workflowMemory.from_run")}
                </Link>
                {mayClear && (
                  <Button variant="ghost" size="sm" className="ml-auto" aria-label={t("workflowMemory.clear_named", { key: entry.key })} onClick={() => ask(entry.key)}>
                    <Trash2 aria-hidden />
                    {t("workflowMemory.clear")}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {asked && (
        <Dialog open onOpenChange={(open) => !open && !busy && setAsked(null)}>
          <DialogContent>
            <DialogTitle className="break-words">
              {asked.key === null ? t("workflowMemory.clear_all_title") : t("workflowMemory.clear_title", { key: asked.key })}
            </DialogTitle>
            <DialogDescription>{t("workflowMemory.clear_body")}</DialogDescription>
            {refused && <ApiErrorMessage error={refused} />}
            <DialogFooter>
              <Button variant="secondary" onClick={() => setAsked(null)} disabledReason={busy ? t("ds.disabled.busy") : undefined}>
                {t("ds.cancel")}
              </Button>
              <Button variant="danger" busy={busy} busyLabel={t("ds.busy.deleting")} onClick={() => void clear(asked)}>
                <Trash2 aria-hidden />
                {asked.key === null ? t("workflowMemory.clear_all") : t("workflowMemory.clear")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
