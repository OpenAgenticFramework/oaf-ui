// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The runs list** (`/runs`, S37, narrowing oaf-ui#9; laid out as mockup V1, `runs.html`, oaf-ui#131):
 * every agent and workflow run of the workspace, newest first, a page at a time. The same table is the
 * agent page's Runs tab, there narrowed to one agent with `listRuns?agent_id=` (narrowing oaf-ui#17).
 *
 * **A row** is headed by the run's title ("Triage bot · Chat · 5 min ago", `runTitle.tsx`, option 1):
 * what ran, how it started and when, from what the row already has; the agent's name read **once per
 * distinct id** and cached, a workflow's from the read the page already makes. The run id is the second
 * line, plain text to copy. Then when it started ("Today 10:41 AM"), how long it took (hidden below
 * 960 px) and its status. Below 600 px of its own box each row is a card (`Table stack`).
 *
 * **Filters**: What ran (one picker for agents and workflows, `WhatRanPicker.tsx`), Status and Started.
 * On a phone the three fold into one Filters menu. A workflow narrows to `workflow_id`: the workflow's
 * own runs, not the agent runs its steps made (the mockups' open question 1, answered "only its own").
 * Started is fixed at the moment it is chosen (`started_after`), so a page and the next ask the same
 * question. Filters that leave nothing say so, with Clear filters.
 *
 * The header links to **Needs you** (`/runs/pending`, decision 9) with how many requests wait there:
 * one page of open ones is counted, and a fuller page reads "25+".
 */
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Bot, ChevronDown, Hand, ListFilter, X } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { TENANT_KEY, useApi, useMe, type CurrentTenant } from "../../api/react";
import { isRunOver, type RunStatus, type RunSummary } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Menu, MenuContent, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "../../ds/components/menu";
import { Popover, PopoverContent, PopoverTrigger } from "../../ds/components/popover";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorBanner } from "../../ds/patterns/ApiErrorMessage";
import { cn } from "../../ds/cn";
import { EmptyState, NoMatch as NoMatchBox, NoMatchStatus } from "../../ds/patterns/EmptyState";
import { Loading, Skeleton } from "../../ds/patterns/Loading";
import { useSeen } from "../../ds/patterns/useSeen";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsListWords from "../../i18n/lazy/runsList.json";
import { helpUrl } from "../../shell/help";
import { Link } from "../../shell/router";
import { useWaitOn, WaitAwareBadge } from "./conversationRun";
import { PENDING_KEY, PENDING_PAGE } from "./PendingActionShared";
import { RunsPagerControls, useRunsPager } from "./RunsPager";
import { ICON_OF } from "./runStatus";
import { durationWords, runSeconds, startedWords } from "./runsListFormat";
import { RunTitle } from "./runTitle";
import { definitionHref, RunTypeLabel, runTypeOf } from "./runsListType";
import { StartedBy, starterOf, useActorNames } from "./runsListWho";
import { mayOpen, readableName, useReadable } from "./readable";
import { usePrimeWorkflowNames, WhatRanPicker, type WhatRan } from "./WhatRanPicker";

addCatalogue(runsListWords);

/** A screenful; `listRuns` allows 1..200. */
export const RUNS_PAGE = 25;
/**
 * How often the page on screen is read again while any run on it has not ended, so a run started a
 * moment ago moves from Queued to Working to Done without a reload. A page of ended runs is not
 * re-read: nothing on it can change.
 */
export const RUNS_REFRESH_MS = 5000;

/** The Kind filter's choices (oaf-ui#224): `definition_kind` on `listRuns`; `any` sends none. */
type KindFilter = "any" | "agent" | "workflow";
const KIND_CHOICES: readonly KindFilter[] = ["any", "agent", "workflow"];
/** The Started by filter's choices: `me` sends the person's own id as `started_by`. */
type WhoFilter = "anyone" | "me";
const WHO_CHOICES: readonly WhoFilter[] = ["anyone", "me"];

/** The status filter's "any status" choice. */
const ALL = "all";

/**
 * The status filter's choices, in the mockup's order: what needs someone first, then what is going,
 * then how runs ended. `starting` is left out: it lasts a moment and reads as Queued (the badge's
 * own rule, `runStatus.tsx`).
 */
export const STATUS_CHOICES: readonly RunStatus[] = ["waiting", "running", "queued", "succeeded", "failed", "timed_out", "cancelled"];

/** The time filter's choices, and how far back each reaches. `any` sends no bound. */
export const TIME_WINDOWS = { any: 0, hour: 3600_000, day: 86_400_000, week: 7 * 86_400_000, month: 30 * 86_400_000 } as const;
export type TimeWindow = keyof typeof TIME_WINDOWS;

type TimeFilter = { window: TimeWindow; since: string | undefined };
const ANY_TIME: TimeFilter = { window: "any", since: undefined };

/**
 * The agent a run ran, by name from the agents the person may read (`readable.ts`), by id while that
 * is not known or when it is not among them: never a read of the agent by id, which could be refused.
 */
export function AgentName({ agentId }: { agentId: string }) {
  const name = readableName(useReadable(), { kind: "agent", id: agentId });
  return <span data-testid="run-agent">{name ?? agentId}</span>;
}

/**
 * A row's status. A waiting run asks the service whether it waits on a pending action, its own or one
 * of its waiting steps' (one cached read per run): with none, an assistant run reads as an idle
 * conversation (OpenAgenticFramework#594) and any other as working, waiting for a step (oaf-ui#142,
 * A2), rather than as work waiting on a person. Every other run is M09's status as it stands.
 */
function RowStatus({ run }: { run: RunSummary }) {
  return <WaitAwareBadge status={run.status} waitOn={useWaitOn(run)} />;
}

/**
 * A page of runs, with its filters and the pager. `agentId` narrows it to one agent's runs (the agent
 * page's tab), where What ran is left out: the tab is one agent already. `emptyState` is shown when
 * there is no run at all, filters aside.
 */
export function RunsTable({ agentId, emptyState, refreshMs = RUNS_REFRESH_MS }: { agentId?: string; emptyState?: ReactNode; refreshMs?: number }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const [status, setStatus] = useState<RunStatus | typeof ALL>(ALL);
  const [what, setWhat] = useState<WhatRan | null>(null);
  const [time, setTime] = useState<TimeFilter>(ANY_TIME);
  const [kind, setKind] = useState<KindFilter>("any");
  const [who, setWho] = useState<WhoFilter>("anyone");
  const me = useMe();
  // On one agent's tab the kind is already known: the filter is left out and sends nothing.
  const definitionKind = agentId === undefined && kind !== "any" ? kind : undefined;
  const startedBy = who === "me" ? me.user_id : undefined;
  const narrowTo = agentId ?? (what?.kind === "agent" ? what.id : undefined);
  const narrowToWorkflow = agentId === undefined && what?.kind === "workflow" ? what.id : undefined;
  const pager = useRunsPager(`${narrowTo ?? ""}|${narrowToWorkflow ?? ""}|${status}|${time.window}|${time.since ?? ""}|${definitionKind ?? ""}|${startedBy ?? ""}`);
  const runs = useQuery({
    queryKey: ["runs", { agentId: narrowTo ?? null, workflowId: narrowToWorkflow ?? null, status, since: time.since ?? null, kind: definitionKind ?? null, startedBy: startedBy ?? null, cursor: pager.cursor }],
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.items.some((run) => !isRunOver(run)) ? refreshMs : false),
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/runs", {
        params: {
          query: {
            limit: RUNS_PAGE,
            cursor: pager.cursor,
            agent_id: narrowTo,
            workflow_id: narrowToWorkflow,
            status: status === ALL ? undefined : status,
            started_after: time.since,
            definition_kind: definitionKind,
            started_by: startedBy,
          },
        },
      });
      if (!data) throw error;
      return data;
    },
  });
  // Only the runs the person may open (oaf-ui#142): a run of an agent or a workflow they cannot read is
  // left out, decided from the lists of what they may read, never by reading each one.
  const readable = useReadable();
  const known = readable !== undefined;
  const items = known ? runs.data?.items.filter((run) => mayOpen(readable, run.definition)) : undefined;
  const filters = { what: agentId === undefined ? what : null, status, time };
  const active =
    (filters.what ? 1 : 0) + (status !== ALL ? 1 : 0) + (time.window !== "any" ? 1 : 0) + (definitionKind ? 1 : 0) + (startedBy ? 1 : 0);
  const clear = () => {
    setKind("any");
    setWho("anyone");
    setWhat(null);
    setStatus(ALL);
    setTime(ANY_TIME);
  };
  const pickTime = (window: TimeWindow) => setTime({ window, since: window === "any" ? undefined : new Date(Date.now() - TIME_WINDOWS[window]).toISOString() });

  // A page whose every run was left out, with more after it: neither "no runs" nor "no match".
  const pageHidden = items !== undefined && items.length === 0 && (runs.data?.items.length ?? 0) > 0 && Boolean(runs.data?.next_cursor);
  if (emptyState && items && items.length === 0 && active === 0 && !pager.hasPrevious && !pageHidden) return <>{emptyState}</>;

  const controls = {
    what: agentId === undefined ? what : undefined,
    onWhat: setWhat,
    status,
    onStatus: setStatus,
    time: time.window,
    onTime: pickTime,
    kind: agentId === undefined ? kind : undefined,
    onKind: setKind,
    who,
    onWho: setWho,
  };

  return (
    <section className="grid gap-stack-md" aria-labelledby={`runs-list-title-${agentId ?? "all"}`}>
      <h2 id={`runs-list-title-${agentId ?? "all"}`} className="sr-only text-fg">
        {t("runs.list_v1.list_title")}
      </h2>
      {/* Wide: What ran · Status · Started, side by side. */}
      <div role="group" aria-label={t("runs.list_v1.filters")} className="flex flex-wrap items-center gap-inline-sm max-tablet:hidden">
        <FilterControls {...controls} onClearWhat={() => setWhat(null)} />
      </div>
      {/* A phone: the three in one Filters menu. */}
      <div className="flex flex-wrap items-center gap-inline-sm tablet:hidden">
        <PhoneFilters {...controls} active={active} />
        {filters.what && <p className="min-w-0 truncate text-caption text-fg-muted">{filters.what.name}</p>}
        {active > 0 && (
          <Button variant="ghost" size="sm" className="ms-auto" onClick={clear}>
            {t("runs.list_v1.clear")}
            <span className="sr-only"> {t("runs.list_v1.filters_menu").toLowerCase()}</span>
          </Button>
        )}
      </div>
      {runs.isError && <ApiErrorBanner error={asErrorBody(runs.error)} onRetry={() => void runs.refetch()} />}
      {(runs.isPending || (!known && !runs.isError)) && <RunsSkeleton onRetry={() => void runs.refetch()} />}
      {/* Said politely when filters leave nothing (the box below is what the eye reads). */}
      <NoMatchStatus query={active > 0 && items?.length === 0 && !pageHidden ? "filters" : ""} matches={items?.length ?? 1} sentence={t("runs.list.no_match_title")} />
      {pageHidden ? (
        <p className="text-sm text-fg-muted" data-testid="runs-page-hidden">
          {t("runs.list_v1.page_none_yours")}
        </p>
      ) : items && items.length === 0 ? (
        <NoMatch what={filters.what} onClear={clear} />
      ) : (
        items && <RunRows items={items} language={i18n.language} boxed={agentId === undefined} />
      )}
      <RunsPagerControls pager={pager} pageSize={RUNS_PAGE} shown={items?.length ?? 0} nextCursor={runs.data?.next_cursor} busy={runs.isFetching} />
    </section>
  );
}

/**
 * The rows. `boxed` (the runs page) draws them in one bordered box from 600 px, as the mockup's list;
 * the agent page's tab sits in a panel already. The column names are for assistive tech only: the
 * mockup draws none, and each value says what it is.
 */
function RunRows({ items, language, boxed }: { items: RunSummary[]; language: string; boxed: boolean }) {
  const t = useT();
  // A working run's duration counts up (F-024): the clock ticks each second while one is on the page.
  const ticking = items.some((run) => run.started_at !== null && run.ended_at === null && (run.status === "running" || run.status === "starting"));
  const nowMs = useNow(ticking);
  const now = new Date(nowMs);
  // Who started each run: on the row itself (`runsListWho.tsx`); names read once for the page.
  const names = useActorNames(items.map(starterOf));
  const readable = useReadable();
  const { fresh, said } = useRowChanges(items, (run) => readableName(readable, run.definition) ?? t(`runs.list_v1.type.${runTypeOf(run)}`), t);
  const table = (
    <Table stack aria-label={t("runs.list.title")} className="[&>tbody>tr:last-child]:border-b-0">
      <TableHeader className="text-caption">
        <TableRow className="hover:bg-transparent">
          <TableHead>{t("runs.list_v1.type_col")}</TableHead>
          <TableHead>{t("runs.list.run")}</TableHead>
          <TableHead>{t("runs.list_v1.started_by_col")}</TableHead>
          <TableHead>{t("runs.list.started")}</TableHead>
          <TableHead className="text-end max-desktop:!hidden">{t("runs.list_v1.duration")}</TableHead>
          <TableHead className="text-end">{t("runs.list.status")}</TableHead>
          <TableHead>
            <span className="sr-only">{t("runs.list_v1.open_col")}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((run) => {
          const seconds = runSeconds(run);
          const type = runTypeOf(run);
          const href = definitionHref(run);
          const name = readableName(readable, run.definition);
          return (
            // A run that has just come onto the page arrives (fade and rise, once); nothing under reduced motion.
            <TableRow key={run.id} data-run-id={run.id} data-fresh={fresh.has(run.id) || undefined} className={fresh.has(run.id) ? "fb-enter" : undefined}>
              {/* A column of its own; on a card the run and its status lead and the type is the first line under them. */}
              <TableCell label={t("runs.list_v1.type_col")} className="whitespace-nowrap">
                <RunTypeLabel type={type} />
              </TableCell>
              {/* From 600 px of the table's own box the title takes what the other columns leave, as the
                  mockup's minmax(0, 1fr); a card keeps the stacked layout's own widths. */}
              <TableCell slot="title" className="@min-[600px]:w-full">
                <div className="grid">
                  {/* The row's way in is a real link, so it opens from the keyboard and in a new tab. Its
                      words are the run's title; the id is the line below, plain text to copy. */}
                  <Link href={`/runs/${encodeURIComponent(run.id)}`} className="w-fit font-medium text-fg underline-offset-4 hover:underline">
                    <RunTitle run={run} />
                  </Link>
                  <span data-testid="run-id" className="w-fit select-all font-mono text-caption text-fg-muted">
                    {run.id}
                  </span>
                </div>
              </TableCell>
              <TableCell label={t("runs.list_v1.started_by_col")}>
                <StartedBy starter={starterOf(run)} names={names} />
              </TableCell>
              {/* No label on a card: "Today 10:41 AM" says what it is (the header names it for assistive tech). On a card it shares its line with the status. */}
              <TableCell slot="when" className="whitespace-nowrap">
                {run.started_at ? (
                  <time dateTime={run.started_at} className="text-fg-muted">
                    {startedWords(run.started_at, language, t, now)}
                  </time>
                ) : (
                  <span className="text-fg-muted">{t("runs.list.not_started")}</span>
                )}
              </TableCell>
              <TableCell label={t("runs.list_v1.duration")} className="whitespace-nowrap text-end tabular-nums text-fg-muted max-desktop:!hidden" data-testid="run-duration">
                {seconds !== null ? (
                  durationWords(seconds, t)
                ) : liveSeconds(run, nowMs) !== null ? (
                  // Still going: how long so far, counting up.
                  <span data-testid="run-duration-live">{durationWords(liveSeconds(run, nowMs)!, t)}</span>
                ) : (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">{t("runs.list_v1.duration_running")}</span>
                  </>
                )}
              </TableCell>
              <TableCell slot="status" className="whitespace-nowrap text-end">
                <RowStatus run={run} />
              </TableCell>
              {/* The way back to what ran: the agent's page, the workflow's canvas. Assistant and system runs
                  are of neither, so their cell is empty. */}
              <TableCell slot="actions" className="whitespace-nowrap text-end">
                {href && (
                  <Link
                    href={href}
                    data-testid="run-definition-link"
                    aria-label={name ? t(`runs.list_v1.open_${type}_named`, { name }) : undefined}
                    title={name ? t(`runs.list_v1.open_${type}_named`, { name }) : t(`runs.list_v1.open_${type}`)}
                    className="inline-flex items-center justify-center gap-inline-xs text-accent underline-offset-4 hover:underline @min-[600px]:max-desktop:size-control-md"
                  >
                    {/* A table too narrow for the word keeps the arrow, and the link its name. */}
                    <span className="@min-[600px]:max-desktop:sr-only">{t(`runs.list_v1.open_${type}`)}</span>
                    <ArrowUpRight aria-hidden className="size-icon-sm" />
                  </Link>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
  const updates = (
    <p role="status" className="sr-only" data-testid="runs-updated">
      {said}
    </p>
  );
  return (
    <>
      {updates}
      {boxed ? <div className="tablet:rounded-lg tablet:border tablet:border-border tablet:bg-surface tablet:px-inset-sm">{table}</div> : table}
    </>
  );
}

/** Epoch ms, re-read every second while `enabled`. */
function useNow(enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [enabled]);
  return now;
}

/** Whole seconds a working run has run so far; `null` for any other run (it has a duration, or none yet). */
export function liveSeconds(run: Pick<RunSummary, "started_at" | "ended_at" | "status">, nowMs: number): number | null {
  if (!run.started_at || run.ended_at || (run.status !== "running" && run.status !== "starting")) return null;
  const ms = nowMs - Date.parse(run.started_at);
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : null;
}

/**
 * What changed on the page since the last read of the same page (F-024, "updated" cue): the runs that
 * came onto it (`fresh`, they arrive once) and, for a screen reader, the runs that ended since, said
 * once: "Daily news: Done", or how many when several ended together. A page read for the first time, or
 * another page (nothing in common with the last), changes nothing and says nothing.
 */
export function useRowChanges(items: readonly RunSummary[], nameOf: (run: RunSummary) => string, t: Translate): { fresh: ReadonlySet<string>; said: string } {
  const last = useRef<Map<string, RunStatus> | null>(null);
  const [changes, setChanges] = useState<{ fresh: ReadonlySet<string>; said: string }>({ fresh: new Set(), said: "" });
  const key = items.map((run) => `${run.id}:${run.status}`).join(",");
  useEffect(() => {
    const before = last.current;
    last.current = new Map(items.map((run) => [run.id, run.status]));
    if (before === null || !items.some((run) => before.has(run.id))) return;
    const fresh = new Set(items.filter((run) => !before.has(run.id)).map((run) => run.id));
    const ended = items.filter((run) => before.has(run.id) && before.get(run.id) !== run.status && isRunOver(run));
    const said =
      ended.length === 1
        ? t("runs.list_v1.updated_one", { name: nameOf(ended[0]), status: t(`runs.status.${ended[0].status}`) })
        : ended.length > 1
          ? t("runs.list_v1.updated_many", { count: ended.length })
          : "";
    if (fresh.size > 0 || said) setChanges((prev) => ({ fresh: fresh.size > 0 ? fresh : prev.fresh, said: said || prev.said }));
    // `key` stands for the items' ids and statuses; `nameOf` and `t` are read at the moment of the change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return changes;
}

/**
 * The first load, shaped like the list (mockup V1 "loading"; feedback states, loading A): nothing for
 * 300 ms, then the activity bar, "Loading runs" and neutral skeleton rows with a slow sheen (striped and
 * still under reduced motion); after ten seconds, Try again.
 */
function RunsSkeleton({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  const widths = ["w-1/2", "w-1/3", "w-2/3", "w-1/2"];
  return (
    <Loading
      aria-label={t("runs.list_v1.loading")}
      data-testid="runs-loading"
      thing={t("runs.list_v1.loading_thing")}
      onRetry={onRetry}
      skeleton={
        <ul aria-hidden="true" className="m-0 grid list-none p-0">
          {widths.map((w, i) => (
            <li key={i} className="grid gap-2 border-b border-border py-inset-sm">
              <Skeleton className={cn("h-4", w)} />
              <Skeleton className="h-3 w-1/3" />
            </li>
          ))}
        </ul>
      }
    />
  );
}

/**
 * Filters that leave nothing: what happened, and one way out (mockup V1 "no-match"; feedback states,
 * empty: the DS no-match box, its mark drawn once on the teal tile). The list's `NoMatchStatus` says it.
 */
function NoMatch({ what, onClear }: { what: WhatRan | null; onClear(): void }) {
  const t = useT();
  return (
    <NoMatchBox
      data-testid="runs-no-match"
      icon={ListFilter}
      title={t("runs.list.no_match_title")}
      body={what ? t("runs.list_v1.no_match_body_one", { name: what.name }) : t("runs.list.no_match_body")}
      action={
        <Button variant="secondary" onClick={onClear}>
          <X aria-hidden />
          {t("runs.list_v1.clear_filters")}
        </Button>
      }
    />
  );
}

type Controls = {
  /** `undefined` leaves What ran out (the agent page's tab). */
  what: WhatRan | null | undefined;
  onWhat(next: WhatRan | null): void;
  status: RunStatus | typeof ALL;
  onStatus(next: RunStatus | typeof ALL): void;
  time: TimeWindow;
  onTime(next: TimeWindow): void;
  /** `undefined` leaves Kind out (the agent page's tab). */
  kind: KindFilter | undefined;
  onKind(next: KindFilter): void;
  who: WhoFilter;
  onWho(next: WhoFilter): void;
};

function FilterControls({ what, onWhat, status, onStatus, time, onTime, kind, onKind, who, onWho, onClearWhat }: Controls & { onClearWhat(): void }) {
  const t = useT();
  return (
    <>
      {what !== undefined && <WhatRanPicker value={what} onChange={onWhat} />}
      {what && (
        <Button variant="ghost" size="icon" aria-label={t("runs.list_v1.clear_one", { name: what.name })} onClick={onClearWhat}>
          <X aria-hidden />
        </Button>
      )}
      {kind !== undefined && <KindMenu value={kind} onChange={onKind} />}
      <StatusMenu value={status} onChange={onStatus} />
      <WhoMenu value={who} onChange={onWho} />
      <TimeMenu value={time} onChange={onTime} />
    </>
  );
}

function StatusMenu({ value, onChange, className }: { value: RunStatus | typeof ALL; onChange(next: RunStatus | typeof ALL): void; className?: string }) {
  const t = useT();
  const shown = value === ALL ? t("runs.list_v1.status_any") : t(`runs.status.${value}`);
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" className={className} data-testid="status-filter" aria-label={t("runs.list_v1.status_label", { value: shown })}>
          {shown}
          <ChevronDown aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="start" aria-label={t("runs.list_v1.status_menu")}>
        <MenuRadioGroup value={value} onValueChange={(v) => onChange(v as RunStatus | typeof ALL)}>
          <MenuRadioItem value={ALL}>{t("runs.list_v1.status_any")}</MenuRadioItem>
          <MenuSeparator />
          {STATUS_CHOICES.map((s) => {
            const Icon = ICON_OF[s];
            return (
              <MenuRadioItem key={s} value={s}>
                <Icon aria-hidden />
                {t(`runs.status.${s}`)}
              </MenuRadioItem>
            );
          })}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

/** A small radio menu for one filter: its words are `runs.list_v1.<name>_label`, `_menu` and `<name>.<choice>`. */
function ChoiceMenu<T extends string>({ name, testId, choices, value, onChange, className }: { name: string; testId: string; choices: readonly T[]; value: T; onChange(next: T): void; className?: string }) {
  const t = useT();
  const shown = t(`runs.list_v1.${name}.${value}`);
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" className={className} data-testid={testId} aria-label={t(`runs.list_v1.${name}_label`, { value: shown })}>
          {shown}
          <ChevronDown aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="start" aria-label={t(`runs.list_v1.${name}_menu`)}>
        <MenuRadioGroup value={value} onValueChange={(v) => onChange(v as T)}>
          {choices.map((c) => (
            <MenuRadioItem key={c} value={c}>
              {t(`runs.list_v1.${name}.${c}`)}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

function KindMenu({ value, onChange, className }: { value: KindFilter; onChange(next: KindFilter): void; className?: string }) {
  return <ChoiceMenu name="kind" testId="kind-filter" choices={KIND_CHOICES} value={value} onChange={onChange} className={className} />;
}

function WhoMenu({ value, onChange, className }: { value: WhoFilter; onChange(next: WhoFilter): void; className?: string }) {
  return <ChoiceMenu name="who_filter" testId="who-filter" choices={WHO_CHOICES} value={value} onChange={onChange} className={className} />;
}

function TimeMenu({ value, onChange, className }: { value: TimeWindow; onChange(next: TimeWindow): void; className?: string }) {
  const t = useT();
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" className={className} data-testid="time-filter" aria-label={t("runs.list_v1.started_label", { value: t(`runs.list.time.${value}`) })}>
          {t(`runs.list.time.${value}`)}
          <ChevronDown aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="start" aria-label={t("runs.list_v1.started_menu")}>
        <MenuRadioGroup value={value} onValueChange={(v) => onChange(v as TimeWindow)}>
          {(Object.keys(TIME_WINDOWS) as TimeWindow[]).map((w) => (
            <MenuRadioItem key={w} value={w}>
              {t(`runs.list.time.${w}`)}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

/**
 * A phone's one Filters button (mockup V1 at 390 px): its menu holds What ran, Status and Started, one
 * line each with its name, each opening its own choices. "Filters (2)" says how many are on.
 */
function PhoneFilters({ what, onWhat, status, onStatus, time, onTime, kind, onKind, who, onWho, active }: Controls & { active: number }) {
  const t = useT();
  const id = useId();
  const row = (key: string, label: string, control: ReactNode) => (
    <div className="grid gap-1">
      <span id={`${id}-${key}`} className="text-caption text-fg-muted">
        {label}
      </span>
      {control}
    </div>
  );
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="secondary" data-testid="phone-filters">
          <ListFilter aria-hidden />
          {active > 0 ? t("runs.list_v1.filters_menu_count", { count: active }) : t("runs.list_v1.filters_menu")}
          <ChevronDown aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={t("runs.list_v1.filters")} className="grid w-72 gap-stack-sm">
        {what !== undefined && row("what", t("runs.list_v1.what_ran"), <WhatRanPicker value={what} onChange={onWhat} className="w-full justify-start" />)}
        {kind !== undefined && row("kind", t("runs.list_v1.kind_title"), <KindMenu value={kind} onChange={onKind} className="w-full justify-start" />)}
        {row("status", t("runs.list.status"), <StatusMenu value={status} onChange={onStatus} className="w-full justify-start" />)}
        {row("who", t("runs.list_v1.who_filter_title"), <WhoMenu value={who} onChange={onWho} className="w-full justify-start" />)}
        {row("time", t("runs.list.time_filter"), <TimeMenu value={time} onChange={onTime} className="w-full justify-start" />)}
      </PopoverContent>
    </Popover>
  );
}

/**
 * "Needs you (2)" with how many requests wait on somebody: one page of open ones counted, "25+" past
 * it. Just the words while the count is not known (or cannot be read).
 */
function NeedsYouLink({ className }: { className?: string }) {
  const t = useT();
  const client = useApi();
  const open = useQuery({
    queryKey: [...PENDING_KEY, { status: "open", cursor: undefined }],
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/pending-actions", { params: { query: { limit: PENDING_PAGE, status: "open" } } });
      if (!data) throw error;
      return data;
    },
  });
  const count = open.data?.items.length ?? 0;
  const more = Boolean(open.data?.next_cursor);
  return (
    <Button asChild variant="secondary" className={className}>
      <Link href="/runs/pending" data-testid="needs-you-link" data-count={count}>
        <Hand aria-hidden />
        {t("ds.needs_you")}
        {/* A space for the name a screen reader hears: "Needs you 2 waiting for you". */}
        {count > 0 && " "}
        {count > 0 && <NeedsYouCount count={count} more={more} />}
      </Link>
    </Button>
  );
}

/**
 * How many requests wait, in the Needs you look (d-outcome waiting B): the solid pill, the one solid
 * status, with its slow ring until it was seen (`useSeen`); a 3 px static ring under reduced motion.
 * "2 waiting for you" for a screen reader.
 */
function NeedsYouCount({ count, more }: { count: number; more: boolean }) {
  const t = useT();
  const { ref } = useSeen<HTMLSpanElement>();
  return (
    <span
      ref={ref}
      data-testid="needs-you-count"
      className="fb-ring-attention inline-flex min-w-5 items-center justify-center rounded-full bg-needs-you px-1.5 text-caption font-semibold text-fg-on-needs-you tabular-nums [--fb-tone:var(--oaf-color-needs-you)]"
    >
      {more ? t("runs.list_v1.needs_you_more", { count }) : count}
      {" "}
      <span className="sr-only">{t("runs.list_v1.waiting_for_you", { count })}</span>
    </span>
  );
}

/**
 * The workspace's name, if the shell has read it already: no read of its own, and no observer either
 * (one without the shell's `queryFn` would replace it on the shared query), only the cache.
 */
function useWorkspaceName(): string | undefined {
  const client = useQueryClient();
  const read = () => client.getQueryData<CurrentTenant>(TENANT_KEY)?.name;
  return useSyncExternalStore((changed) => client.getQueryCache().subscribe(changed), read, read);
}

export default function RunsList() {
  const t = useT();
  const workspace = useWorkspaceName();
  // The workflows' first page, read with the page so a workflow run's title can name it.
  usePrimeWorkflowNames();
  return (
    <Page width="list">
      <div className="grid gap-1">
        {/* The header's action from 600 px; on a phone it goes under the meta line, full width (mockup V1). */}
        <PageHeader title={t("runs.list.title")} action={<NeedsYouLink className="max-tablet:hidden" />} />
        <p className="flex flex-wrap gap-x-inline-sm text-sm text-fg-muted">
          <span>{workspace ? t("runs.list_v1.meta_all_in", { name: workspace }) : t("runs.list_v1.meta_all")}</span>
          <span aria-hidden="true" className="max-tablet:hidden">·</span>
          <span>{t("runs.list_v1.meta_newest")}</span>
        </p>
        <NeedsYouLink className="mt-stack-sm w-full tablet:hidden" />
      </div>
      {/* No runs at all is a workspace that has not run anything: the area's teaching empty state,
          with the one thing that fills it. A filter that matches nothing says so instead. */}
      <RunsTable
        emptyState={
          <EmptyState
            titleKey="pages.runs.title"
            bodyKey="runs.list_v1.empty_body"
            action={
              <Button asChild>
                <Link href="/agents">
                  <Bot aria-hidden />
                  {t("runs.list_v1.go_to_agents")}
                </Link>
              </Button>
            }
            offerAssistant
            helpHref={helpUrl("runs")}
          />
        }
      />
    </Page>
  );
}
