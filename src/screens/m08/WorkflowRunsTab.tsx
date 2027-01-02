// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Runs of this workflow** (oaf-ui#107): `listRuns?workflow_id=`, newest first, each opening the run
 * page. The same table as the agent page's Runs tab (`m06/AgentRunsTab.tsx`, the runs screen's
 * `RunsTable`): the run link, its status in the run's own words (decision 9: Working, Done, Needs you),
 * and when it started; here also whether it was a test run. The page on screen is read again while any
 * run on it has not ended, so a run started a moment ago moves on without a reload.
 *
 * The workflow page's **Runs** tab, so it takes only the workflow and draws no page chrome of its own
 * beyond its heading. Each row has **Show on canvas** (canvas design note, section 3): it draws that run on
 * the page's canvas and keeps the panel open; the row drawn says so (`aria-pressed`).
 */
import { keepPreviousData, type QueryFunctionContext, useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { listIsEmpty, readPage } from "../../api/paging";
import { useApi } from "../../api/react";
import { isRunOver } from "../../api/runs";
import { Badge } from "../../ds/patterns/Badge";
import { Button } from "../../ds/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Loading, Skeleton } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import workflowPageWords from "../../i18n/lazy/workflowPage.json";
import workflowCanvasWords from "../../i18n/lazy/workflowCanvas.json";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { Link } from "../../shell/router";
import { RunStatusCell } from "../m09/conversationRun";
import { NothingHereYet, PagerControls, usePager } from "../shared/Pager";
import type { Workflow } from "./workflows";

addCatalogue(workflowPageWords);
addCatalogue(workflowCanvasWords);
addCatalogue(runsScreenWords);

/** A screenful, as on the runs screen; `listRuns` allows 1..200. */
export const WORKFLOW_RUNS_PAGE = 25;
/** How often a page holding a run that has not ended is read again. */
export const WORKFLOW_RUNS_REFRESH_MS = 5000;

export const workflowRunsKey = (workflowId: string) => ["runs", { workflowId }] as const;

export function WorkflowRunsTab({
  workflow,
  refreshMs = WORKFLOW_RUNS_REFRESH_MS,
  shownRun = null,
  onShow,
}: {
  workflow: Pick<Workflow, "id">;
  refreshMs?: number;
  /** The run drawn on the page's canvas, if any. */
  shownRun?: string | null;
  /** "Show on canvas": draws this run on the page's canvas. Left out, the rows have no such button. */
  onShow?(runId: string): void;
}) {
  const t = useT();
  const id = useId();
  const { i18n } = useTranslation();
  const client = useApi();
  const pager = usePager(workflow.id);
  const runs = useQuery({
    queryKey: [...workflowRunsKey(workflow.id), pager.cursor ?? null],
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.items.some((run) => !isRunOver(run)) ? refreshMs : false),
    queryFn: (query: QueryFunctionContext) =>
      readPage(async (cursor, signal) => {
        const { data, error } = await client.GET("/v1/runs", { params: { query: { limit: WORKFLOW_RUNS_PAGE, cursor, workflow_id: workflow.id } }, signal });
        if (!data) throw error;
        return data;
      }, pager.cursor, { query }),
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
      {runs.isPending && (
        <Loading
          data-testid="workflow-runs-loading"
          thing={t("workflowPage.runs.loading_thing")}
          onRetry={() => void runs.refetch()}
          skeleton={
            <div className="grid gap-stack-sm">
              {[0, 1, 2].map((n) => (
                <Skeleton key={n} className="h-10 w-full" />
              ))}
            </div>
          }
        />
      )}
      {items && items.length === 0 && Boolean(runs.data?.next_cursor) && <NothingHereYet />}
      {runs.data && listIsEmpty(runs.data) && !pager.hasPrevious && (
        <div data-testid="workflow-runs-empty">
          <EmptyState illustration="runs" draw={false} titleKey="workflowPage.runs.empty_title" bodyKey="workflowPage.runs.empty_body" />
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
              {onShow && (
                <TableHead>
                  <span className="sr-only">{t("workflowCanvas.run_picker.shown_on_canvas")}</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((run) => (
              <TableRow key={run.id} data-run-id={run.id}>
                <TableCell slot="title">
                  {/* A real link: it opens from the keyboard and in a new tab. */}
                  <Link id={`${id}-run-${run.id}`} href={`/runs/${encodeURIComponent(run.id)}`} className="font-mono text-xs text-accent underline-offset-4 hover:underline">
                    {run.id}
                  </Link>
                </TableCell>
                <TableCell slot="status">
                  <RunStatusCell run={run} />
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
                {onShow && (
                  <TableCell slot="actions">
                    {/* Named by the run it shows, read after the button's words. */}
                    <Button
                      type="button"
                      size="sm"
                      variant={shownRun === run.id ? "secondary" : "ghost"}
                      aria-pressed={shownRun === run.id}
                      aria-describedby={`${id}-run-${run.id}`}
                      data-testid="show-on-canvas"
                      onClick={() => onShow(run.id)}
                    >
                      {t("workflowCanvas.run_picker.show_on_canvas")}
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <PagerControls pager={pager} nextCursor={runs.data?.next_cursor} busy={runs.isFetching} />
    </section>
  );
}
