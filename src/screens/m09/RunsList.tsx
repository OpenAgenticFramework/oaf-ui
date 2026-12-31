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
 * question. Filters that leave nothing say so, with Clear filters. **`/runs?since=<ISO time>`** (Home's
 * "See runs since 11:29 AM", `runsSince.ts`) opens it on the runs started since that moment: Started then reads
 * "Since 9:41 AM", with its own Clear beside it, and any other choice or Clear takes `since` out of the address.
 * The other filters are **kept in the address** too (`/runs?status=failed`, `runsFilters.ts`, oaf-ui#171), so a
 * reload, Back from a run or a shared link keeps them; an agent's Runs tab does not touch the address.
 *
 * The header links to **Needs you** (`/runs/pending`, decision 9) with how many requests wait there:
 * one page of open ones is counted, and a fuller page reads "25+".
 */
import { keepPreviousData, type QueryFunctionContext, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, ChevronDown, Hand, ListFilter, X } from "lucide-react";
import { Suspense, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { readPage } from "../../api/paging";
import { TENANT_KEY, useApi, useMe, type CurrentTenant } from "../../api/react";
import { isRunOver, type RunStatus } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Menu, MenuContent, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "../../ds/components/menu";
import { Popover, PopoverContent, PopoverTrigger } from "../../ds/components/popover";
import { ApiErrorBanner } from "../../ds/patterns/ApiErrorMessage";
import { cn } from "../../ds/cn";
import { CardGridEmpty } from "../../ds/patterns/CardGrid";
import { EmptyState, NoMatch as NoMatchBox, NoMatchStatus } from "../../ds/patterns/EmptyState";
import { Loading, Skeleton } from "../../ds/patterns/Loading";
import { useSeen } from "../../ds/patterns/useSeen";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsListWords from "../../i18n/lazy/runsList.json";
import { lazyRoute } from "../../lazyRoute";
import { helpUrl } from "../../shell/help";
import { Link } from "../../shell/router";
import { dropSinceParam, sinceOf, sinceWords, useSinceParam } from "./runsSince";
import { PENDING_KEY, PENDING_PAGE } from "./PendingActionShared";
import { RunsPagerControls, useRunsPager } from "./RunsPager";
import { ICON_OF } from "./runStatus";
import { mayOpen, readableName, readablePicture, readableSeed, useReadable } from "./readable";
import {
  ALL,
  filtersOf,
  KIND_CHOICES,
  NO_FILTERS,
  rememberRunsAddress,
  RUNS_PATH,
  STATUS_CHOICES,
  TIME_WINDOWS,
  WHO_CHOICES,
  writeFilters,
  type AddressFilters,
  type KindFilter,
  type TimeWindow,
  type WhoFilter,
} from "./runsFilters";
import { usePrimeWorkflowNames, WhatRanPicker, type WhatRan } from "./WhatRanPicker";

/**
 * The rows, in a chunk of their own (`RunsListRows.tsx`): the list is part of the first load, and the
 * rows' code (who started each run, the live duration, what changed) is only needed once there are runs
 * to draw. While it loads, the same skeleton as the first read stands in.
 */
const RunRows = lazyRoute(() => import("./RunsListRows"));

addCatalogue(runsListWords);

/** A screenful; `listRuns` allows 1..200. */
export const RUNS_PAGE = 25;
/**
 * How often the page on screen is read again while any run on it has not ended, so a run started a
 * moment ago moves from Queued to Working to Done without a reload. A page of ended runs is not
 * re-read: nothing on it can change.
 */
export const RUNS_REFRESH_MS = 5000;

export { STATUS_CHOICES, TIME_WINDOWS, type TimeWindow } from "./runsFilters";

/** `since` is a moment set by the address (`runsSince.ts`), not a window back from now. */
type TimeChoice = TimeWindow | "since";
type TimeFilter = { window: TimeChoice; since: string | undefined };
const ANY_TIME: TimeFilter = { window: "any", since: undefined };

/** A window back from now, fixed at this moment so a page and the next ask the same question. */
function windowFilter(window: TimeWindow): TimeFilter {
  return window === "any" ? ANY_TIME : { window, since: new Date(Date.now() - TIME_WINDOWS[window]).toISOString() };
}

/**
 * The agent a run ran, by name from the agents the person may read (`readable.ts`): never a read of the agent by id,
 * which could be refused, and never the raw id in its place. Nothing while the list loads; "An agent you can't see"
 * when it is not among them. Its avatar, drawn from the id, still tells agents apart.
 */
export function AgentName({ agentId }: { agentId: string }) {
  const t = useT();
  const readable = useReadable();
  const name = readableName(readable, { kind: "agent", id: agentId });
  return <span data-testid="run-agent">{name ?? (readable === undefined ? "" : t("runs.trace.agent_unnamed"))}</span>;
}

/**
 * What ran as the address named it, by id alone: named, and drawn, from the agents and workflows the person may
 * read; "An agent you can't see" or "A workflow you can't see" when it is not among them. While they load it reads
 * "Loading…" and the robot waits (`pending`), so nothing asks for the agent by id.
 */
function namedFromReadable(what: WhatRan, readable: ReturnType<typeof useReadable>, t: ReturnType<typeof useT>): WhatRan {
  const unseen = what.kind === "agent" ? t("runs.trace.agent_unnamed") : t("runs.list_v1.what_ran_unseen_workflow");
  const name = readableName(readable, what) ?? (readable === undefined ? t("shell.loading") : unseen);
  if (what.kind === "workflow") return { ...what, name };
  return {
    ...what,
    name,
    robotSeed: readableSeed(readable, what.id) ?? null,
    pictureFileId: readablePicture(readable, what.id) ?? null,
    robotPending: readable === undefined,
  };
}

/**
 * A page of runs, with its filters and the pager. `agentId` narrows it to one agent's runs (the agent
 * page's tab), where What ran is left out: the tab is one agent already. `emptyState` is shown when
 * there is no run at all, filters aside. `since` starts the list on the runs started since that moment (the
 * address's `?since=`, from Home), shown as the Started filter and removed like any other. `keepInAddress` (the
 * Runs screen) reads the other filters from the address and writes each choice back to it (`runsFilters.ts`).
 */
export function RunsTable({
  agentId,
  emptyState,
  refreshMs = RUNS_REFRESH_MS,
  rowPollMs,
  since,
  keepInAddress = false,
}: {
  agentId?: string;
  emptyState?: ReactNode;
  refreshMs?: number;
  /** The first wait before a waiting row in view asks what it waits on again; it doubles from there (`SpacedReads`). */
  rowPollMs?: number;
  since?: string;
  keepInAddress?: boolean;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  // Read once, when the list opens; afterwards the list writes the address, not the other way round.
  const [start] = useState<AddressFilters>(() => (keepInAddress && window.location.pathname === RUNS_PATH ? filtersOf(window.location.search) : NO_FILTERS));
  const [status, setStatus] = useState<RunStatus | typeof ALL>(start.status);
  // Opened from the address, What ran has only an id: its name comes from what the person may read, below.
  const [what, setWhat] = useState<WhatRan | null>(start.what && { ...start.what, name: "" });
  const [time, setTime] = useState<TimeFilter>(() => (since ? { window: "since", since } : windowFilter(start.started)));
  // The address changed under the list (Back, Forward, or Home's link again): its `since` is the filter now.
  const [fromAddress, setFromAddress] = useState(since);
  if (since !== fromAddress) {
    setFromAddress(since);
    if (since) setTime({ window: "since", since });
  }
  const [kind, setKind] = useState<KindFilter>(start.kind);
  const [who, setWho] = useState<WhoFilter>(start.who);
  // Each choice goes into the address in place, so a reload, Back from a run or a shared link keeps it (oaf-ui#171).
  const whatKind = what?.kind;
  const whatId = what?.id;
  const started = time.window === "since" ? "any" : time.window;
  useEffect(() => {
    if (keepInAddress) writeFilters({ status, kind, who, what: whatKind && whatId ? { kind: whatKind, id: whatId } : null, started });
  }, [keepInAddress, status, kind, who, whatKind, whatId, started]);
  // After every change, `since` included: a run page's way back ("Runs") comes to this address.
  useEffect(() => {
    if (keepInAddress) rememberRunsAddress();
  });
  // Back or Forward to another address of this screen: its filters are the list's now (`since` is followed above).
  useEffect(() => {
    if (!keepInAddress) return;
    const follow = () => {
      if (window.location.pathname !== RUNS_PATH) return;
      const next = filtersOf(window.location.search);
      setStatus(next.status);
      setKind(next.kind);
      setWho(next.who);
      setWhat((current) => (next.what && current?.kind === next.what.kind && current.id === next.what.id ? current : next.what && { ...next.what, name: "" }));
      if (!sinceOf(window.location.search)) setTime((current) => (current.window === next.started ? current : windowFilter(next.started)));
    };
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, [keepInAddress]);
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
    queryFn: (query: QueryFunctionContext) =>
      readPage(async (cursor, signal) => {
        const { data, error } = await client.GET("/v1/runs", {
          signal,
          params: {
            query: {
              limit: RUNS_PAGE,
              cursor,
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
      }, pager.cursor, { query }),
  });
  // Only the runs the person may open (oaf-ui#142): a run of an agent or a workflow they cannot read is
  // left out, decided from the lists of what they may read, never by reading each one.
  const readable = useReadable();
  const known = readable !== undefined;
  const items = known ? runs.data?.items.filter((run) => mayOpen(readable, run.definition)) : undefined;
  const whatShown = what && !what.name ? namedFromReadable(what, readable, t) : what;
  const filters = { what: agentId === undefined ? whatShown : null, status, time };
  const active =
    (filters.what ? 1 : 0) + (status !== ALL ? 1 : 0) + (time.window !== "any" ? 1 : 0) + (definitionKind ? 1 : 0) + (startedBy ? 1 : 0);
  const clear = () => {
    setKind("any");
    setWho("anyone");
    setWhat(null);
    setStatus(ALL);
    setTime(ANY_TIME);
    dropSinceParam();
  };
  const pickTime = (window: TimeChoice) => {
    if (window === "since") return;
    setTime(windowFilter(window));
    dropSinceParam();
  };
  const sinceLabel = time.window === "since" && time.since ? t("runs.list_v1.since_value", { when: sinceWords(time.since, i18n.language) }) : undefined;

  // A page with no run to show and more after it, whether every run was left out here or the service
  // answered no rows with a cursor (`readPage` stopped following): neither "no runs" nor "no match".
  const pageHidden = items !== undefined && items.length === 0 && Boolean(runs.data?.next_cursor);
  if (emptyState && items && items.length === 0 && active === 0 && !pager.hasPrevious && !pageHidden) return <>{emptyState}</>;

  const controls = {
    what: agentId === undefined ? whatShown : undefined,
    onWhat: setWhat,
    status,
    onStatus: setStatus,
    time: time.window,
    sinceLabel,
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
      <div className="oaf-plate flex flex-wrap items-center gap-inline-sm tablet:hidden">
        <PhoneFilters {...controls} active={active} />
        {filters.what && <p className="min-w-0 truncate text-caption text-fg-muted">{filters.what.name}</p>}
        {sinceLabel && <p className="min-w-0 flex-1 truncate text-caption text-fg-muted" data-testid="runs-since-phone">{sinceLabel}</p>}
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
        <p className="oaf-plate w-fit text-sm text-fg-muted" data-testid="runs-page-hidden">
          {t("runs.list_v1.page_none_yours")}
        </p>
      ) : items && items.length === 0 ? (
        <CardGridEmpty>
          <NoMatch what={filters.what} onClear={clear} />
        </CardGridEmpty>
      ) : (
        items && (
          <Suspense fallback={<RunsSkeleton onRetry={() => void runs.refetch()} />}>
            <RunRows items={items} language={i18n.language} boxed={agentId === undefined} pollMs={rowPollMs} />
          </Suspense>
        )
      )}
      <RunsPagerControls pager={pager} pageSize={RUNS_PAGE} shown={items?.length ?? 0} nextCursor={runs.data?.next_cursor} busy={runs.isFetching} paging={runs.isFetching && runs.isPlaceholderData} />
    </section>
  );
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
 * empty: the DS no-match box with its drawing). The list's `NoMatchStatus` says it.
 */
function NoMatch({ what, onClear }: { what: WhatRan | null; onClear(): void }) {
  const t = useT();
  return (
    <NoMatchBox
      data-testid="runs-no-match"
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
  time: TimeChoice;
  /** "Since 9:41 AM" while the address's `since` is the filter. */
  sinceLabel?: string;
  onTime(next: TimeChoice): void;
  /** `undefined` leaves Kind out (the agent page's tab). */
  kind: KindFilter | undefined;
  onKind(next: KindFilter): void;
  who: WhoFilter;
  onWho(next: WhoFilter): void;
};

function FilterControls({ what, onWhat, status, onStatus, time, sinceLabel, onTime, kind, onKind, who, onWho, onClearWhat }: Controls & { onClearWhat(): void }) {
  const t = useT();
  // Clearing since takes away the button that had focus: focus goes to Started, which now says Any time.
  const timeBox = useRef<HTMLSpanElement>(null);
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
      <span ref={timeBox} className="contents">
        <TimeMenu value={time} sinceLabel={sinceLabel} onChange={onTime} />
      </span>
      {/* The moment Home set is not one of the menu's windows: removed here in one step, as What ran is. */}
      {sinceLabel && (
        <Button
          variant="ghost"
          size="icon"
          data-testid="runs-since-clear"
          aria-label={t("runs.list_v1.clear_one", { name: sinceLabel })}
          onClick={() => {
            onTime("any");
            timeBox.current?.querySelector("button")?.focus();
          }}
        >
          <X aria-hidden />
        </Button>
      )}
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

/** Started: Any time or a window back from now; "Since 9:41 AM" is one more choice while the address set it. */
function TimeMenu({ value, sinceLabel, onChange, className }: { value: TimeChoice; sinceLabel?: string; onChange(next: TimeChoice): void; className?: string }) {
  const t = useT();
  const shown = value === "since" && sinceLabel ? sinceLabel : t(`runs.list.time.${value === "since" ? "any" : value}`);
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" className={className} data-testid="time-filter" aria-label={t("runs.list_v1.started_label", { value: shown })}>
          {shown}
          <ChevronDown aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="start" aria-label={t("runs.list_v1.started_menu")}>
        <MenuRadioGroup value={value} onValueChange={(v) => onChange(v as TimeChoice)}>
          {(Object.keys(TIME_WINDOWS) as TimeWindow[]).map((w) => (
            <MenuRadioItem key={w} value={w}>
              {t(`runs.list.time.${w}`)}
            </MenuRadioItem>
          ))}
          {sinceLabel && <MenuRadioItem value="since">{sinceLabel}</MenuRadioItem>}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

/**
 * A phone's one Filters button (mockup V1 at 390 px): its menu holds What ran, Status and Started, one
 * line each with its name, each opening its own choices. "Filters (2)" says how many are on.
 */
function PhoneFilters({ what, onWhat, status, onStatus, time, sinceLabel, onTime, kind, onKind, who, onWho, active }: Controls & { active: number }) {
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
        {row("time", t("runs.list.time_filter"), <TimeMenu value={time} sinceLabel={sinceLabel} onChange={onTime} className="w-full justify-start" />)}
      </PopoverContent>
    </Popover>
  );
}

/**
 * "Needs you (2)" with how many requests wait on somebody: one page of open ones counted, "25+" past
 * it. Just the words while the count is not known (or cannot be read).
 */
function NeedsYouLink({ className, phoneEdge }: { className?: string; phoneEdge?: boolean }) {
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
      <Link href="/runs/pending" data-testid="needs-you-link" data-count={count} data-phone-edge={phoneEdge ? "" : undefined}>
        <Hand aria-hidden data-drop-icon="" />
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
      className="fb-ring-attention inline-flex min-w-5 items-center justify-center rounded-full bg-needs-you px-1.5 text-caption font-semibold text-fg-on-needs-you tabular-nums"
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
  // Home's "See runs since ..." opens the list since the last visit (`/runs?since=`).
  const since = useSinceParam();
  const workspace = useWorkspaceName();
  // The workflows' first page, read with the page so a workflow run's title can name it.
  usePrimeWorkflowNames();
  return (
    // The runs pages' one width (LAYOUT.md "Page widths"): a run opens with the same column edges as its row.
    <Page width="wide">
      <div className="grid gap-1" data-menu-drop="">
        {/* The header's action from 600 px; on a phone it goes under the meta line, full width (mockup V1). */}
        <PageHeader title={t("runs.list.title")} action={<NeedsYouLink className="max-tablet:hidden" />} />
        <p className="oaf-plate flex w-fit flex-wrap gap-x-inline-sm text-sm wrap-anywhere text-fg-muted">
          <span>{workspace ? t("runs.list_v1.meta_all_in", { name: workspace }) : t("runs.list_v1.meta_all")}</span>
          <span aria-hidden="true" className="max-tablet:hidden">·</span>
          <span>{t("runs.list_v1.meta_newest")}</span>
        </p>
        <NeedsYouLink className="mt-stack-sm h-auto min-h-control-md w-full min-w-0 flex-wrap gap-y-1 py-1 tablet:hidden" phoneEdge />
      </div>
      {/* No runs at all is a workspace that has not run anything: the area's teaching empty state,
          with the one thing that fills it. A filter that matches nothing says so instead. */}
      <RunsTable
        since={since}
        keepInAddress
        emptyState={
          <CardGridEmpty>
            <EmptyState
              illustration="runs"
              draw={false}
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
          </CardGridEmpty>
        }
      />
    </Page>
  );
}
