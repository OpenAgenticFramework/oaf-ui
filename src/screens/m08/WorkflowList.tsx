// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflows list** (`/workflows`, Task 6; oaf-ui#121): every workflow this person can see, with
 * its state, its last run and when it last changed, a search on the name sent to the service
 * (`listWorkflows`' `q`), and a page at a time.
 *
 * **One way in** (decision 27): the header's one primary is **New workflow**, which opens the New
 * workflow modal (`NewWorkflowDialog`: with the assistant, blank, or from a template), as the
 * navigation drawer does. Export and Import are in the ⋯ menu beside it (`WorkflowListMenu`). Both
 * are offered to whoever `listRoles` gives `workflow.edit`; the service decides either way.
 * `/workflows?new=1` opens the modal once and leaves the address; `/workflows/new` and the builder's
 * retired start page `/workflows/build` come here with it open (`App.tsx`).
 *
 * No workflows at all gets the teaching empty state: its "Ask the assistant" opens the modal on the
 * assistant, for whoever may create one (amendment A5a, `e2e/empty-states.spec.ts`).
 *
 * **Last run** is each row's newest run (`listRuns?workflow_id=&limit=1`), its status in the run's own
 * words and when it started, linking to the workflow's Runs tab. `listWorkflows` does not carry it, so
 * each row reads it once and the read is kept (`LAST_RUN_STALE_MS`): one small cached read a row, never
 * more. A refused or failed read shows nothing in the cell rather than an error per row.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CheckCircle2, FilePen, Plus } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Input } from "../../ds/components/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/workflowList.json";
import { helpUrl } from "../../shell/help";
import { Link, redirect } from "../../shell/router";
import { lazyRoute } from "../../lazyRoute";
import { RunStatusBadge } from "../m09/runStatus";
import { PagerControls, usePager } from "../shared/Pager";
import type { WorkflowStartWay } from "./NewWorkflowDialog";
import { WORKFLOW_EDIT, type WorkflowSummary } from "./workflows";

addCatalogue(words);

// Export and Import (oaf-ui#73), in the ⋯ menu, loaded with the portability words.
const WorkflowListMenu = lazyRoute(() => import("./WorkflowListMenu"));
// The create modal loads with its own words when first opened, from here as from the drawer.
const NewWorkflowDialog = lazyRoute(() => import("./NewWorkflowDialog"));

/** `/workflows?new=1` opens the New workflow modal (`/workflows/new` and `/workflows/build` come here). */
export const NEW_WORKFLOW_PARAM = "new";
/** How long a row's last run is kept before it is read again. */
export const LAST_RUN_STALE_MS = 30_000;

export const WORKFLOWS_PAGE = 25;

export function WorkflowStateBadge({ state }: { state: WorkflowSummary["state"] }) {
  const t = useT();
  return state === "published" ? (
    <Badge tone="ok" icon={CheckCircle2}>
      {t("workflows.list.published")}
    </Badge>
  ) : (
    <Badge icon={FilePen}>{t("workflows.list.draft")}</Badge>
  );
}

export default function WorkflowList({ openNew = false }: { openNew?: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const [search, setSearch] = useState("");
  const q = search.trim();
  const pager = usePager(q);
  const workflows = useQuery({
    queryKey: ["workflows", { q, cursor: pager.cursor }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/workflows", {
        params: { query: { limit: WORKFLOWS_PAGE, cursor: pager.cursor, q: q === "" ? undefined : q } },
      });
      if (!data) throw error;
      return data;
    },
  });
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const mayCreate = useMyActions().has(WORKFLOW_EDIT);
  // Which way the modal opens on (undefined: its own default), or null while it is closed. `?new=1`
  // opens it once, then leaves the address; `/workflows/new` (`openNew`) does the same and becomes `/workflows`.
  const [creating, setCreating] = useState<null | { way?: WorkflowStartWay }>(() =>
    mayCreate && (openNew || new URLSearchParams(window.location.search).has(NEW_WORKFLOW_PARAM)) ? {} : null,
  );
  useEffect(() => {
    if (openNew) return redirect("/workflows");
    const url = new URL(window.location.href);
    if (!url.searchParams.has(NEW_WORKFLOW_PARAM)) return;
    url.searchParams.delete(NEW_WORKFLOW_PARAM);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [openNew]);
  const dialog = creating && (
    <Suspense fallback={null}>
      <NewWorkflowDialog initialWay={creating.way} onClose={() => setCreating(null)} />
    </Suspense>
  );
  const newWorkflow = mayCreate ? (
    <div className="flex flex-wrap gap-2">
      <Suspense fallback={null}>
        <WorkflowListMenu />
      </Suspense>
      <Button aria-haspopup="dialog" onClick={() => setCreating({})}>
        <Plus aria-hidden />
        {t("workflows.list.new")}
      </Button>
    </div>
  ) : undefined;
  const items = workflows.data?.items;
  const header = <PageHeader title={t("workflows.list.title")} action={newWorkflow} />;

  if (items && items.length === 0 && q === "" && !pager.hasPrevious) {
    return (
      <Page width="list">
        {header}
        {/* "Ask the assistant" opens the create modal on the assistant, for whoever may create one. */}
        <EmptyState
          titleKey="pages.workflows.title"
          bodyKey="pages.workflows.body"
          offerAssistant
          onAskAssistant={mayCreate ? () => setCreating({ way: "assistant" }) : undefined}
          helpHref={helpUrl("workflows")}
        />
        {dialog}
      </Page>
    );
  }

  return (
    <Page width="list">
      {header}
      <Input
        type="search"
        aria-label={t("workflows.list.search")}
        placeholder={t("workflows.list.search")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-sm"
      />
      {workflows.isError && <ApiErrorMessage error={asErrorBody(workflows.error)} />}
      {items && items.length === 0 ? (
        <div className="grid gap-1 rounded-lg border border-dashed border-border-strong bg-surface p-6 text-center">
          <h2 className="text-base font-semibold text-fg">{t("workflows.list.no_match_title")}</h2>
          <p className="text-sm text-fg-muted">{t("workflows.list.no_match_body")}</p>
        </div>
      ) : (
        items && (
          <Table stack aria-label={t("workflows.list.title")}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("workflows.list.name")}</TableHead>
                <TableHead>{t("workflows.list.state")}</TableHead>
                <TableHead>{t("workflows.list_more.last_run")}</TableHead>
                <TableHead>{t("workflows.list.updated")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((workflow) => (
                <TableRow key={workflow.id}>
                  <TableCell slot="title">
                    <Link href={`/workflows/${encodeURIComponent(workflow.id)}`} className="font-medium text-accent underline-offset-4 hover:underline">
                      {workflow.name}
                    </Link>
                  </TableCell>
                  <TableCell slot="status">
                    <WorkflowStateBadge state={workflow.state} />
                  </TableCell>
                  <TableCell label={t("workflows.list_more.last_run")}>
                    <LastRun workflow={workflow} date={date} />
                  </TableCell>
                  <TableCell label={t("workflows.list.updated")}>
                    <time dateTime={workflow.updated_at} className="text-fg-muted">
                      {date.format(new Date(workflow.updated_at))}
                    </time>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      )}
      <PagerControls pager={pager} nextCursor={workflows.data?.next_cursor} busy={workflows.isFetching} />
      {dialog}
    </Page>
  );
}

/** The newest run's key: under `["runs"]`, so whatever reads the runs again reads this again too. */
export const lastRunKey = (workflowId: string) => ["runs", { workflowId, last: true }] as const;

/**
 * One row's last run: its status and when it started, linking to the workflow's Runs tab. The link's
 * name says whose runs it opens, so every row's is unique.
 */
function LastRun({ workflow, date }: { workflow: Pick<WorkflowSummary, "id" | "name">; date: Intl.DateTimeFormat }) {
  const t = useT();
  const client = useApi();
  const last = useQuery({
    queryKey: lastRunKey(workflow.id),
    staleTime: LAST_RUN_STALE_MS,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/runs", { params: { query: { workflow_id: workflow.id, limit: 1 } } });
      if (!data) throw error;
      return data.items[0] ?? null;
    },
  });
  if (last.isError) return null;
  if (last.isPending) return <span className="text-fg-muted" aria-hidden="true">…</span>;
  const run = last.data;
  if (!run) return <span className="text-fg-muted">{t("workflows.list_more.no_runs")}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <RunStatusBadge status={run.status} />
      <Link
        href={`/workflows/${encodeURIComponent(workflow.id)}?tab=runs`}
        className="text-fg-muted underline-offset-4 hover:text-fg hover:underline"
      >
        {run.started_at ? <time dateTime={run.started_at}>{date.format(new Date(run.started_at))}</time> : t("runs.list.not_started")}
        <span className="sr-only">: {t("workflows.list_more.runs_of", { name: workflow.name })}</span>
      </Link>
    </span>
  );
}
