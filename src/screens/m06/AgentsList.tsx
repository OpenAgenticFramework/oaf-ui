// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agents list** (`/agents`, S37, narrowing oaf-ui#14): every agent this person can see, with
 * its state and when it last changed, a search on the name and a page at a time.
 *
 * `listAgents` takes `q`, `state` and the kernel's page parameters (M06 section 3). The search is
 * sent to the service rather than applied to what one page happens to hold: a filter over a single
 * page would answer "no agent matches" for an agent that is simply on page two.
 *
 * "New agent" asks for a name and creates a draft (`createAgent`, whose caller holds the new draft's
 * edit lock), then opens its profile, where everything else is set (oaf-ui#14). The empty state
 * offers the assistant beside it. The one-screen try-an-agent form stays at `/agents/new`.
 */
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FilePen, Plus, Sparkles } from "lucide-react";
import { Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { helpUrl } from "../../shell/help";
import { Link, navigate } from "../../shell/router";
import { lazyRoute } from "../../lazyRoute";
import { PagerControls, usePager } from "../shared/Pager";
import type { AgentSummary } from "./agents";

// Export and import (oaf-ui#73): two links, loaded with their own words, because this screen is in
// the first load and the first load is at its budget. Nothing is drawn until the chunk is there.
const ListActions = lazyRoute(() => import("../portability/ListActions"));

/** A screenful; the kernel allows 1..200. */
export const AGENTS_PAGE = 25;

export function AgentStateBadge({ state }: { state: AgentSummary["state"] }) {
  const t = useT();
  return state === "published" ? (
    <Badge tone="ok" icon={CheckCircle2}>
      {t("agents.list.published")}
    </Badge>
  ) : (
    <Badge icon={FilePen}>{t("agents.list.draft")}</Badge>
  );
}

export default function AgentsList() {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const [search, setSearch] = useState("");
  const q = search.trim();
  const pager = usePager(q);
  const agents = useQuery({
    queryKey: ["agents", { q, cursor: pager.cursor }],
    // The page on screen stays while the next one loads, so paging does not flash an empty table.
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/agents", {
        params: { query: { limit: AGENTS_PAGE, cursor: pager.cursor, q: q === "" ? undefined : q } },
      });
      if (!data) throw error;
      return data;
    },
  });
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  // `createAgent` checks `agent.edit`; a role without it is not offered a button it can only be
  // refused on (the service still decides).
  const actions = useMyActions();
  // The agent builder (oaf-ui#20) beside "New agent": the assistant builds it in the split view.
  const newAgent = actions.has("agent.edit") ? (
    <div className="flex flex-wrap gap-2">
      <Suspense fallback={null}>
        <ListActions area="agents" />
      </Suspense>
      {actions.has("assistant.converse") && (
        <Button variant="secondary" asChild>
          <Link href="/agents/build">
            <Sparkles aria-hidden />
            {t("agents.list.build_with_assistant")}
          </Link>
        </Button>
      )}
      <NewAgent />
    </div>
  ) : undefined;

  const items = agents.data?.items;
  const header = <PageHeader title={t("agents.list.title")} action={newAgent} />;
  // No agents at all is a workspace that has not started: it gets the teaching empty state, under
  // the page's own title and its "New agent". No match for a search is a different thing, and says
  // so, with the search still there to change.
  if (items && items.length === 0 && q === "" && !pager.hasPrevious) {
    return (
      <Page>
        {header}
        <EmptyState titleKey="pages.agents.title" bodyKey="pages.agents.body" offerAssistant helpHref={helpUrl("agents")} />
      </Page>
    );
  }

  return (
    <Page>
      {header}
      <Input
        type="search"
        aria-label={t("agents.list.search")}
        placeholder={t("agents.list.search")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-sm"
      />
      {agents.isError && <ApiErrorMessage error={asErrorBody(agents.error)} />}
      {items && items.length === 0 ? (
        <div className="grid gap-1 rounded-lg border border-dashed border-border-strong bg-surface p-6 text-center">
          <h2 className="text-base font-semibold text-fg">{t("agents.list.no_match_title")}</h2>
          <p className="text-sm text-fg-muted">{t("agents.list.no_match_body")}</p>
        </div>
      ) : (
        items && (
          <Table aria-label={t("agents.list.title")}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("agents.list.name")}</TableHead>
                <TableHead>{t("agents.list.state")}</TableHead>
                <TableHead>{t("agents.list.updated")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((agent) => (
                <TableRow key={agent.id}>
                  <TableCell>
                    <Link href={`/agents/${encodeURIComponent(agent.id)}`} className="font-medium text-accent underline-offset-4 hover:underline">
                      {agent.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <AgentStateBadge state={agent.state} />
                  </TableCell>
                  <TableCell>
                    <time dateTime={agent.updated_at} className="text-fg-muted">
                      {date.format(new Date(agent.updated_at))}
                    </time>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      )}
      <PagerControls pager={pager} nextCursor={agents.data?.next_cursor} busy={agents.isFetching} />
    </Page>
  );
}

/** "New agent": a name, then the new draft's profile. */
function NewAgent() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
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
      setOpen(false);
      navigate(`/agents/${encodeURIComponent(data.id)}`);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        onClick={() => {
          setName("");
          setError(null);
          setOpen(true);
        }}
      >
        <Plus aria-hidden />
        {t("agents.list.new")}
      </Button>
      {open && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && setOpen(false)}>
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
                <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
                  {t("ds.cancel")}
                </Button>
                <Button type="submit" disabled={busy || name.trim() === ""}>
                  {t("agents.list.create")}
                </Button>
              </DialogFooter>
            </Form>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
