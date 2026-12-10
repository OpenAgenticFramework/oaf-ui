// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow's versions** (`listWorkflowVersions`; OpenAgenticFramework#597): who published which
 * version and when, newest first, with the live one marked. While a version is live, any other can be
 * made live again (`rollbackWorkflow`) and the live one can reconnect its triggers (a roll back to
 * itself); see `LiveVersion.tsx`. The draft is untouched either way.
 *
 * Any version can also be moved to the current release (`migrateWorkflowGeneration`,
 * OpenAgenticFramework#35) by a role with the publish action: a new version is made from it and
 * becomes live, and it keeps running unchanged.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { useMemberNames } from "../m06/catalogue";
import { LiveBadge, LiveVersionAction } from "../shared/LiveVersion";
import { MigrateVersionAction } from "../shared/MigrateVersionAction";
import type { MigrateOutcome } from "../shared/MigrateGeneration";
import { PagerControls, usePager } from "../shared/Pager";
import { WORKFLOW_PUBLISH, workflowKey, workflowVersionsKey, type Workflow } from "./workflows";

const VERSIONS_PAGE = 25;

export function WorkflowVersions({ workflow }: { workflow: Pick<Workflow, "id" | "state" | "published_version"> }) {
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
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}/versions", {
        params: { path: { workflow_id: workflow.id }, query: { limit: VERSIONS_PAGE, cursor: pager.cursor } },
      });
      if (!data) throw error;
      return data;
    },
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
  const afterMigrate = () => {
    void queryClient.invalidateQueries({ queryKey: workflowVersionsKey(workflow.id) });
    void queryClient.invalidateQueries({ queryKey: workflowKey(workflow.id) });
    void queryClient.invalidateQueries({ queryKey: ["workflows"] });
  };
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const items = versions.data?.items;

  return (
    <section aria-labelledby={`${id}-versions`} className="grid gap-3 rounded-lg border border-border bg-surface p-4" data-testid="workflow-versions">
      <h2 id={`${id}-versions`} className="text-base font-semibold">
        {t("versions.title")}
      </h2>
      {versions.isError && <ApiErrorMessage error={asErrorBody(versions.error)} />}
      {items && items.length === 0 && <p className="text-sm text-fg-muted">{t("versions.none")}</p>}
      {items && items.length > 0 && (
        <Table aria-label={t("versions.title")}>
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
                <TableCell>
                  <span className="inline-flex flex-wrap items-center gap-2">
                    {t("versions.version_n", { version: row.version })}
                    {row.version === live && <LiveBadge />}
                  </span>
                </TableCell>
                <TableCell>{names.data?.get(row.published_by) ?? t("versions.a_member")}</TableCell>
                <TableCell>
                  <time dateTime={row.published_at}>{date.format(new Date(row.published_at))}</time>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-start gap-2">
                    {mayRollBack && <LiveVersionAction version={row.version} isLive={row.version === live} rollback={rollback} />}
                    {mayPublish && <MigrateVersionAction version={row.version} migrate={(reason) => migrate(row.version, reason)} onClosed={afterMigrate} />}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <PagerControls pager={pager} nextCursor={versions.data?.next_cursor} busy={versions.isFetching} />
    </section>
  );
}
