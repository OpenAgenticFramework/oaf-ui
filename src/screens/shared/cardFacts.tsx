// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What an agent's or a workflow's card says about it** (oaf-ui#104): who made it and how its last run went,
 * the same way on both lists. Each card shows Created by, Last run and Last changed, in that order, with the
 * same words (`card_facts.*`, loaded with the lists, not with the first page).
 *
 * **Created by** (`useCreatorName`) is the row's `created_by`, named from the workspace's member list
 * (`useMemberNames`): the signed-in person reads "You", and a role that may not list members, or somebody no
 * longer in it, reads "A member". A row without `created_by` (an older service) has no author line at all.
 *
 * **Last run** (`LastRun`) is the newest run of the agent or the workflow (`listRuns?agent_id=` or
 * `?workflow_id=`, `limit=1`), test runs included, as the Runs tab counts them: its status in the run's own
 * words and when it started. The list rows do not carry it, so each card reads it once and the read is kept
 * (`LAST_RUN_STALE_MS`): one small cached read a card, never more. A refused or failed read shows nothing
 * rather than an error per card.
 *
 * The date opens that run with a mouse (the user's choice, 2026-12-31): a pointer shortcut above the card's stretched
 * link, like an agent's Run, so the card stays one control and one Tab stop (oaf-ui#334). It is out of the Tab order
 * and the accessibility tree; the same date is said once more as text for a screen reader, and by keyboard the run
 * is a step away on the agent's or the workflow's page. Mouse only (`FINE_POINTER_QUERY`): on a touch screen, or any
 * pointer without hover, the date is plain text, so a tap anywhere on the card opens the card, never a 20 px target
 * inside it (review of oaf-ui#433; `accessibility.md`: 44 pt default, 28 pt least, and spacing between controls).
 */
import { useQuery } from "@tanstack/react-query";
import { notFoundYet, readPage } from "../../api/paging";
import { useApi, useMe } from "../../api/react";
import { Skeleton } from "../../ds/patterns/Loading";
import { useMediaQuery } from "../../ds/theme";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/cardFacts.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { Link } from "../../shell/router";
import { useMemberNames } from "../m06/catalogue";
import { RunStatusCell } from "../m09/conversationRun";

addCatalogue(words);
addCatalogue(agentsScreenWords);
addCatalogue(runsScreenWords);

/** A mouse or trackpad: the one pointer the date's shortcut is for. A touch screen or a pen without hover gets text. */
export const FINE_POINTER_QUERY = "(hover: hover) and (pointer: fine)";

/** How long a card's last run is kept before it is read again. */
export const LAST_RUN_STALE_MS = 30_000;

/** Whose last run a card shows. */
export type LastRunOf = { agentId: string } | { workflowId: string };

/** The newest run's key: under `["runs"]`, so whatever reads the runs again reads this again too. */
export const lastRunKey = (of: LastRunOf) => ["runs", { ...of, last: true }] as const;

/** `created_by`, read loosely: a service older than oaf-api#125 lists agent rows without it. */
export function listedCreator(row: { created_by?: unknown }): string | undefined {
  return typeof row.created_by === "string" ? row.created_by : undefined;
}

/**
 * Names a row's creator: "You", the member's name, or "A member". The member list is read only while
 * `enabled` (a page with rows), once and cached, as everywhere else that names a person.
 */
export function useCreatorName(enabled: boolean): (creator: string | undefined) => string | undefined {
  const t = useT();
  const me = useMe();
  const names = useMemberNames(enabled);
  return (creator) =>
    creator === undefined ? undefined : creator === me.user_id ? t("agents.list.author_you") : (names.data?.get(creator) ?? t("agents.profile.a_member"));
}

/** One card's last run: its status and when it started, the date a pointer shortcut to the run. */
export function LastRun({ of, date }: { of: LastRunOf; date: Intl.DateTimeFormat }) {
  const t = useT();
  const client = useApi();
  const mouse = useMediaQuery(FINE_POINTER_QUERY);
  const filter = "agentId" in of ? { agent_id: of.agentId } : { workflow_id: of.workflowId };
  const last = useQuery({
    queryKey: lastRunKey(of),
    staleTime: LAST_RUN_STALE_MS,
    retry: false,
    // An empty page with more after it is read on from (`readPage`); past the bound it is not "No runs"
    // either: the runs may go on, and the card says so.
    queryFn: async (query) => {
      const page = await readPage(
        async (cursor, signal) => {
          const { data, error } = await client.GET("/v1/runs", { params: { query: { ...filter, limit: 1, cursor } }, signal });
          if (!data) throw error;
          return data;
        },
        undefined,
        { query },
      );
      return { run: page.items[0] ?? null, notFoundYet: notFoundYet(page) };
    },
  });
  if (last.isError) return null;
  // Still being read: a short placeholder for the eye, and the words for assistive technology.
  if (last.isPending)
    return (
      <span className="inline-flex items-center" data-testid="last-run-loading">
        <Skeleton className="h-4 w-24" />
        <span className="sr-only">{t("ds.loading.generic")}</span>
      </span>
    );
  const { run } = last.data;
  if (!run) return <span className="text-fg-muted">{t(last.data.notFoundYet ? "card_facts.not_found_yet" : "card_facts.no_runs")}</span>;
  const when = run.started_at ? <time dateTime={run.started_at}>{date.format(new Date(run.started_at))}</time> : t("runs.list.not_started");
  // Touch, or no hover: the date is text, and the whole card is the one target.
  if (!mouse)
    return (
      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
        <RunStatusCell run={run} />
        <span className="text-fg-muted">{when}</span>
      </span>
    );
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <RunStatusCell run={run} />
      {/* Above the card's stretched link (`relative z-10`), out of the Tab order and the accessibility tree:
          the card stays one control. The same words follow for a screen reader. */}
      <Link
        href={`/runs/${encodeURIComponent(run.id)}`}
        tabIndex={-1}
        aria-hidden
        data-testid="last-run-link"
        className="relative z-10 text-accent underline underline-offset-4 hover:text-accent-hover"
      >
        {when}
      </Link>
      <span className="sr-only">{when}</span>
    </span>
  );
}
