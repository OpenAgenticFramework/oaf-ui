// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow's versions** (`listWorkflowVersions`; OpenAgenticFramework#597): who published which
 * version and when, newest first, with the live one marked. While a version is live, any other can be
 * made live again (`rollbackWorkflow`) and the live one can reconnect its triggers (a roll back to
 * itself), said as **Reconnect triggers** with what it does under it (oaf-ui#134); see `LiveVersion.tsx`.
 * The draft is untouched either way.
 *
 * Any version can also be moved to the current release (`migrateWorkflowGeneration`,
 * OpenAgenticFramework#35) by a role with the publish action: a new version is made from it and
 * becomes live, and it keeps running unchanged. The dialog only asks; the move is followed above the
 * list (`MigrationProgress`, oaf-ui#126): the tests on the new version, one line per test with its
 * state and its run, and the reason to go ahead when some fail.
 *
 * Any version can be opened to be read (`onView`, WF-6): on the page, read-only, in place of the current graph
 * (`OlderVersion.tsx`); its row's **View** stays pressed (`aria-pressed` and the pressed style, the words unchanged so
 * the name holds the visible text, WCAG 2.5.3), and pressing it again goes back to the current version.
 *
 * Below 600 px (`MOBILE_QUERY`) the versions are stacked rows rather than a table (oaf-ui#107): one
 * row per version with its actions under it, so no button is cut off on a phone. Only one of the two
 * is drawn, so each version's actions exist once. In the workflow page's panel (`list`) they are always rows.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { listIsEmpty, readPage, walkPages } from "../../api/paging";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { cn } from "../../ds/cn";
import { MOBILE_QUERY, useMediaQuery } from "../../ds/components/layoutShared";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Loading, Skeleton } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { useMemberNames } from "../m06/catalogue";
import { LiveBadge, LiveVersionAction } from "../shared/LiveVersion";
import { isOnCurrentRelease, MigrateVersionAction, MoveToCurrentHint, OnCurrentRelease } from "../shared/MigrateVersionAction";
import type { MigrateOutcome } from "../shared/migrationOutcome";
import { MigrationProgress } from "../shared/MigrationProgress";
import type { MigrationTestLine } from "../shared/migrationStore";
import { NothingHereYet, PagerControls, usePager } from "../shared/Pager";
import { WORKFLOW_PUBLISH, workflowKey, workflowVersionsKey, type Workflow } from "./workflows";

const VERSIONS_PAGE = 25;
/** How many pages of test results (200 each) a move reads for its outcomes. */
const RESULT_PAGES = 5;

export function WorkflowVersions({
  workflow,
  list = false,
  viewing = null,
  onView,
}: {
  workflow: Pick<Workflow, "id" | "state" | "published_version">;
  list?: boolean;
  /** The version opened to be read on the page (WF-6), and the way to open one or, with `null`, to leave it. */
  viewing?: number | null;
  onView?(version: number | null): void;
}) {
  const t = useT();
  const id = useId();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const pager = usePager(workflow.id);
  const names = useMemberNames(true);
  const live = workflow.state === "published" ? workflow.published_version : null;
  const mayPublish = useMyActions().has(WORKFLOW_PUBLISH);
  const mayRollBack = mayPublish && live !== null;
  const versions = useQuery({
    queryKey: [...workflowVersionsKey(workflow.id), pager.cursor],
    queryFn: (query) =>
      readPage(async (cursor, signal) => {
        const { data, error } = await client.GET("/v1/workflows/{workflow_id}/versions", {
          signal,
          params: { path: { workflow_id: workflow.id }, query: { limit: VERSIONS_PAGE, cursor } },
        });
        if (!data) throw error;
        return data;
      }, pager.cursor, { query }),
  });
  const rollback = async (version: number) => {
    const { data, error } = await client.POST("/v1/workflows/{workflow_id}/rollback", { params: { path: { workflow_id: workflow.id } }, body: { version } });
    if (!data) return asErrorBody(error);
    await queryClient.invalidateQueries({ queryKey: workflowKey(workflow.id) });
    void queryClient.invalidateQueries({ queryKey: ["workflows"] });
    return null;
  };
  /** `migrateWorkflowGeneration` with the workflow's ETag as it is now, as publish sends it. */
  const migrate = async (version: number, reason: string | null): Promise<MigrateOutcome> => {
    const at = { params: { path: { workflow_id: workflow.id } } };
    const fresh = await client.GET("/v1/workflows/{workflow_id}", at);
    if (!fresh.data) return { refused: asErrorBody(fresh.error) };
    const { data, error } = await client.POST("/v1/workflows/{workflow_id}/versions/{version}/migrate", {
      params: { path: { workflow_id: workflow.id, version }, header: { "if-match": fresh.response.headers.get("etag") ?? "" } },
      body: reason === null ? {} : { override_failing_tests: { reason } },
    });
    if (!data) return { refused: asErrorBody(error) };
    return { version: data.version };
  };
  /** The workflow's test names, read when a move to the current release is asked or followed. */
  const testNames = async (): Promise<ReadonlyMap<string, string>> => {
    // Every page: a test past a short or empty first page still has its name.
    const tests = await walkPages(async (cursor) => {
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}/tests", { params: { path: { workflow_id: workflow.id }, query: { limit: 200, cursor } } });
      if (!data) throw error;
      return data;
    });
    return new Map(tests.map((test) => [test.id, test.name]));
  };
  /** Each test's outcome on the move's candidate test snapshot; newest first, so the first one counts. */
  const migrationResults = async (snapshotId: string): Promise<ReadonlyMap<string, MigrationTestLine>> => {
    // The workflow's results are not filtered by snapshot, so they are read newest first a page at a
    // time, past short and empty pages, up to `RESULT_PAGES`: a long history stops there, as one page did before.
    const lines = new Map<string, MigrationTestLine>();
    let cursor: string | undefined;
    for (let page = 0; page < RESULT_PAGES; page++) {
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}/tests/results", { params: { path: { workflow_id: workflow.id }, query: { limit: 200, cursor } } });
      if (!data) throw error;
      for (const result of data.items) {
        if (result.test_snapshot_id !== snapshotId || lines.has(result.test_id)) continue;
        lines.set(result.test_id, { state: result.passed ? "passed" : "failed", runId: result.run_id });
      }
      cursor = data.next_cursor ?? undefined;
      if (cursor === undefined) break;
    }
    return lines;
  };
  const afterMigrate = () => {
    void queryClient.invalidateQueries({ queryKey: workflowVersionsKey(workflow.id) });
    void queryClient.invalidateQueries({ queryKey: workflowKey(workflow.id) });
    void queryClient.invalidateQueries({ queryKey: ["workflows"] });
  };
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const items = versions.data?.items;
  // In the workflow page's panel (oaf-ui#114) the versions are always a list: a table does not fit 440 px.
  const phone = useMediaQuery(MOBILE_QUERY) || list;
  const by = (row: { published_by: string }) => names.data?.get(row.published_by) ?? t("versions.a_member");
  const actionsOf = (version: number, releaseGeneration: string | null | undefined) => (
    <div className="flex flex-wrap items-start gap-2">
      {onView && (
        <Button
          size="sm"
          variant="secondary"
          aria-label={t("versions.view_label", { version })}
          aria-pressed={viewing === version}
          // Pressed is a 2 px edge in the ink on the tint, never the tint alone (TOKENS.md "No coloured borders").
          className={cn(viewing === version && "border-fg bg-accent-subtle shadow-[inset_0_0_0_1px_var(--oaf-color-fg)] hover:bg-accent-subtle")}
          onClick={() => onView(viewing === version ? null : version)}
          data-testid={`version-view-${version}`}
        >
          <Eye aria-hidden />
          {t("versions.view")}
        </Button>
      )}
      {mayRollBack && <LiveVersionAction version={version} isLive={version === live} rollback={rollback} triggers />}
      {mayPublish && (
        <MigrateVersionAction
          target={`workflow:${workflow.id}`}
          version={version}
          releaseGeneration={releaseGeneration}
          currentGeneration={versions.data?.current_release_generation}
          migrate={(reason) => migrate(version, reason)}
          testNames={testNames}
          onMade={afterMigrate}
        />
      )}
    </div>
  );

  return (
    <section aria-labelledby={`${id}-versions`} className="grid gap-3 rounded-lg border border-border bg-surface p-4" data-testid="workflow-versions">
      <h2 id={`${id}-versions`} className="text-base font-semibold">
        {t("versions.title")}
      </h2>
      <MigrationProgress target={`workflow:${workflow.id}`} testNames={testNames} results={migrationResults} />
      {versions.isError && <ApiErrorMessage error={asErrorBody(versions.error)} />}
      {/* Loading A: nothing for 300 ms, then the bar, "Loading versions" and rows the shape of a version. */}
      {versions.isPending && (
        <Loading
          data-testid="workflow-versions-loading"
          thing={t("versions.loading_thing")}
          onRetry={() => void versions.refetch()}
          skeleton={
            <div className="grid gap-stack-sm">
              {[0, 1, 2].map((n) => (
                <Skeleton key={n} className="h-8 w-full" />
              ))}
            </div>
          }
        />
      )}
      {items && items.length === 0 && (versions.data && listIsEmpty(versions.data) ? <p className="text-sm text-fg-muted">{t("versions.none")}</p> : <NothingHereYet />)}
      {items && items.length > 0 && phone && (
        <ul aria-label={t("versions.title")} className="grid divide-y divide-border" data-testid="workflow-versions-stacked">
          {items.map((row) => (
            <li key={row.version} className="grid gap-2 py-3 text-sm first:pt-0 last:pb-0">
              <span className="inline-flex flex-wrap items-center gap-2 font-medium text-fg">
                {t("versions.version_n", { version: row.version })}
                {row.version === live && <LiveBadge />}
                <OnCurrentRelease releaseGeneration={row.release_generation} currentGeneration={versions.data?.current_release_generation} />
              </span>
              <span className="text-fg-muted">
                {by(row)} · <time dateTime={row.published_at}>{date.format(new Date(row.published_at))}</time>
              </span>
              {(onView || mayRollBack || mayPublish) && actionsOf(row.version, row.release_generation)}
            </li>
          ))}
        </ul>
      )}
      {items && items.length > 0 && !phone && (
        <Table stack aria-label={t("versions.title")}>
          <TableHeader>
            <TableRow>
              <TableHead>{t("versions.version")}</TableHead>
              <TableHead>{t("versions.published_by")}</TableHead>
              <TableHead>{t("versions.published_at")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("versions.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((row) => (
              <TableRow key={row.version}>
                <TableCell slot="title">
                  <span className="inline-flex flex-wrap items-center gap-2">
                    {t("versions.version_n", { version: row.version })}
                    {row.version === live && <LiveBadge />}
                    <OnCurrentRelease releaseGeneration={row.release_generation} currentGeneration={versions.data?.current_release_generation} />
                  </span>
                </TableCell>
                <TableCell label={t("versions.published_by")}>{by(row)}</TableCell>
                <TableCell label={t("versions.published_at")}>
                  <time dateTime={row.published_at}>{date.format(new Date(row.published_at))}</time>
                </TableCell>
                <TableCell slot="actions">{actionsOf(row.version, row.release_generation)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {items && mayPublish && items.some((row) => !isOnCurrentRelease(row.release_generation, versions.data?.current_release_generation)) && (
        <MoveToCurrentHint target={`workflow:${workflow.id}`} />
      )}
      <PagerControls pager={pager} nextCursor={versions.data?.next_cursor} busy={versions.isFetching} />
    </section>
  );
}
