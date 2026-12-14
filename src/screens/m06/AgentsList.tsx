// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agents list** (`/agents`, S37, narrowing oaf-ui#14; redesign slice C2): every agent this person
 * can see, one line each — name, author, when it last changed, status — a search on the name, an
 * All · Mine filter and a page at a time. The list is the main component (COMPONENTS.md `oaf-page--list`).
 *
 * `listAgents` takes `q`, `state` and the kernel's page parameters (M06 section 3). The search is
 * sent to the service rather than applied to what one page happens to hold: a filter over a single
 * page would answer "no agent matches" for an agent that is simply on page two.
 *
 * **The author.** `listAgents` rows carry no `created_by` yet (`AgentSummary` in openapi/v1.json; only
 * `getAgent` has it), so each row's author comes from `getAgent`, one per agent on the page, cached under
 * the key the runs list and the agent page share. A row that does carry `created_by` is read as it is
 * and asks for nothing, so the reads stop by themselves once the service lists the field. The name is
 * the workspace's member list (`listMembers`); a role that may not list members reads "A member", and the
 * signed-in person always reads "You".
 *
 * **Mine** has no service filter to send either, so it narrows the page on screen and says so; the pager
 * still walks the rest. It becomes a query parameter when the service offers one.
 *
 * "New agent" asks for a name and creates a draft (`createAgent`, whose caller holds the new draft's
 * edit lock), then opens its profile, where everything else is set (oaf-ui#14). The same dialog opens
 * from the navigation drawer; it offers the assistant's builder too. The create modal of the redesign is
 * slice C4. The one-screen try-an-agent form stays at `/agents/new`.
 */
import { keepPreviousData, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FilePen, PencilLine, Plus, Sparkles } from "lucide-react";
import { Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMe, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { helpUrl } from "../../shell/help";
import { Link, navigate } from "../../shell/router";
import { lazyRoute } from "../../lazyRoute";
import { PagerControls, usePager } from "../shared/Pager";
import { agentKey, type Agent, type AgentSummary } from "./agents";
import { useMemberNames } from "./catalogue";

// Export and import (oaf-ui#73): two links, loaded with their own words, because this screen is in
// the first load and the first load is at its budget. Nothing is drawn until the chunk is there.
const ListActions = lazyRoute(() => import("../portability/ListActions"));

/** A screenful; the kernel allows 1..200. */
export const AGENTS_PAGE = 25;

/** The glossary's status: Draft, Published v3, or Unpublished changes (proposal v1 section 2). */
export function AgentStateBadge({ state, version, unpublished = false }: { state: AgentSummary["state"]; version?: number | null; unpublished?: boolean }) {
  const t = useT();
  if (state !== "published") return <Badge icon={FilePen}>{t("agents.list.draft")}</Badge>;
  if (unpublished) return <Badge icon={PencilLine}>{t("agents.list.unpublished")}</Badge>;
  return (
    <Badge tone="ok" icon={CheckCircle2}>
      {version ? t("agents.list.published_version", { version }) : t("agents.list.published")}
    </Badge>
  );
}

/** `created_by` when the row carries it (read loosely: the pinned `AgentSummary` does not declare it yet). */
function listedCreator(agent: AgentSummary): string | undefined {
  const value = (agent as { created_by?: unknown }).created_by;
  return typeof value === "string" ? value : undefined;
}

type Filter = "all" | "mine";

export default function AgentsList() {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const me = useMe();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const q = search.trim();
  const pager = usePager(q);
  const agents = useQuery({
    queryKey: ["agents", { q, cursor: pager.cursor }],
    // The page on screen stays while the next one loads, so paging does not flash an empty list.
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/agents", {
        params: { query: { limit: AGENTS_PAGE, cursor: pager.cursor, q: q === "" ? undefined : q } },
      });
      if (!data) throw error;
      return data;
    },
  });
  const items = agents.data?.items;
  // One `getAgent` per row that does not name its author; a refusal leaves that row without one.
  const details = useQueries({
    queries: (items ?? []).map((agent) => ({
      queryKey: agentKey(agent.id),
      enabled: listedCreator(agent) === undefined,
      staleTime: 30_000,
      retry: false,
      queryFn: async (): Promise<Agent> => {
        const { data, error } = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agent.id } } });
        if (!data) throw error;
        return data;
      },
    })),
  });
  const names = useMemberNames((items?.length ?? 0) > 0);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  // `createAgent` checks `agent.edit`; a role without it is not offered a button it can only be
  // refused on (the service still decides).
  const actions = useMyActions();
  const newAgent = actions.has("agent.edit") ? (
    <div className="flex flex-wrap gap-2">
      <Suspense fallback={null}>
        <ListActions area="agents" />
      </Suspense>
      <NewAgent />
    </div>
  ) : undefined;

  const header = <PageHeader title={t("agents.list.title")} action={newAgent} />;
  // No agents at all is a workspace that has not started: it gets the teaching empty state, under
  // the page's own title and its "New agent". No match for a search is a different thing, and says
  // so, with the search still there to change.
  if (items && items.length === 0 && q === "" && !pager.hasPrevious) {
    return (
      <Page className="max-w-list">
        {header}
        <EmptyState titleKey="pages.agents.title" bodyKey="pages.agents.body" offerAssistant helpHref={helpUrl("agents")} />
      </Page>
    );
  }

  const rows = (items ?? []).map((agent, index) => {
    const detail = details[index]?.data;
    const creator = listedCreator(agent) ?? detail?.created_by;
    const settled = creator !== undefined || details[index]?.isError === true;
    return { agent, detail, creator, settled };
  });
  const mine = filter === "mine";
  const shown = mine ? rows.filter((row) => row.creator === me.user_id) : rows;
  // Mine waits for every author on the page, so it never says "none of yours" while one is unknown.
  const resolving = mine && rows.some((row) => !row.settled);
  const author = (creator: string | undefined) =>
    creator === undefined ? undefined : creator === me.user_id ? t("agents.list.author_you") : (names.data?.get(creator) ?? t("agents.profile.a_member"));

  return (
    <Page className="max-w-list">
      {header}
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
      </div>
      {mine && <p className="text-sm text-fg-muted">{t("agents.list.mine_on_page")}</p>}
      {agents.isError && <ApiErrorMessage error={asErrorBody(agents.error)} />}
      {items && items.length === 0 ? (
        <NoMatch title={t("agents.list.no_match_title")} body={t("agents.list.no_match_body")} />
      ) : resolving ? (
        <p className="text-sm text-fg-muted" role="status">
          {t("shell.loading")}
        </p>
      ) : mine && shown.length === 0 ? (
        <NoMatch title={t("agents.list.no_mine_title")} body={t("agents.list.no_mine_body")} />
      ) : (
        items && (
          <ul aria-label={t("agents.list.title")} className="grid divide-y divide-border rounded-lg border border-border bg-surface">
            {shown.map(({ agent, detail, creator }) => {
              const by = author(creator);
              return (
                // One line from 640 px: name | author | updated | status. Below: name and status, then
                // author and updated as one meta line.
                <li key={agent.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_9rem_11rem_10rem]">
                  <Link href={`/agents/${encodeURIComponent(agent.id)}`} className="col-start-1 row-start-1 truncate font-medium text-accent underline-offset-4 hover:underline">
                    {agent.name}
                  </Link>
                  <span className="col-span-2 row-start-2 flex min-w-0 gap-x-3 text-sm text-fg-muted sm:contents">
                    <span className={cn("truncate", by === undefined && "invisible")}>
                      <span className="sr-only">{t("agents.list.author")}: </span>
                      {by ?? "…"}
                    </span>
                    <time dateTime={agent.updated_at} className="truncate">
                      {date.format(new Date(agent.updated_at))}
                    </time>
                  </span>
                  <span className="col-start-2 row-start-1 flex justify-end sm:col-start-4">
                    <AgentStateBadge state={agent.state} version={agent.current_version} unpublished={detail?.unpublished_changes === true} />
                  </span>
                </li>
              );
            })}
          </ul>
        )
      )}
      <PagerControls pager={pager} nextCursor={agents.data?.next_cursor} busy={agents.isFetching} />
    </Page>
  );
}

function NoMatch({ title, body }: { title: string; body: string }) {
  return (
    <div className="grid gap-1 rounded-lg border border-dashed border-border-strong bg-surface p-6 text-center">
      <h2 className="text-base font-semibold text-fg">{title}</h2>
      <p className="text-sm text-fg-muted">{body}</p>
    </div>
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

/** "New agent" on the list: opens the one create dialog. */
function NewAgent() {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        {t("agents.list.new")}
      </Button>
      {open && <NewAgentDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * The one way to create an agent, from the list and from the navigation drawer: a name, then the new
 * draft's profile. The assistant's builder is offered beside it, so it is one entry with both ways in
 * (proposal 3.1; the redesign's create modal, slice C4, replaces this dialog).
 */
export function NewAgentDialog({ onClose }: { onClose(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/agents", { body: { name: name.trim() } });
      if (!data) throw refused;
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
      onClose();
      navigate(`/agents/${encodeURIComponent(data.id)}`);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{t("agents.list.new_title")}</DialogTitle>
        <DialogDescription>{t("agents.list.new_body")}</DialogDescription>
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() !== "" && !busy) void create();
          }}
        >
          <Field label={t("agents.list.new_name")}>
            {(p) => <Input {...p} value={name} maxLength={120} autoFocus onChange={(e) => setName(e.target.value)} />}
          </Field>
          {error && <ApiErrorMessage error={error} />}
          <DialogFooter>
            {/* The agent builder (oaf-ui#20): the assistant builds it in the split view. */}
            {actions.has("assistant.converse") && (
              <Button variant="ghost" className="sm:mr-auto" asChild>
                <Link href="/agents/build" onClick={onClose}>
                  <Sparkles aria-hidden />
                  {t("agents.list.build_with_assistant")}
                </Link>
              </Button>
            )}
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              {t("ds.cancel")}
            </Button>
            <Button type="submit" disabled={busy || name.trim() === ""}>
              {t("agents.list.create")}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
