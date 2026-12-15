// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Versions** (M06: every publish creates an immutable version): who published which version and
 * when, newest first, and any one of them opened as the definition a run of it executes.
 *
 * The definition is `getAgentVersion`'s `FrozenAgent`, the same document the orchestrator reads, so
 * what is shown is what runs. The non-technical view summarises it; the full document is one click
 * away (and open to the technical view by the same click).
 *
 * **The live version is marked** (OpenAgenticFramework#597), and while one is live the others can be
 * made live again (`rollbackAgent`) and the live one can reconnect its entry points (a roll back to
 * itself); see `LiveVersion.tsx`.
 *
 * **Any version can be moved to the current release** (OpenAgenticFramework#35,
 * `migrateAgentGeneration`) by a role with `agent.publish`: a new version is made from it and becomes
 * live, and it keeps running unchanged. The dialog only asks; the move is followed above the list
 * (`MigrationProgress`, oaf-ui#126): the tests on the new version, one line per test with its state
 * and its run, and the reason to go ahead when some fail. The open version shows the release
 * generation its definition was frozen against, when it has one.
 *
 * Loaded with the tab, not the first page (`check:bundle-size`).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DetailOnDemand } from "../../ds/patterns/DetailOnDemand";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { useT } from "../../i18n";
import { LiveBadge, LiveVersionAction } from "../shared/LiveVersion";
import { MigrateVersionAction, shortGeneration } from "../shared/MigrateVersionAction";
import type { MigrateOutcome } from "../shared/migrationOutcome";
import { MigrationProgress } from "../shared/MigrationProgress";
import type { MigrationTestLine } from "../shared/migrationStore";
import { PagerControls, usePager } from "../shared/Pager";
import type { Agent } from "./agents";
import { useAgentVersion } from "./agentVersion";
import { versionsKey } from "./profile";

const VERSIONS_PAGE = 25;

/** M06's action behind `publishAgent` and `rollbackAgent`, as `listRoles` names it. */
export const AGENT_PUBLISH = "agent.publish";

export default function VersionsPanel({
  agent,
  memberNames,
  onLiveChanged,
}: {
  agent: Pick<Agent, "id" | "state" | "current_version">;
  memberNames?: ReadonlyMap<string, string>;
  /** After a roll back: read the agent again (its live version and ETag moved). */
  onLiveChanged?(): Promise<void>;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const agentId = agent.id;
  const live = agent.state === "published" ? (agent.current_version ?? null) : null;
  const mayPublish = useMyActions().has(AGENT_PUBLISH);
  const mayRollBack = mayPublish && live !== null;
  const rollback = async (version: number) => {
    const { data, error } = await client.POST("/v1/agents/{agent_id}/rollback", { params: { path: { agent_id: agentId } }, body: { version } });
    if (!data) return asErrorBody(error);
    void queryClient.invalidateQueries({ queryKey: ["agents"] });
    await onLiveChanged?.();
    return null;
  };
  /** The agent's test names, read when a move to the current release is asked or followed. */
  const testNames = async (): Promise<ReadonlyMap<string, string>> => {
    const { data, error } = await client.GET("/v1/agents/{agent_id}/tests", { params: { path: { agent_id: agentId }, query: { limit: 200 } } });
    if (!data) throw error;
    return new Map(data.items.map((test) => [test.id, test.name]));
  };
  /** Which test snapshot each run executed, by run id: a run never changes it, so it is read once. */
  const runSnapshots = useRef(new Map<string, string | null>());
  /**
   * Each test's outcome on the move's candidate. An agent's results do not name their snapshot, so a
   * result is the candidate's when its run executed `snapshotId` (`getRun`'s `test_snapshot_id`);
   * results come newest first, and a test's first such result is its current one. A result whose run
   * has not started yet is left to the service's own answer.
   */
  const migrationResults = async (snapshotId: string): Promise<ReadonlyMap<string, MigrationTestLine>> => {
    const { data, error } = await client.GET("/v1/agents/{agent_id}/tests/results", { params: { path: { agent_id: agentId }, query: { limit: 200 } } });
    if (!data) throw error;
    const lines = new Map<string, MigrationTestLine>();
    for (const result of data.items) {
      if (lines.has(result.test_id) || result.run_id === null) continue;
      let snapshot = runSnapshots.current.get(result.run_id);
      if (snapshot === undefined) {
        const run = await client.GET("/v1/runs/{run_id}", { params: { path: { run_id: result.run_id } } });
        if (!run.data) continue;
        snapshot = run.data.definition.test_snapshot_id ?? null;
        runSnapshots.current.set(result.run_id, snapshot);
      }
      if (snapshot !== snapshotId) continue;
      lines.set(result.test_id, { state: result.status === "pending" ? "working" : result.status, runId: result.run_id });
    }
    return lines;
  };
  /** `migrateAgentGeneration` with the agent's ETag as it is now, as publish sends it. */
  const migrate = async (version: number, reason: string | null): Promise<MigrateOutcome> => {
    const at = { params: { path: { agent_id: agentId } } };
    const fresh = await client.GET("/v1/agents/{agent_id}", at);
    if (!fresh.data) return { refused: asErrorBody(fresh.error) };
    const { data, error } = await client.POST("/v1/agents/{agent_id}/versions/{version}/migrate", {
      params: { path: { agent_id: agentId, version }, header: { "if-match": fresh.response.headers.get("etag") ?? "" } },
      body: reason === null ? {} : { override_failing_tests: { reason } },
    });
    if (!data) return { refused: asErrorBody(error) };
    return { version: data.version };
  };
  const afterMigrate = () => {
    void queryClient.invalidateQueries({ queryKey: versionsKey(agentId) });
    void queryClient.invalidateQueries({ queryKey: ["agents"] });
    void onLiveChanged?.();
  };
  const pager = usePager(agentId);
  const [open, setOpen] = useState<number | null>(null);
  const versions = useQuery({
    queryKey: [...versionsKey(agentId), pager.cursor],
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/agents/{agent_id}/versions", {
        params: { path: { agent_id: agentId }, query: { limit: VERSIONS_PAGE, cursor: pager.cursor } },
      });
      if (!data) throw error;
      return data;
    },
  });
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const items = versions.data?.items;

  return (
    <div className="grid gap-4">
      <MigrationProgress target={`agent:${agentId}`} testNames={testNames} results={migrationResults} />
      {versions.isError && <ApiErrorMessage error={asErrorBody(versions.error)} />}
      {items && items.length === 0 && <p className="text-sm text-fg-muted">{t("agents.profile.no_versions")}</p>}
      {items && items.length > 0 && (
        <Table stack aria-label={t("agents.profile.versions")}>
          <TableHeader>
            <TableRow>
              <TableHead>{t("agents.profile.version")}</TableHead>
              <TableHead>{t("agents.profile.published_by")}</TableHead>
              <TableHead>{t("agents.profile.published_at")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("agents.profile.open_version")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((row) => (
              <TableRow key={row.version}>
                <TableCell slot="title">
                  <span className="inline-flex flex-wrap items-center gap-2">
                    {t("agents.profile.version_n", { version: row.version })}
                    {row.version === live && <LiveBadge />}
                  </span>
                </TableCell>
                <TableCell label={t("agents.profile.published_by")}>{memberNames?.get(row.created_by) ?? t("agents.profile.a_member")}</TableCell>
                <TableCell label={t("agents.profile.published_at")}>
                  <time dateTime={row.created_at}>{date.format(new Date(row.created_at))}</time>
                </TableCell>
                <TableCell slot="actions">
                  <div className="flex flex-wrap items-start gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-expanded={open === row.version}
                      onClick={() => setOpen(open === row.version ? null : row.version)}
                    >
                      {open === row.version
                        ? t("agents.profile.close_version", { version: row.version })
                        : t("agents.profile.view_version", { version: row.version })}
                    </Button>
                    {mayRollBack && <LiveVersionAction version={row.version} isLive={row.version === live} rollback={rollback} />}
                    {mayPublish && (
                      <MigrateVersionAction
                        target={`agent:${agentId}`}
                        version={row.version}
                        migrate={(reason) => migrate(row.version, reason)}
                        testNames={testNames}
                        onMade={afterMigrate}
                      />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <PagerControls pager={pager} nextCursor={versions.data?.next_cursor} busy={versions.isFetching} />
      {open !== null && <VersionDetail agentId={agentId} version={open} />}
    </div>
  );
}

function VersionDetail({ agentId, version }: { agentId: string; version: number }) {
  const t = useT();
  const detail = useAgentVersion(agentId, version);
  if (detail.isError) return <ApiErrorMessage error={asErrorBody(detail.error)} />;
  if (!detail.data) return <p className="text-sm text-fg-muted">{t("shell.loading")}</p>;
  const d = detail.data.definition;
  const generation = d.release_generation ?? null;
  return (
    <section aria-label={t("agents.profile.version_n", { version })} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <DetailOnDemand
        summary={
          <dl className={DETAILS_CLASS}>
            <div className={DETAILS_ROW_CLASS}>
              <dt className="text-fg-muted">{t("agents.profile.name")}</dt>
              <dd>{d.configuration.name}</dd>
            </div>
            <div className={DETAILS_ROW_CLASS}>
              <dt className="text-fg-muted">{t("agents.profile.model")}</dt>
              <dd className="font-mono text-xs">{d.model.model.model_name}</dd>
            </div>
            <div className={DETAILS_ROW_CLASS}>
              <dt className="text-fg-muted">{t("agents.profile.tools")}</dt>
              <dd>{d.tools.length === 0 ? t("agents.profile.none") : d.tools.map((tool) => tool.pin.tool_id).join(", ")}</dd>
            </div>
            {generation && (
              <div className={DETAILS_ROW_CLASS}>
                <dt className="text-fg-muted">{t("versions.generation")}</dt>
                <dd className="font-mono text-xs" title={generation}>
                  {shortGeneration(generation)}
                </dd>
              </div>
            )}
          </dl>
        }
        raw={d}
      />
    </section>
  );
}
