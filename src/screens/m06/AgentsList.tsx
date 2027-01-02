// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agents list** (`/agents`, S37, narrowing oaf-ui#14; redesign slice C2): every agent this person
 * can see, one card each (name, status, who made it, its last run, when it last changed) in a grid that grows with the
 * screen (`CardGrid`, `Page width="grid"`), a search on the name, an All · Mine filter and a page at a time.
 *
 * `listAgents` takes `q`, `state` and the kernel's page parameters (M06 section 3). The search is
 * sent to the service rather than applied to what one page happens to hold: a filter over a single
 * page would answer "no agent matches" for an agent that is simply on page two.
 *
 * **The author and the status** come with the row (`AgentSummary.created_by` and `unpublished_changes`,
 * oaf-api#125): the page is one request, with no read of each agent. The name is the workspace's member
 * list (`listMembers`); a role that may not list members reads "A member", and the signed-in person
 * always reads "You". A row without `created_by` (a service older than oaf-api#125) shows no author.
 *
 * **Created by, Last run, Last changed** (oaf-ui#104): the same facts in the same words as a workflow's card
 * (`../shared/cardFacts`). The last run is each card's newest run, test runs included (`listRuns?agent_id=&limit=1`),
 * read once and kept; its date is a pointer shortcut to that run, while the card stays one link to the agent.
 *
 * **Mine** is sent to the service as `created_by=me`, so it filters every page and not only the one on
 * screen, and the pager walks the caller's agents alone. An older service ignores the parameter and
 * answers everything; nothing here tries to make up for that.
 *
 * "New agent" opens the one create modal (`NewAgentDialog`, redesign slice C4a), as the navigation
 * drawer and Home do. So does the empty state's "Ask the assistant", with the assistant chosen, and
 * `/agents?new=1`, which is where the retired `/agents/new` goes.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CheckCircle2, FilePen, PencilLine, Play, Plus } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { listIsEmpty, readPage } from "../../api/paging";
import { useApi, useMyActions } from "../../api/react";
import { Button, buttonVariants } from "../../ds/components/button";
import { Input } from "../../ds/components/input";
import { ApiErrorBanner } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { CardGrid, CardGridEmpty, CardGridLoading, LinkCard, type CardFact } from "../../ds/patterns/CardGrid";
import { EmptyState, NoMatch, NoMatchStatus } from "../../ds/patterns/EmptyState";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { helpUrl } from "../../shell/help";
import { Link, redirect } from "../../shell/router";
import { lazyRoute } from "../../lazyRoute";
import { LastRun, listedCreator, useCreatorName } from "../shared/cardFacts";
import { NothingHereYet, PagerControls, usePager } from "../shared/Pager";
import { useSettled } from "../shared/useSettled";
import type { AgentSummary } from "./agents";
import { AGENT_RUN } from "./profile";
import { AgentRobotAvatar } from "../../ds/avatar";

addCatalogue(agentsScreenWords);

// Export and import (oaf-ui#73): two links, loaded with their own words, because this screen is in
// the first load and the first load is at its budget. Nothing is drawn until the chunk is there.
const ListActions = lazyRoute(() => import("../portability/ListActions"));
// The create modal loads with its own words when first opened, from here as from the drawer and Home.
const NewAgentDialog = lazyRoute(() => import("./NewAgentDialog"));

/** `/agents?new=1` opens the create modal (the retired `/agents/new` redirects there). */
export const NEW_AGENT_PARAM = "new";

/** A screenful; the kernel allows 1..200. */
export const AGENTS_PAGE = 25;

/** The glossary's status: Draft, Published v3, or Unpublished changes (proposal v1 section 2). */
export function AgentStateBadge({ state, version, unpublished = false }: { state: AgentSummary["state"]; version?: number | null; unpublished?: boolean }) {
  const t = useT();
  if (state !== "published") return <Badge icon={FilePen}>{t("agents.list.draft")}</Badge>;
  // Warning, as the ribbon's Unpublished flag: one tone for unpublished changes everywhere.
  if (unpublished)
    return (
      <Badge tone="warning" icon={PencilLine}>
        {t("agents.list.unpublished")}
      </Badge>
    );
  return (
    <Badge tone="ok" icon={CheckCircle2}>
      {version ? t("agents.list.published_version", { version }) : t("agents.list.published")}
    </Badge>
  );
}

type Filter = "all" | "mine";

export default function AgentsList({ openNew = false }: { openNew?: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // Read once typing stops, not on each key (`useSettled`).
  const q = useSettled(search);
  const mine = filter === "mine";
  const pager = usePager(`${filter}:${q}`);
  const agents = useQuery({
    queryKey: ["agents", { q, mine, cursor: pager.cursor }],
    // The page on screen stays while the next one loads, so paging does not flash an empty list.
    placeholderData: keepPreviousData,
    queryFn: (query) =>
      readPage(async (cursor, signal) => {
        const { data, error } = await client.GET("/v1/agents", {
          signal,
          params: { query: { limit: AGENTS_PAGE, cursor, q: q === "" ? undefined : q, created_by: mine ? "me" : undefined } },
        });
        if (!data) throw error;
        return data;
      }, pager.cursor, { query }),
  });
  const items = agents.data?.items;
  // No rows but a cursor: more further on, so neither "no agents yet" nor "nothing matches".
  const empty = agents.data !== undefined && listIsEmpty(agents.data);
  const author = useCreatorName((items?.length ?? 0) > 0);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  // `createAgent` checks `agent.edit`; a role without it is not offered a button it can only be
  // refused on (the service still decides).
  const actions = useMyActions();
  const mayCreate = actions.has("agent.edit");
  // Run on a card follows the role (the list rows carry no per-agent actions); the agent page reads the agent's own.
  const canRun = actions.has(AGENT_RUN);
  // Which way the modal opens on, or null while it is closed. `?new=1` opens it once, then leaves the address.
  // `/agents/new` (`openNew`) does the same and becomes `/agents`: the same list, so the modal stays open.
  const [creating, setCreating] = useState<null | { assistant: boolean }>(() =>
    mayCreate && (openNew || new URLSearchParams(window.location.search).has(NEW_AGENT_PARAM)) ? { assistant: false } : null,
  );
  useEffect(() => {
    if (openNew) return redirect("/agents");
    const url = new URL(window.location.href);
    if (!url.searchParams.has(NEW_AGENT_PARAM)) return;
    url.searchParams.delete(NEW_AGENT_PARAM);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [openNew]);
  const dialog = creating && (
    <Suspense fallback={null}>
      <NewAgentDialog initialWay={creating.assistant ? "assistant" : undefined} onClose={() => setCreating(null)} />
    </Suspense>
  );
  const newAgent = mayCreate ? (
    <div className="flex flex-wrap gap-2">
      <Suspense fallback={null}>
        <ListActions area="agents" />
      </Suspense>
      <Button aria-haspopup="dialog" onClick={() => setCreating({ assistant: false })}>
        <Plus aria-hidden />
        {t("agents.list.new")}
      </Button>
    </div>
  ) : undefined;

  const header = <PageHeader title={t("agents.list.title")} action={newAgent} />;
  // No agents at all is a workspace that has not started: it gets the teaching empty state, under
  // the page's own title and its "New agent". No match for a search is a different thing, and says
  // so, with the search still there to change.
  if (empty && q === "" && !mine && !pager.hasPrevious) {
    return (
      <Page width="grid">
        {header}
        {/* "Ask the assistant" opens the create modal on the assistant, for whoever may create one. */}
        <CardGridEmpty>
          <EmptyState
            illustration="agents"
            titleKey="pages.agents.title"
            bodyKey="pages.agents.body"
            offerAssistant
            onAskAssistant={mayCreate ? () => setCreating({ assistant: true }) : undefined}
            helpHref={helpUrl("agents")}
          />
        </CardGridEmpty>
        {dialog}
      </Page>
    );
  }

  return (
    <Page width="grid">
      {header}
      {/* The search and filter belong to the list they narrow: one section, stack-md apart. */}
      <div className="grid gap-stack-md">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            type="search"
            aria-label={t("agents.list.search")}
            placeholder={t("agents.list.search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-sm flex-1 basis-60"
          />
          <AuthorFilter value={filter} onChange={setFilter} />
          {/* Says "Nothing matches" once the search rests on no result (feedback states, empty: no results). */}
          <NoMatchStatus query={q} matches={empty ? 0 : 1} />
        </div>
        {agents.isError && <ApiErrorBanner error={asErrorBody(agents.error)} onRetry={() => void agents.refetch()} />}
        {items && items.length === 0 && !empty && <NothingHereYet className="oaf-plate w-fit" />}
        {empty ? (
          mine && q === "" ? (
            <CardGridEmpty>
              <NoMatch title={t("agents.list.no_mine_title")} body={t("agents.list.no_mine_body")} />
            </CardGridEmpty>
          ) : (
            <CardGridEmpty>
              <NoMatch title={t("agents.list.no_match_title")} body={t("agents.list.no_match_body")} onClearSearch={q !== "" ? () => setSearch("") : undefined} />
            </CardGridEmpty>
          )
        ) : (
          items &&
          items.length > 0 && (
            <CardGrid label={t("agents.list.title")}>
              {items.map((agent) => {
                const by = author(listedCreator(agent));
                const facts: CardFact[] = [
                  // A row without `created_by` (a service older than oaf-api#125) has no author line at all.
                  ...(by === undefined ? [] : [{ label: t("card_facts.created_by"), value: by }]),
                  { label: t("card_facts.last_run"), value: <LastRun of={{ agentId: agent.id }} date={date} /> },
                  {
                    label: t("card_facts.last_changed"),
                    value: <time dateTime={agent.updated_at}>{date.format(new Date(agent.updated_at))}</time>,
                  },
                ];
                return (
                  <LinkCard
                    key={agent.id}
                    href={`/agents/${encodeURIComponent(agent.id)}`}
                    title={agent.name}
                    leading={<AgentRobotAvatar agentId={agent.id} robotSeed={agent.avatar_seed} pictureFileId={agent.avatar_file_id} size={32} />}
                    status={<AgentStateBadge state={agent.state} version={agent.current_version} unpublished={agent.unpublished_changes === true} />}
                    facts={facts}
                    action={
                      // Run (the user's ask, 2026-12-29): a published agent the role may run opens its page on Chat, the
                      // message box focused (or its input form). A draft has nothing to run, so no Run.
                      // A pointer shortcut only: the card stays one control and one Tab stop (oaf-ui#334), so it is out of
                      // the Tab order and the accessibility tree. By keyboard or screen reader the card opens the agent,
                      // whose head has Run as its first action.
                      canRun && agent.state === "published" && agent.current_version != null ? (
                        <Link
                          href={`/agents/${encodeURIComponent(agent.id)}?tab=chat&start=run`}
                          className={buttonVariants({ variant: "secondary", size: "sm" })}
                          tabIndex={-1}
                          aria-hidden
                          data-testid="agent-card-run"
                        >
                          <Play aria-hidden />
                          {t("agents.profile.run")}
                        </Link>
                      ) : undefined
                    }
                  />
                );
              })}
            </CardGrid>
          )
        )}
        {/* First load: the DS's card grid placeholder (its approved look, bar + label + sheen, is the DS's own). */}
        {!items && agents.isPending && <CardGridLoading label={t("shell.loading")} />}
        <PagerControls pager={pager} nextCursor={agents.data?.next_cursor} busy={agents.isFetching} />
      </div>
      {dialog}
    </Page>
  );
}

/** All · Mine: two toggle buttons in a labelled group, the chosen one pressed. */
function AuthorFilter({ value, onChange }: { value: Filter; onChange(value: Filter): void }) {
  const t = useT();
  const option = (id: Filter, label: string) => (
    <button
      type="button"
      aria-pressed={value === id}
      onClick={() => onChange(id)}
      className={cn("h-control-sm rounded-sm px-inline-md text-sm font-medium", value === id ? "bg-accent-subtle text-fg" : "text-fg-muted hover:text-fg")}
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label={t("agents.list.filter_author")} className="inline-flex gap-1 rounded-md border border-border bg-surface-muted p-1">
      {option("all", t("agents.list.filter_all"))}
      {option("mine", t("agents.list.filter_mine"))}
    </div>
  );
}
