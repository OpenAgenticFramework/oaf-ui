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
 * **A version's candidate says where its tests stand** (oaf-ui#138): `listAgentVersions` gives each
 * row its newest migration candidate, so the row says it whether or not the move is followed on this
 * screen (after a reload too), and the move polls that read-only status rather than asking again.
 *
 * Loaded with the tab, not the first page (`check:bundle-size`).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { listIsEmpty, readPage, walkPages } from "../../api/paging";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Loading } from "../../ds/patterns/Loading";
import { DetailOnDemand } from "../../ds/patterns/DetailOnDemand";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { LiveBadge, LiveVersionAction } from "../shared/LiveVersion";
import { isOnCurrentRelease, MigrateVersionAction, MoveToCurrentHint, OnCurrentRelease, shortGeneration } from "../shared/MigrateVersionAction";
import type { MigrateOutcome } from "../shared/migrationOutcome";
import { MigrationCandidateLine } from "../shared/MigrationCandidateLine";
import { MigrationProgress } from "../shared/MigrationProgress";
import { useMigration, type CandidateStatus, type MigrationTestLine } from "../shared/migrationStore";
import { NothingHereYet, PagerControls, usePager } from "../shared/Pager";
import type { Agent } from "./agents";
import { useAgentVersion } from "./agentVersion";
import { agentAllowed } from "./allowedActions";
import { versionsKey } from "./profile";

addCatalogue(agentsScreenWords);

const VERSIONS_PAGE = 25;

/** M06's action behind `publishAgent` and `rollbackAgent`, as `listRoles` names it. */
export const AGENT_PUBLISH = "agent.publish";

export default function VersionsPanel({
  agent,
  memberNames,
  onLiveChanged,
}: {
  agent: Pick<Agent, "id" | "state" | "current_version" | "allowed_actions">;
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
  // `getAgent`'s answer for this agent (oaf-api#160), the role's otherwise.
  const mayPublish = agentAllowed(agent, useMyActions()).publish;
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
    // Every page: a test past a short or empty first page still has its name.
    const tests = await walkPages(async (cursor) => {
      const { data, error } = await client.GET("/v1/agents/{agent_id}/tests", { params: { path: { agent_id: agentId }, query: { limit: 200, cursor } } });
      if (!data) throw error;
      return data;
    });
    return new Map(tests.map((test) => [test.id, test.name]));
  };
  /**
   * Each test's outcome on the move's candidate: the results kept to its snapshot (`snapshot_id`,
   * oaf-ui#138), newest first, so a test's first one is its current one.
   */
  const migrationResults = async (snapshotId: string): Promise<ReadonlyMap<string, MigrationTestLine>> => {
    // Every page of the snapshot's results: a short or empty first page does not leave a test without its outcome.
    const results = await walkPages(async (cursor) => {
      const { data, error } = await client.GET("/v1/agents/{agent_id}/tests/results", {
        params: { path: { agent_id: agentId }, query: { snapshot_id: snapshotId, limit: 200, cursor } },
      });
      if (!data) throw error;
      return data;
    });
    const lines = new Map<string, MigrationTestLine>();
    for (const result of results) {
      if (lines.has(result.test_id)) continue;
      lines.set(result.test_id, { state: result.status === "pending" ? "working" : result.status, runId: result.run_id });
    }
    return lines;
  };
  /**
   * The status of the candidate frozen from `version`, as `listAgentVersions` reads it: what the move
   * polls while its tests run, instead of asking to move again (`migrationStore.ts`). The version is
   * looked for page by page, newest first; one not found has no candidate.
   */
  const candidateStatus = (version: number) => async (): Promise<CandidateStatus | null> => {
    const rows = await walkPages(async (cursor) => {
      const { data, error } = await client.GET("/v1/agents/{agent_id}/versions", { params: { path: { agent_id: agentId }, query: { limit: 200, cursor } } });
      if (!data) throw error;
      // Stop at the page that has it: nothing past it is needed.
      return data.items.some((row) => row.version === version) ? { items: data.items, next_cursor: null } : data;
    });
    return rows.find((row) => row.version === version)?.migration_candidate?.status ?? null;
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
    queryFn: (query) =>
      readPage(async (cursor, signal) => {
        const { data, error } = await client.GET("/v1/agents/{agent_id}/versions", {
          signal,
          params: { path: { agent_id: agentId }, query: { limit: VERSIONS_PAGE, cursor } },
        });
        if (!data) throw error;
        return data;
      }, pager.cursor, { query }),
  });
  // Each answer the move reads is a reason to read the rows' candidate status again.
  const moving = useMigration(`agent:${agentId}`);
  const reads = moving?.reads ?? 0;
  useEffect(() => {
    if (reads > 0) void queryClient.invalidateQueries({ queryKey: versionsKey(agentId) });
  }, [reads, agentId, queryClient]);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const items = versions.data?.items;

  return (
    <div className="grid gap-4">
      <MigrationProgress target={`agent:${agentId}`} testNames={testNames} results={migrationResults} />
      {versions.isError && <ApiErrorMessage error={asErrorBody(versions.error)} />}
      {items && items.length === 0 && (versions.data && listIsEmpty(versions.data) ? <p className="text-sm text-fg-muted">{t("agents.profile.no_versions")}</p> : <NothingHereYet />)}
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
                  <span className="grid gap-1">
                    <span className="inline-flex flex-wrap items-center gap-2">
                      {t("agents.profile.version_n", { version: row.version })}
                      {row.version === live && <LiveBadge />}
                      <OnCurrentRelease releaseGeneration={row.release_generation} currentGeneration={versions.data?.current_release_generation} />
                    </span>
                    {/* A space, so the row reads "Version 1, 1 test failed…" and not "Version 11 test…". */}
                    {row.migration_candidate && (
                      <>
                        {" "}
                        <MigrationCandidateLine candidate={row.migration_candidate} />
                      </>
                    )}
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
                        releaseGeneration={row.release_generation}
                        currentGeneration={versions.data?.current_release_generation}
                        migrate={(reason) => migrate(row.version, reason)}
                        testNames={testNames}
                        status={candidateStatus(row.version)}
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
      {items && mayPublish && items.some((row) => !isOnCurrentRelease(row.release_generation, versions.data?.current_release_generation)) && (
        <MoveToCurrentHint target={`agent:${agentId}`} />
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
  if (!detail.data) return <Loading onRetry={() => void detail.refetch()} />;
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
