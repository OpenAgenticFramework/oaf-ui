// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The runs list** (`/runs`, S37, narrowing oaf-ui#9): status, agent and start time, newest first,
 * with a status filter and a page at a time. The same table is the agent page's Runs tab, there
 * narrowed to one agent with `listRuns?agent_id=` (narrowing oaf-ui#17).
 *
 * `RunSummary` names an agent run's definition by id only, so the agent's name is read with
 * `getAgent`, **once per distinct id** and cached (`useAgent`): a page of fifty runs of one agent is
 * one read, not fifty. A name that cannot be read (the agent was deleted, or is not this person's to
 * see) shows the id rather than nothing, so the row still says which agent it was.
 *
 * A time filter narrows it to runs started within the last hour, day, week or month
 * (`started_after`), fixed at the moment it is chosen so a page and the next one ask the same
 * question. The agent and workflow filters (`agent_id`, `workflow_id`; oaf-ui#108) each pick one
 * definition, searched on the server; a run is one or the other, so choosing one clears the other.
 *
 * The header links to **Needs you** (`/runs/pending`, decision 9) with how many requests are waiting
 * there: one page of open ones is counted, and a fuller page reads "25+".
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { RUN_STATUSES, isRunOver, type RunStatus, type RunSummary } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { helpUrl } from "../../shell/help";
import { Link } from "../../shell/router";
import { useAgent } from "../m06/agents";
import { PagerControls, usePager } from "../shared/Pager";
import { ConversationAwareBadge, isConversationRun, useOpenAction } from "./conversationRun";
import { PENDING_KEY, PENDING_PAGE } from "./PendingActions";

/** A screenful; `listRuns` allows 1..200. */
export const RUNS_PAGE = 25;
/**
 * How often the page on screen is read again while any run on it has not ended, so a run started a
 * moment ago moves from Queued to Working to Done without a reload. A page of ended runs is not
 * re-read: nothing on it can change.
 */
export const RUNS_REFRESH_MS = 5000;

/** The filter's "every status" choice. Radix's select has no empty value, so it is a word of its own. */
const ALL = "all";

/** The time filter's choices, and how far back each reaches. `any` sends no bound. */
export const TIME_WINDOWS = { any: 0, hour: 3600_000, day: 86_400_000, week: 7 * 86_400_000, month: 30 * 86_400_000 } as const;
export type TimeWindow = keyof typeof TIME_WINDOWS;

/** The agent a run ran, by name once `getAgent` has answered, by id until then or if it cannot. */
export function AgentName({ agentId }: { agentId: string }) {
  const agent = useAgent(agentId);
  return <span data-testid="run-agent">{agent.data?.name ?? agentId}</span>;
}

function definitionLabel(run: RunSummary, t: ReturnType<typeof useT>) {
  if (run.definition.kind === "agent") return <AgentName agentId={run.definition.id} />;
  // An assistant run is a conversation with the assistant, and says so (OpenAgenticFramework#594).
  if (isConversationRun(run)) return <span className="text-fg-muted">{t("runs.list.conversation")}</span>;
  return <span className="text-fg-muted">{t("runs.list.kind", { kind: run.definition.kind })}</span>;
}

/**
 * A row's status. A waiting assistant run asks the service whether it waits on a pending action
 * (one cached read per run); with none, it reads as an idle conversation rather than as work waiting
 * on a person (OpenAgenticFramework#594). Every other run is M09's status as it stands.
 */
function RowStatus({ run }: { run: RunSummary }) {
  const openAction = useOpenAction(run.id, run.status, isConversationRun(run) && run.status === "waiting");
  return <ConversationAwareBadge run={run} openAction={openAction} />;
}

/**
 * A page of runs, with the status filter and the pager. `agentId` narrows it to one agent's runs and
 * drops the agent column, which would say the same thing on every row.
 */
export function RunsTable({ agentId, emptyState, refreshMs = RUNS_REFRESH_MS }: { agentId?: string; emptyState?: ReactNode; refreshMs?: number }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const [status, setStatus] = useState<RunStatus | typeof ALL>(ALL);
  // The agent filter, on the workspace's runs list only: the agent page's tab is one agent already.
  const [agentFilter, setAgentFilter] = useState<string>(ALL);
  const [workflowFilter, setWorkflowFilter] = useState<string>(ALL);
  const narrowTo = agentId ?? (agentFilter === ALL ? undefined : agentFilter);
  const narrowToWorkflow = agentId === undefined && workflowFilter !== ALL ? workflowFilter : undefined;
  // The window and the instant it starts from, set together when it is chosen.
  const [time, setTime] = useState<{ window: TimeWindow; since: string | undefined }>({ window: "any", since: undefined });
  const pager = usePager(`${narrowTo ?? ""}|${narrowToWorkflow ?? ""}|${status}|${time.window}|${time.since ?? ""}`);
  const runs = useQuery({
    queryKey: ["runs", { agentId: narrowTo ?? null, workflowId: narrowToWorkflow ?? null, status, since: time.since ?? null, cursor: pager.cursor }],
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
          },
        },
      });
      if (!data) throw error;
      return data;
    },
  });
  const dateTime = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "medium" });
  const items = runs.data?.items;

  if (emptyState && items && items.length === 0 && status === ALL && agentFilter === ALL && workflowFilter === ALL && time.window === "any" && !pager.hasPrevious) return <>{emptyState}</>;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span id={`runs-filter-${agentId ?? "all"}`} className="text-sm text-fg-muted">
          {t("runs.list.filter")}
        </span>
        <Select value={status} onValueChange={(v) => setStatus(v as RunStatus | typeof ALL)}>
          <SelectTrigger aria-labelledby={`runs-filter-${agentId ?? "all"}`} className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("runs.list.all")}</SelectItem>
            {RUN_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {t(`runs.status.${s}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span id={`runs-time-${agentId ?? "all"}`} className="text-sm text-fg-muted">
          {t("runs.list.time_filter")}
        </span>
        <Select
          value={time.window}
          onValueChange={(v) => {
            const window = v as TimeWindow;
            setTime({ window, since: window === "any" ? undefined : new Date(Date.now() - TIME_WINDOWS[window]).toISOString() });
          }}
        >
          <SelectTrigger aria-labelledby={`runs-time-${agentId ?? "all"}`} className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(TIME_WINDOWS) as TimeWindow[]).map((w) => (
              <SelectItem key={w} value={w}>
                {t(`runs.list.time.${w}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {agentId === undefined && (
          <>
            <DefinitionFilter
              kind="agent"
              value={agentFilter}
              onChange={(id) => {
                setAgentFilter(id);
                if (id !== ALL) setWorkflowFilter(ALL);
              }}
            />
            <DefinitionFilter
              kind="workflow"
              value={workflowFilter}
              onChange={(id) => {
                setWorkflowFilter(id);
                if (id !== ALL) setAgentFilter(ALL);
              }}
            />
          </>
        )}
      </div>
      {runs.isError && <ApiErrorMessage error={asErrorBody(runs.error)} />}
      {items && items.length === 0 ? (
        <div className="grid gap-1 rounded-lg border border-dashed border-border-strong bg-surface p-6 text-center">
          <h2 className="text-base font-semibold text-fg">{t("runs.list.no_match_title")}</h2>
          <p className="text-sm text-fg-muted">{t("runs.list.no_match_body")}</p>
        </div>
      ) : (
        items && (
          <Table aria-label={t("runs.list.title")}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("runs.list.run")}</TableHead>
                <TableHead>{t("runs.list.status")}</TableHead>
                {agentId === undefined && <TableHead>{t("runs.list.agent")}</TableHead>}
                <TableHead>{t("runs.list.started")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((run) => (
                <TableRow key={run.id} data-run-id={run.id}>
                  <TableCell>
                    {/* The row's way in is a real link, so it opens from the keyboard and in a new tab. */}
                    <Link href={`/runs/${encodeURIComponent(run.id)}`} className="font-mono text-xs text-accent underline-offset-4 hover:underline">
                      {run.id}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <RowStatus run={run} />
                  </TableCell>
                  {agentId === undefined && <TableCell>{definitionLabel(run, t)}</TableCell>}
                  <TableCell>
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
        )
      )}
      <PagerControls pager={pager} nextCursor={runs.data?.next_cursor} busy={runs.isFetching} />
    </div>
  );
}

/** One page of the agent or workflow picker (`listAgents` and `listWorkflows` allow 1..200). */
export const AGENT_PICK_PAGE = 25;

const PICKER = {
  agent: { path: "/v1/agents", key: "agents", label: "runs.list.agent_filter", all: "runs.list.all_agents", search: "runs.list.agent_search", more: "runs.list.more_agents" },
  workflow: { path: "/v1/workflows", key: "workflows", label: "runs.list.workflow_filter", all: "runs.list.all_workflows", search: "runs.list.workflow_search", more: "runs.list.more_workflows" },
} as const;

/**
 * The agents (or workflows) a run can be narrowed to: **searched on the server** (`q=`) and paged with
 * its cursor ("More agents"), so one past the first page is as reachable as the first one. The chosen
 * one stays selectable while the search changes, so narrowing the list never drops it.
 */
function DefinitionFilter({ kind, value, onChange }: { kind: keyof typeof PICKER; value: string; onChange(id: string): void }) {
  const t = useT();
  const client = useApi();
  const words = PICKER[kind];
  const [search, setSearch] = useState("");
  const q = search.trim();
  const [chosen, setChosen] = useState<{ id: string; name: string } | null>(null);
  const found = useInfiniteQuery({
    queryKey: [words.key, { picker: true, q }],
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: { next_cursor?: string | null }) => last.next_cursor ?? undefined,
    queryFn: async ({ pageParam }) => {
      const query = { limit: AGENT_PICK_PAGE, cursor: pageParam, q: q === "" ? undefined : q };
      const { data, error } = kind === "agent" ? await client.GET("/v1/agents", { params: { query } }) : await client.GET("/v1/workflows", { params: { query } });
      if (!data) throw error;
      return data as { items: { id: string; name: string }[]; next_cursor?: string | null };
    },
  });
  const listed = found.data?.pages.flatMap((page) => page.items) ?? [];
  const options = chosen && !listed.some((a) => a.id === chosen.id) ? [chosen, ...listed] : listed;
  const labelId = `runs-${kind}-filter`;
  return (
    <>
      <Input type="search" className="w-48" aria-label={t(words.search)} placeholder={t(words.search)} value={search} onChange={(e) => setSearch(e.target.value)} />
      <span id={labelId} className="text-sm text-fg-muted">
        {t(words.label)}
      </span>
      <Select
        value={value}
        onValueChange={(id) => {
          const picked = options.find((a) => a.id === id);
          setChosen(picked ? { id: picked.id, name: picked.name } : null);
          onChange(id);
        }}
      >
        <SelectTrigger aria-labelledby={labelId} className="w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{t(words.all)}</SelectItem>
          {options.map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {item.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {found.hasNextPage && (
        <Button variant="ghost" size="sm" disabled={found.isFetchingNextPage} onClick={() => void found.fetchNextPage()}>
          {t(words.more)}
        </Button>
      )}
    </>
  );
}

/**
 * "Needs you" with how many requests wait on somebody: one page of open ones counted, "25+" past it.
 * Just the words while the count is not known (or cannot be read).
 */
function NeedsYouLink() {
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
  const text = count === 0 ? t("runs.pending.link") : t(more ? "runs.pending.link_count_more" : "runs.pending.link_count", { count });
  return (
    <Link href="/runs/pending" data-testid="needs-you-link" data-count={count} className="text-sm text-accent underline-offset-4 hover:underline">
      {text}
    </Link>
  );
}

export default function RunsList() {
  const t = useT();
  return (
    <Page>
      <PageHeader
        title={t("runs.list.title")}
        action={<NeedsYouLink />}
      />
      {/* No runs at all is a workspace that has not run anything: the area's teaching empty state,
          as before this screen existed. A filter that matches nothing says so instead. */}
      <RunsTable emptyState={<EmptyState titleKey="pages.runs.title" bodyKey="pages.runs.body" offerAssistant helpHref={helpUrl("runs")} />} />
    </Page>
  );
}
