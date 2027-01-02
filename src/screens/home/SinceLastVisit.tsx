// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Since your last visit** (Home v2, the approved mockup): calm and secondary to the start.
 * One list in three groups, Needs you, Runs (a failure first, then the rest) and Drafts, at most
 * `ROW_CAP` rows, then "See all". What is counted and how is in `sinceData.ts` (the user's eight answers).
 *
 * - **The one solid status is on the Needs you group's title**, with the count; a row carries only a small
 *   icon in its status colour, and the words always say the status (TOKENS.md rule 4).
 * - **Nothing new** is a calm line and a link to past runs, not an empty box.
 * - **"See runs since 11:29 AM" opens Runs since the last visit** (`/runs?since=`, `runsSince.ts`), where it is
 *   the Started filter and can be removed. The link names the moment and carries no number: Runs also lists test
 *   runs and a workflow's step runs, which Home does not count, so a count would not match the rows. It shows
 *   when a run Home counts (`countedRuns`) that the person may open is since; otherwise it is "See all runs".
 * - A read that fails or is refused leaves its group out; when every read fails one quiet line says so.
 *   The rest of Home stays usable.
 */
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, CircleCheck, CircleDashed, CircleX, Hand } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ApiClient } from "../../api/client";
import { useApi, useMe, useMyActions } from "../../api/react";
import type { Run, RunSummary } from "../../api/runs";
import type { components } from "../../api/schema";
import { AgentAvatarById, AgentRobotAvatar } from "../../ds/avatar";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import homeWords from "../../i18n/lazy/home.json";
import { Link } from "../../shell/router";
import { useSubject } from "../m09/approvalSubject";
import type { PendingAction } from "../m09/PendingActionShared";
import { readableName, readablePicture, readableSeed, useReadable, mayOpen, type Readable } from "../m09/readable";
import { runsSincePath, sinceLinkWords } from "../m09/runsSince";
import { AGENT_RUN } from "../m06/profile";
import { AGENT_EDIT, ASSISTANT_READ, BUILDS_KEY, BUILD_WORKFLOW_PATH, agentBuilderPath } from "../m15/assistant";
import { COUNT_CAP, atLeastText, capRows, countText, countedRuns, groupRuns, startVisit, type RowGroup, type RunGroup } from "./sinceData";

addCatalogue(runsScreenWords);
addCatalogue(homeWords);

type Build = components["schemas"]["AssistantBuild"];
type AgentSummary = components["schemas"]["AgentSummary"];

/** A capped read: what was read, and whether more were left (answer 1: "200+"). */
interface Capped<T> {
  items: T[];
  capped: boolean;
}

/** Pages read for one capped list at most: a page may come back short when the service filters after paging. */
const CAPPED_PAGES = 10;

/** Reads a cursor-paged list up to `COUNT_CAP` items. */
export async function readCapped<T>(page: (cursor: string | undefined) => Promise<{ items: T[]; next_cursor?: string | null }>): Promise<Capped<T>> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let n = 0; n < CAPPED_PAGES; n += 1) {
    const data = await page(cursor);
    items.push(...data.items);
    cursor = data.next_cursor ?? undefined;
    if (items.length >= COUNT_CAP) return { items: items.slice(0, COUNT_CAP), capped: items.length > COUNT_CAP || cursor !== undefined };
    if (cursor === undefined) return { items, capped: false };
  }
  return { items, capped: true };
}

async function runsSince(client: ApiClient, since: string, kind: "agent" | "workflow"): Promise<Capped<RunSummary>> {
  return readCapped(async (cursor) => {
    const { data, error } = await client.GET("/v1/runs", { params: { query: { started_after: since, definition_kind: kind, limit: COUNT_CAP, cursor } } });
    if (!data) throw error;
    return data;
  });
}

/** Local storage, or nothing where the browser refuses it. */
function storage(which: "localStorage" | "sessionStorage"): Storage | undefined {
  try {
    return window[which];
  } catch {
    return undefined;
  }
}

/** A time in the reader's language: the time alone today, else the date and the time. */
export function useWhen(): (at: string | null) => string {
  const { i18n } = useTranslation();
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });
  const full = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  return (at) => {
    if (!at) return "";
    const date = new Date(at);
    return date.toDateString() === new Date().toDateString() ? time.format(date) : full.format(date);
  };
}

type RowKind = "needs-you" | "failed" | "done" | "draft";

/** One row as drawn: a status icon, its line, a quiet meta line, and one action. */
export interface HomeRow {
  key: string;
  group: RowGroup;
  kind: RowKind;
  text: ReactNode;
  meta: string;
  action: { label: string; srLabel: string; href: string };
  /** A second action before it: "Run again" on an agent's runs row, for a role that may run it. */
  also?: { label: string; srLabel: string; href: string };
  /**
   * The agent the row names, for its avatar before the words (TOKENS.md "Agent avatars"). `pictureFileId`
   * absent: not known here, so the avatar finds it and the robot's seed in the agent directory.
   */
  agent?: { id: string; robotSeed?: string | null; pictureFileId?: string | null; pending?: boolean };
}

/** A row before the cap: a Needs you item (named by its own reads) or a drawn row. */
interface Item {
  group: RowGroup;
  key: string;
  action?: PendingAction;
  row?: HomeRow;
}

const ICON: Record<RowKind, { icon: typeof Hand; className: string }> = {
  "needs-you": { icon: Hand, className: "text-needs-you" },
  failed: { icon: CircleX, className: "text-status-failed" },
  done: { icon: CircleCheck, className: "text-success" },
  draft: { icon: CircleDashed, className: "text-fg-muted" },
};

/** "See runs since 11:29 AM" (es: "desde las 11:29", "desde la 1:05", "desde el 26 dic 2026, 11:29"). */
function seeRunsSince(t: ReturnType<typeof useT>, since: string, language: string): string {
  const { kind, when } = sinceLinkWords(since, language);
  if (kind === "date") return t("home.since.see_runs_since_date", { when });
  return kind === "time_one" ? t("home.since.see_runs_since_time_one", { when }) : t("home.since.see_runs_since_time", { when });
}

export function SinceLastVisit({ mayBuild }: { mayBuild: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const me = useMe();
  const actions = useMyActions();
  const when = useWhen();
  const [visit] = useState(() => startVisit(me.user_id, Date.now(), storage("localStorage"), storage("sessionStorage")));
  const readable = useReadable();

  const needs = useQuery({
    queryKey: ["home", "needs-you"],
    staleTime: 30_000,
    retry: false,
    queryFn: () =>
      readCapped<PendingAction>(async (cursor) => {
        const { data, error } = await client.GET("/v1/pending-actions", { params: { query: { status: "open", limit: COUNT_CAP, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
  const runs = useQuery({
    queryKey: ["home", "runs-since", visit.since],
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const [agents, workflows] = await Promise.all([runsSince(client, visit.since, "agent"), runsSince(client, visit.since, "workflow")]);
      return { items: [...agents.items, ...workflows.items], capped: agents.capped || workflows.capped };
    },
  });
  // Drafts are for people who may build (the mockup's no-permission state has none).
  const mayReadBuilds = mayBuild && actions.has(ASSISTANT_READ);
  const mayReadAgentDrafts = mayBuild && actions.has(AGENT_EDIT);
  const builds = useQuery({
    queryKey: BUILDS_KEY,
    enabled: mayReadBuilds,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<Build[]> => {
      const { data, error } = await client.GET("/v1/assistant/builds");
      if (!data) throw error;
      return data.items;
    },
  });
  const agentDrafts = useQuery({
    queryKey: ["home", "my-agent-drafts"],
    enabled: mayReadAgentDrafts,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<AgentSummary[]> => {
      const { data, error } = await client.GET("/v1/agents", { params: { query: { state: "draft", created_by: "me", limit: COUNT_CAP } } });
      if (!data) throw error;
      return data.items as AgentSummary[];
    },
  });

  const reads = [needs, runs, ...(mayReadBuilds ? [builds] : []), ...(mayReadAgentDrafts ? [agentDrafts] : [])];
  const loading = reads.some((r) => r.isPending) || readable === undefined;
  const allFailed = reads.every((r) => r.isError);

  const kindWord = (kind: string) => t(kind === "workflow" ? "home.start.kind_workflow" : "home.start.kind_agent");
  const groups = runs.data ? groupRuns(runs.data.items).filter((g) => mayOpen(readable, g) !== false) : [];
  const canRun = actions.has(AGENT_RUN);
  const runRows: HomeRow[] = groups.map((g) => runRow(g, readable, t, when, kindWord, canRun));
  const draftRows: HomeRow[] = draftRowsOf(builds.data ?? [], agentDrafts.data ?? [], t, when, kindWord);
  const needsItems = needs.data?.items ?? [];
  const rowCount = needsItems.length + runRows.length + draftRows.length;
  const items: Item[] = [...needsItems.map((action) => ({ group: "needs" as const, key: action.id, action })), ...[...runRows, ...draftRows].map((row) => ({ group: row.group, key: row.key, row }))];
  const { shown, total } = capRows(items);
  // Whether a run Home counts (and the person may open) is since the last visit. The link names the moment,
  // not a number: Runs also lists test runs and a workflow's step runs, so a count would not match its rows.
  const hasSinceRuns = runs.data ? countedRuns(runs.data.items).some((run) => mayOpen(readable, run.definition) !== false) : false;
  const shownNeeds = shown.flatMap((i) => (i.action ? [i.action] : []));
  const shownRuns = shown.flatMap((i) => (i.row?.group === "runs" ? [i.row] : []));
  const shownDrafts = shown.flatMap((i) => (i.row?.group === "drafts" ? [i.row] : []));

  return (
    <section aria-labelledby="home-since-title" className="home-since oaf-plate" data-testid="home-since">
      <div className="grid gap-stack-xs">
        <h2 id="home-since-title" className="text-title font-semibold text-fg">
          {t("home.since.title")}
        </h2>
        <p className="text-ui text-fg-muted" data-testid="home-since-when">
          {visit.stored ? when(visit.since) : t("home.since.last_day")}
        </p>
      </div>
      {loading ? (
        <Loading quiet />
      ) : allFailed ? (
        <p className="text-ui text-fg-muted">{t("home.since.unreadable")}</p>
      ) : rowCount === 0 ? (
        <div className="home-calm" data-testid="home-calm">
          <p className="text-body text-fg">{t("home.since.calm_title")}</p>
          <p className="text-ui text-fg-muted">{t("home.since.calm_body")}</p>
          <Link href="/runs" className="home-link hit-target text-ui">
            {t("home.since.past_runs")}
            <ChevronRight aria-hidden className="size-icon-sm" />
          </Link>
        </div>
      ) : (
        <>
          {shownNeeds.length > 0 && (
            <div className="home-group" data-group="needs">
              <h3 id="home-group-needs" className="home-group__title text-ui font-medium text-fg-muted">
                <span className="home-needs text-caption font-medium">
                  <Hand aria-hidden className="size-icon-sm" />
                  {t("ds.needs_you")}
                </span>
                <span data-testid="home-needs-count">{countText(needsItems.length, needs.data?.capped ?? false)}</span>
              </h3>
              <ul aria-labelledby="home-group-needs" className="home-rows">
                {shownNeeds.map((action) => (
                  <NeedsRow key={action.id} action={action} readable={readable} kindWord={kindWord} />
                ))}
              </ul>
            </div>
          )}
          {shownRuns.length > 0 && (
            <div className="home-group" data-group="runs">
              <h3 id="home-group-runs" className="home-group__title text-ui font-medium text-fg-muted">
                <span>{t("home.since.runs")}</span>
                {runs.data?.capped && <span data-testid="home-runs-capped">{atLeastText(countedRuns(runs.data.items).length)}</span>}
              </h3>
              <ul aria-labelledby="home-group-runs" className="home-rows">
                {shownRuns.map((row) => (
                  <Row key={row.key} row={row} />
                ))}
              </ul>
              {/* The cap cut the newest runs short, so a row's count is what was read, not always all of it. */}
              {runs.data?.capped && (
                <p className="text-caption text-fg-muted" data-testid="home-runs-partial">
                  {t("home.since.runs_partial")}
                </p>
              )}
            </div>
          )}
          {shownDrafts.length > 0 && (
            <div className="home-group" data-group="drafts">
              <h3 id="home-group-drafts" className="home-group__title text-ui font-medium text-fg-muted">
                {t("home.since.drafts")}
              </h3>
              <ul aria-labelledby="home-group-drafts" className="home-rows">
                {shownDrafts.map((row) => (
                  <Row key={row.key} row={row} />
                ))}
              </ul>
            </div>
          )}
          <div className="home-foot">
            <Link href={hasSinceRuns ? runsSincePath(visit.since) : "/runs"} className="home-link hit-target text-ui" data-testid="home-see-all">
              {hasSinceRuns ? seeRunsSince(t, visit.since, i18n.language) : t("home.since.see_all_runs")}
              <ChevronRight aria-hidden className="size-icon-sm" />
            </Link>
            {total > shown.length && <p className="text-caption text-fg-muted">{t("home.since.showing", { shown: shown.length, count: total })}</p>}
          </div>
        </>
      )}
    </section>
  );
}

function runRow(g: RunGroup, readable: Readable | null | undefined, t: ReturnType<typeof useT>, when: (at: string | null) => string, kindWord: (kind: string) => string, canRun = false): HomeRow {
  const name = readableName(readable, g) ?? t(`runs.list.untitled.${g.kind}`);
  const page = `/${g.kind === "agent" ? "agents" : "workflows"}/${encodeURIComponent(g.id)}?tab=runs`;
  const agent = g.kind === "agent" ? { id: g.id, robotSeed: readableSeed(readable, g.id) ?? null, pictureFileId: readablePicture(readable, g.id) ?? null, pending: readable === undefined } : undefined;
  // Run again (the user's ask, 2026-12-29): the agent's page on Chat, its message box focused, or its input form.
  const also = g.kind === "agent" && canRun
    ? { label: t("home.since.action.run_again"), srLabel: t("home.since.action.runs_sr", { name }), href: `/agents/${encodeURIComponent(g.id)}?tab=chat&start=run` }
    : undefined;
  if (g.failed > 0) {
    const text = g.total === 1 ? t("home.since.run.failed_one", { name }) : g.failed === g.total ? t("home.since.run.failed_all", { name, total: g.total }) : t("home.since.run.failed_some", { name, failed: g.failed, total: g.total });
    const one = g.failed === 1 && g.lastFailed;
    return {
      key: `${g.kind}:${g.id}`,
      group: "runs",
      kind: "failed",
      agent,
      also,
      text,
      meta: t("home.since.run.failed_at", { kind: kindWord(g.kind), when: when(g.lastFailed?.at ?? null) }),
      action: one
        ? { label: t("home.since.action.see_run"), srLabel: t("home.since.action.runs_sr", { name }), href: `/runs/${encodeURIComponent(g.lastFailed!.id)}` }
        : { label: t("home.since.action.see_runs"), srLabel: t("home.since.action.runs_sr", { name }), href: page },
    };
  }
  const text = g.total === 1 && g.done === 1 ? t("home.since.run.done_one", { name }) : g.done === g.total ? t("home.since.run.done_all", { name, total: g.total }) : t("home.since.run.done_some", { name, total: g.total, done: g.done });
  return {
    key: `${g.kind}:${g.id}`,
    group: "runs",
    kind: "done",
    agent,
    also,
    text,
    meta: t("home.since.run.last_at", { kind: kindWord(g.kind), when: when(g.lastAt) }),
    action: { label: t("home.since.action.see_runs"), srLabel: t("home.since.action.runs_sr", { name }), href: page },
  };
}

/**
 * The person's drafts (answer 7): their assistant builds, agents and workflows, and the agent drafts they
 * made by hand, newest first. An agent draft a build already holds is shown once, as the build, so Continue
 * goes back to the conversation that is building it.
 */
export function draftRowsOf(builds: readonly Build[], agentDrafts: readonly AgentSummary[], t: ReturnType<typeof useT>, when: (at: string | null) => string, kindWord: (kind: string) => string): HomeRow[] {
  const held = new Set(builds.flatMap((b) => (b.draft ? [`${b.draft.kind}:${b.draft.id}`] : [])));
  const rows: { at: string; row: HomeRow }[] = [];
  for (const build of builds) {
    const { conversation, draft } = build;
    const kind = conversation.mode === "build_workflow" ? "workflow" : "agent";
    const href = kind === "workflow" ? `${BUILD_WORKFLOW_PATH}/${encodeURIComponent(conversation.id)}` : agentBuilderPath(conversation.id);
    const name = draft?.name ?? "";
    const at = draft?.updated_at ?? conversation.created_at;
    rows.push({
      at,
      row: {
        key: `build:${conversation.id}`,
        group: "drafts",
        kind: "draft",
        agent: draft?.kind === "agent" ? { id: draft.id } : undefined,
        text: draft ? t("home.since.draft.row", { name }) : t("home.since.draft.waiting"),
        meta: t("home.since.draft.edited", { kind: kindWord(kind), when: when(at) }),
        action: { label: t("home.since.action.continue"), srLabel: draft ? t("home.since.action.continue_sr", { name }) : "", href },
      },
    });
  }
  for (const agent of agentDrafts) {
    if (held.has(`agent:${agent.id}`)) continue;
    rows.push({
      at: agent.updated_at,
      row: {
        key: `agent:${agent.id}`,
        group: "drafts",
        kind: "draft",
        agent: { id: agent.id, robotSeed: agent.avatar_seed ?? null, pictureFileId: agent.avatar_file_id ?? null },
        text: t("home.since.draft.row", { name: agent.name }),
        meta: t("home.since.draft.edited", { kind: kindWord("agent"), when: when(agent.updated_at) }),
        action: { label: t("home.since.action.continue"), srLabel: t("home.since.action.continue_sr", { name: agent.name }), href: `/agents/${encodeURIComponent(agent.id)}?tab=edit` },
      },
    });
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at)).map((r) => r.row);
}

function action(row: HomeRow) {
  return (
    <Link href={row.action.href} aria-label={row.action.srLabel ? `${row.action.label}${row.action.srLabel}` : undefined} className="home-link home-row__action hit-target text-ui">
      {row.action.label}
      <ChevronRight aria-hidden className="size-icon-sm" />
    </Link>
  );
}

function Row({ row }: { row: HomeRow }) {
  const { icon: Icon, className } = ICON[row.kind];
  return (
    // A stacked row is drawn at the 44 px target (`min-h-target`, TOKENS.md "Sizes"): a row of one line (a Needs you
    // item with no meta line) would otherwise put its action's region over the next row's.
    <li className="home-row min-h-target" data-kind={row.kind}>
      <Icon aria-hidden className={`home-row__icon size-icon-sm ${className}`} />
      <div className="home-row__text">
        <p className="text-ui text-fg">
          {row.agent &&
            (row.agent.pictureFileId === undefined ? (
              <AgentAvatarById agentId={row.agent.id} size={20} className="mr-inline-sm" />
            ) : (
              <AgentRobotAvatar agentId={row.agent.id} robotSeed={row.agent.robotSeed} pictureFileId={row.agent.pictureFileId} pending={row.agent.pending} size={20} className="mr-inline-sm" />
            ))}
          {row.text}
        </p>
        {row.meta && <p className="text-caption text-fg-muted">{row.meta}</p>}
      </div>
      {/* The name starts with the visible words (WCAG 2.5.3) and says which row: "Continue building Email replies". */}
      {row.also ? (
        <span className="home-row__actions">
          <Link href={row.also.href} aria-label={`${row.also.label}${row.also.srLabel}`} className="home-link hit-target text-ui" data-testid="home-run-again">
            {row.also.label}
          </Link>
          {action(row)}
        </span>
      ) : (
        action(row)
      )}
    </li>
  );
}

/** The run a Needs you item holds, read once and cached under the inbox's own key (`useHeldRun`). */
function useHeldRun(runId: string | null) {
  const client = useApi();
  return useQuery({
    queryKey: ["pending-action-run", runId ?? ""],
    enabled: runId !== null,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<Run> => {
      const { data, error } = await client.GET("/v1/runs/{run_id}", { params: { path: { run_id: runId! } } });
      if (!data) throw error;
      return data;
    },
  });
}

/** One open Needs you item: what is asked, by which agent or workflow (answer 4: one cached read of its run). */
function NeedsRow({ action, readable, kindWord }: { action: PendingAction; readable: Readable | null | undefined; kindWord: (kind: string) => string }) {
  const t = useT();
  const when = useWhen();
  const subject = useSubject(action);
  const run = useHeldRun(action.run_id ?? null);
  const definition = run.data?.definition;
  const name = definition ? readableName(readable, definition) : undefined;
  const kind = definition?.kind === "workflow" || definition?.kind === "agent" ? kindWord(definition.kind) : null;
  const meta = kind && action.deadline ? t("home.since.needs.meta_due", { kind, when: when(action.deadline) }) : (kind ?? (action.deadline ? when(action.deadline) : ""));
  return (
    <Row
      row={{
        key: action.id,
        group: "needs",
        kind: "needs-you",
        agent:
          definition?.kind === "agent"
            ? { id: definition.id, robotSeed: readableSeed(readable, definition.id) ?? null, pictureFileId: readablePicture(readable, definition.id) ?? null, pending: readable === undefined }
            : undefined,
        text: name ? t("home.since.needs.row", { name, subject }) : subject,
        meta,
        action: { label: t("home.since.action.open"), srLabel: t("home.since.action.open_sr", { name: name ?? subject }), href: `/runs/pending/${encodeURIComponent(action.id)}` },
      }}
    />
  );
}
