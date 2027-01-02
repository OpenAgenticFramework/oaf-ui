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
 * Each workflow is a card in a grid that grows with the screen (`CardGrid`, `Page width="grid"`), one
 * link to the workflow.
 *
 * **Created by, Last run, Last changed** (oaf-ui#104): the same facts in the same words as an agent's card
 * (`../shared/cardFacts`). The author is the row's `created_by`, named from the member list; the last run is
 * each card's newest run (`listRuns?workflow_id=&limit=1`), read once and kept, its date a pointer shortcut
 * to that run while the card stays one link to the workflow.
 *
 * **What it takes, does and gives** (morph plan S4; LED drawing, user 2026-12-29): a card whose summary carries a
 * `trio` (oaf-api#164) starts with its flow drawing (`FlowStrip`, as Templates does), laid out from the trio, which is
 * all the summary carries (user, 2026-12-30): its input, one step of its process kind, its output. The trio is the
 * published version's while the workflow is published, its draft's otherwise, as the API sends it; the list asks
 * nothing more for it. The same flow is said in words after the title for a screen reader (`FlowSentence`). A summary
 * with no trio, a null one, or a slug this build does not know shows no drawing; while another card on the page shows
 * one, it keeps the drawing's space, empty (`FlowStripSpace`), so every title in a grid row starts at the same height.
 * A draft whose trio has an unclassified slot shows the incomplete draft state (`isIncompleteDraft`: those slots dim,
 * under construction); only a published workflow whose stored trio still holds unclassified (old data) shows the
 * generic symbol.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CheckCircle2, FilePen, Plus } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { listIsEmpty, readPage } from "../../api/paging";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { CardGrid, CardGridEmpty, LinkCard } from "../../ds/patterns/CardGrid";
import { EmptyState, NoMatch, NoMatchStatus } from "../../ds/patterns/EmptyState";
import { FlowSentence, FlowStrip, FlowStripSpace, flowOfTrio } from "../../ds/patterns/FlowStrip";
import { FLOW_HOST, isIncompleteDraft, isKnownTrio, type Trio } from "../../ds/patterns/flowTrioSlugs";
import { Loading, Skeleton } from "../../ds/patterns/Loading";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/workflowList.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { helpUrl } from "../../shell/help";
import { redirect } from "../../shell/router";
import { lazyRoute } from "../../lazyRoute";
import { LastRun, listedCreator, useCreatorName } from "../shared/cardFacts";
import { NothingHereYet, PagerControls, usePager } from "../shared/Pager";
import { useSettled } from "../shared/useSettled";
import type { WorkflowStartWay } from "./NewWorkflowDialog";
import { WORKFLOW_EDIT, type WorkflowSummary } from "./workflows";

addCatalogue(words);
addCatalogue(workflowsScreenWords);

// Export and Import (oaf-ui#73), in the ⋯ menu, loaded with the portability words.
const WorkflowListMenu = lazyRoute(() => import("./WorkflowListMenu"));
// The create modal loads with its own words when first opened, from here as from the drawer.
const NewWorkflowDialog = lazyRoute(() => import("./NewWorkflowDialog"));

/** `/workflows?new=1` opens the New workflow modal (`/workflows/new` and `/workflows/build` come here). */
export const NEW_WORKFLOW_PARAM = "new";
export const WORKFLOWS_PAGE = 25;

/** The trio a card draws: the summary's, or null with none, a null one, or a slug this build lacks. */
export function trioOf(workflow: WorkflowSummary): Trio | null {
  return workflow.trio && isKnownTrio(workflow.trio) ? workflow.trio : null;
}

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
  // Read once typing stops, not on each key (`useSettled`).
  const q = useSettled(search);
  const pager = usePager(q);
  const workflows = useQuery({
    queryKey: ["workflows", { q, cursor: pager.cursor }],
    placeholderData: keepPreviousData,
    queryFn: (query) =>
      readPage(async (cursor, signal) => {
        const { data, error } = await client.GET("/v1/workflows", {
          signal,
          params: { query: { limit: WORKFLOWS_PAGE, cursor, q: q === "" ? undefined : q } },
        });
        if (!data) throw error;
        return data;
      }, pager.cursor, { query }),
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
  // No rows but a cursor: more further on, so neither "no workflows yet" nor "nothing matches".
  const empty = workflows.data !== undefined && listIsEmpty(workflows.data);
  const header = <PageHeader title={t("workflows.list.title")} action={newWorkflow} />;
  const author = useCreatorName((items?.length ?? 0) > 0);

  if (empty && q === "" && !pager.hasPrevious) {
    return (
      <Page width="grid">
        {header}
        {/* "Ask the assistant" opens the create modal on the assistant, for whoever may create one. */}
        <CardGridEmpty>
          <EmptyState
            illustration="workflows"
            titleKey="pages.workflows.title"
            bodyKey="pages.workflows.body"
            offerAssistant
            onAskAssistant={mayCreate ? () => setCreating({ way: "assistant" }) : undefined}
            helpHref={helpUrl("workflows")}
          />
        </CardGridEmpty>
        {dialog}
      </Page>
    );
  }

  return (
    <Page width="grid">
      {header}
      {/* The search belongs to the list it narrows: one section, stack-md apart. */}
      <div className="grid gap-stack-md">
        <Input
          type="search"
          aria-label={t("workflows.list.search")}
          placeholder={t("workflows.list.search")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
        {/* One polite line per list: "Nothing matches …" once the search rests on no workflow. */}
        <NoMatchStatus query={q} matches={empty ? 0 : 1} />
        {workflows.isError && <ApiErrorMessage error={asErrorBody(workflows.error)} />}
        {items && items.length === 0 && !empty && <NothingHereYet className="oaf-plate w-fit" />}
        {empty ? (
          <CardGridEmpty>
            <NoMatch title={t("workflows.list.no_match_title")} body={t("workflows.list.no_match_body")} onClearSearch={() => setSearch("")} />
          </CardGridEmpty>
        ) : (
          items &&
          items.length > 0 && (
            <>
              <CardGrid label={t("workflows.list.title")}>
                {items.map((workflow) => (
                  <WorkflowCard key={workflow.id} workflow={workflow} by={author(listedCreator(workflow))} date={date} keepSpace={items.some((item) => trioOf(item))} />
                ))}
              </CardGrid>
            </>
          )
        )}
        {!items && workflows.isPending && (
          <Loading
            data-testid="workflows-loading"
            thing={t("workflows.list_more.loading_thing")}
            onRetry={() => void workflows.refetch()}
            skeleton={
              <ul aria-hidden className="oaf-card-grid">
                {[0, 1, 2, 3, 4, 5].map((n) => (
                  <li key={n}>
                    <Skeleton className="h-24 rounded-lg" />
                  </li>
                ))}
              </ul>
            }
          />
        )}
        <PagerControls pager={pager} nextCursor={workflows.data?.next_cursor} busy={workflows.isFetching} />
      </div>
      {dialog}
    </Page>
  );
}

/** One workflow's card: its flow drawing when the summary has a trio, its name, state, author, last run and last change. */
function WorkflowCard({ workflow, by, date, keepSpace }: { workflow: WorkflowSummary; by: string | undefined; date: Intl.DateTimeFormat; keepSpace: boolean }) {
  const t = useT();
  const trio = trioOf(workflow);
  const flow = trio && flowOfTrio(trio, isIncompleteDraft(workflow.state, trio));
  return (
    <LinkCard
      href={`/workflows/${encodeURIComponent(workflow.id)}`}
      title={workflow.name}
      className={trio ? FLOW_HOST : undefined}
      header={flow ? <FlowStrip flow={flow} /> : keepSpace && <FlowStripSpace />}
      description={flow && <FlowSentence flow={flow} />}
      status={<WorkflowStateBadge state={workflow.state} />}
      facts={[
        ...(by === undefined ? [] : [{ label: t("card_facts.created_by"), value: by }]),
        { label: t("card_facts.last_run"), value: <LastRun of={{ workflowId: workflow.id }} date={date} /> },
        {
          label: t("card_facts.last_changed"),
          value: <time dateTime={workflow.updated_at}>{date.format(new Date(workflow.updated_at))}</time>,
        },
      ]}
    />
  );
}
