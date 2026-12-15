// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Runs of this workflow** (oaf-ui#107): `listRuns?workflow_id=`, newest first, each opening the run
 * page. The same table as the agent page's Runs tab (`m06/AgentRunsTab.tsx`, the runs screen's
 * `RunsTable`): the run link, its status in the run's own words (decision 9: Working, Done, Needs you),
 * and when it started; here also whether it was a test run. The page on screen is read again while any
 * run on it has not ended, so a run started a moment ago moves on without a reload.
 *
 * A section today, under the canvas; it becomes the workflow page's **Runs** tab when the page turns
 * into a canvas page with one right panel (Run · Edit · Runs · Versions), so it takes only the
 * workflow and draws no page chrome of its own beyond its heading.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { isRunOver } from "../../api/runs";
import { Badge } from "../../ds/patterns/Badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import workflowPageWords from "../../i18n/lazy/workflowPage.json";
import { Link } from "../../shell/router";
import { RunStatusBadge } from "../m09/runStatus";
import { PagerControls, usePager } from "../shared/Pager";
import type { Workflow } from "./workflows";

addCatalogue(workflowPageWords);

/** A screenful, as on the runs screen; `listRuns` allows 1..200. */
export const WORKFLOW_RUNS_PAGE = 25;
/** How often a page holding a run that has not ended is read again. */
export const WORKFLOW_RUNS_REFRESH_MS = 5000;

export const workflowRunsKey = (workflowId: string) => ["runs", { workflowId }] as const;

export function WorkflowRunsTab({ workflow, refreshMs = WORKFLOW_RUNS_REFRESH_MS }: { workflow: Pick<Workflow, "id">; refreshMs?: number }) {
  const t = useT();
  const id = useId();
  const { i18n } = useTranslation();
  const client = useApi();
  const pager = usePager(workflow.id);
  const runs = useQuery({
    queryKey: [...workflowRunsKey(workflow.id), pager.cursor ?? null],
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.items.some((run) => !isRunOver(run)) ? refreshMs : false),
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/runs", { params: { query: { limit: WORKFLOW_RUNS_PAGE, cursor: pager.cursor, workflow_id: workflow.id } } });
      if (!data) throw error;
      return data;
    },
  });
  const dateTime = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "medium" });
  const items = runs.data?.items;

  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-3 rounded-lg border border-border bg-surface p-4" data-testid="workflow-runs">
      <div className="grid gap-1">
        <h2 id={`${id}-title`} className="text-base font-semibold">
          {t("workflowPage.runs.title")}
        </h2>
        <p className="text-sm text-fg-muted">{t("workflowPage.runs.intro")}</p>
      </div>
      {runs.isError && <ApiErrorMessage error={asErrorBody(runs.error)} />}
      {items && items.length === 0 && !pager.hasPrevious && (
        <div className="grid gap-1 rounded-lg border border-dashed border-border-strong p-6 text-center" data-testid="workflow-runs-empty">
          <h3 className="text-base font-semibold text-fg">{t("workflowPage.runs.empty_title")}</h3>
          <p className="text-sm text-fg-muted">{t("workflowPage.runs.empty_body")}</p>
        </div>
      )}
      {items && items.length > 0 && (
        <Table stack aria-label={t("workflowPage.runs.table")}>
          <TableHeader>
            <TableRow>
              <TableHead>{t("runs.list.run")}</TableHead>
              <TableHead>{t("runs.list.status")}</TableHead>
              <TableHead>{t("workflowPage.runs.kind")}</TableHead>
              <TableHead>{t("runs.list.started")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((run) => (
              <TableRow key={run.id} data-run-id={run.id}>
                <TableCell slot="title">
                  {/* A real link: it opens from the keyboard and in a new tab. */}
                  <Link href={`/runs/${encodeURIComponent(run.id)}`} className="font-mono text-xs text-accent underline-offset-4 hover:underline">
                    {run.id}
                  </Link>
                </TableCell>
                <TableCell slot="status">
                  <RunStatusBadge status={run.status} />
                </TableCell>
                <TableCell label={t("workflowPage.runs.kind")}>{run.test ? <Badge>{t("workflowPage.runs.test")}</Badge> : <span className="text-fg-muted">{t("workflowPage.runs.real")}</span>}</TableCell>
                <TableCell label={t("runs.list.started")}>
                  {run.started_at ? (
                    <time dateTime={run.started_at} className="text-fg-muted">
                      {dateTime.format(new Date(run.started_at))}
                    </time>
                  ) : (
                    <span className="text-fg-muted">{t("runs.list.not_started")}</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <PagerControls pager={pager} nextCursor={runs.data?.next_cursor} busy={runs.isFetching} />
    </section>
  );
}
