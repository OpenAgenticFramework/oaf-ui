// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Needs you** (oaf-ui#10, M09 *Pending actions*; renamed by oaf-ui#108, drawn by the mockup
 * `needs-you.html`, oaf-ui#137): the workspace's inbox at `/runs/pending`. Each request is answered
 * where its run is (Chat's run card, the run's page); this inbox stays for links from email and chat,
 * and for requests without a run. One request's own page is `PendingActionPage`.
 *
 * **A row says what is asked, and about what.** The subject is the row's title (a link to the
 * request's page). Under it: its kind, what is waiting on it (the agent or workflow its run ran, by
 * name, and for a tool approval the tool), and who asked ("its run", you, or a person by name); then
 * "Open its run". At the end: the deadline and what happens after it (or, once answered, who answered),
 * and its state in one word. A name is read once per run and cached; a run that cannot be read leaves
 * the neutral words for its kind, never an id.
 *
 * **Open first.** `listPendingActions` answers newest first whatever the status, so the list opens
 * filtered to `open` — what is waiting on somebody — and "All" shows the rest in the service's own
 * order. Sorting one page open-first in the browser would put an open action from page two after a
 * closed one from page one, which reads as an order and is not one.
 *
 * **The creator rule is the service's; the screen only says it in advance.** An action a *person*
 * created (`created_by_kind` session, API key or delegation) is never answered by that person
 * (`pending_action.self_answer`); one a *run* created may be answered by anybody permitted, the
 * person who started the run included.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { listIsEmpty, readPage } from "../../api/paging";
import { useApi, useMe, type Me } from "../../api/react";
import type { Run } from "../../api/runs";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { Segmented } from "../../ds/components/segmented";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorBanner } from "../../ds/patterns/ApiErrorMessage";
import { CardGridEmpty } from "../../ds/patterns/CardGrid";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Loading, Skeleton } from "../../ds/patterns/Loading";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT, type Translate } from "../../i18n";
import { Link } from "../../shell/router";
import { addCatalogue } from "../../i18n/lazy";
import needsYouWords from "../../i18n/lazy/needsYou.json";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { useAgent } from "../m06/agents";
import { useSubject } from "./approvalSubject";
import { answeredLine, usePersonName } from "./PendingActionInline";
import { NothingHereYet, PagerControls, usePager } from "../shared/Pager";
import { PENDING_KEY, PENDING_PAGE, PendingStatusBadge, heldRunLink, isOwnAction, type PendingAction } from "./PendingActionShared";

// The inbox's and the action page's own words load with them (lazy routes, oaf-ui#137).
addCatalogue(needsYouWords);
addCatalogue(runsScreenWords);

export { PendingActionPage } from "./PendingActionPage";
// For the modules that import them from here; the first load takes them from `PendingActionShared`.
export { ANSWERED_BADGE, PENDING_KEY, PENDING_PAGE, PendingStatusBadge, isOwnAction, type PendingAction } from "./PendingActionShared";

const ALL = "all";
type Show = "open" | typeof ALL;

/** A date and time in the reader's language, short. */
function useWhen(): (at: string) => string {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  return (at) => format.format(new Date(at));
}

/** The run a request holds, read once and cached; a refusal is an answer, not a blip. */
export function useHeldRun(runId: string | null) {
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

/** A workflow's name, read once and cached under the run page's own key. */
function useWorkflowNameOf(workflowId: string | null): string | undefined {
  const client = useApi();
  return useQuery({
    queryKey: ["workflow-name", workflowId ?? ""],
    enabled: workflowId !== null,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}", { params: { path: { workflow_id: workflowId! } } });
      if (!data) throw error;
      return data.name;
    },
  }).data;
}

/**
 * What a run ran, by name, and where it lives (the agent's or the workflow's page); while a workflow's
 * name is unknown, the neutral words for its kind. `null` for no run. `readable` is true once the read of
 * the agent or workflow itself succeeded: the person may open it (a refused read says they may not).
 * `agent` is set for an agent's run: its id, robot seed and uploaded picture, for its avatar before the name. An
 * agent's name is empty while it is read, and "An agent you can't see" once the read is refused, with no
 * page to link to (TOKENS.md "Agent avatars": never the id, never generic words).
 */
export function useWhatRan(run: Run | undefined): { name: string; href: string | null; readable: boolean; agent?: { id: string; robotSeed: string | null; pictureFileId: string | null; pending: boolean } } | null {
  const t = useT();
  const kind = run?.definition.kind;
  const id = run?.definition.id ?? null;
  const agent = useAgent(kind === "agent" ? id : null);
  const workflow = useWorkflowNameOf(kind === "workflow" ? id : null);
  if (!run || !id) return null;
  if (kind === "agent")
    return {
      name: agent.data?.name ?? (agent.isPending ? "" : t("runs.trace.agent_unnamed")),
      href: agent.data ? `/agents/${encodeURIComponent(id)}` : null,
      readable: agent.data !== undefined,
      agent: { id, robotSeed: agent.data?.avatar_seed ?? null, pictureFileId: agent.data?.avatar_file_id ?? null, pending: agent.isPending },
    };
  if (kind === "workflow") return { name: workflow ?? t("runs.list.untitled.workflow"), href: `/workflows/${encodeURIComponent(id)}`, readable: workflow !== undefined };
  return { name: t(`runs.details.kind.${kind}`), href: null, readable: false };
}

/** Who asked, in the reader's words: "its run", you, an API key, or the person by name. */
export function askedByText(action: PendingAction, me: Pick<Me, "user_id">, t: Translate, nameOf: (userId: string) => string): string {
  if (action.created_by_kind === "run") return t("runs.pending.asked_by_run");
  if (isOwnAction(action, me)) return t("runs.pending.asked_by_you");
  const id = action.created_by_subject ?? "";
  return action.created_by_kind === "api_key" ? t("runs.pending.created_by_key", { id }) : nameOf(id);
}

/** "By Nov 30, 5:00 PM, then rejected", "No deadline", or, answered, "Approved by Bruno Díaz". */
export function DueText({ action }: { action: PendingAction }) {
  const t = useT();
  const me = useMe();
  const nameOf = usePersonName();
  const when = useWhen();
  if (action.status !== "open") return <span>{answeredLine(action, me, t, nameOf)}</span>;
  if (!action.deadline) return <span>{t("runs.pending.no_deadline")}</span>;
  const at = when(action.deadline);
  return (
    <span data-testid="pending-deadline">
      {action.deadline_outcome ? t("runs.pending.due_by_then", { when: at, outcome: t(`runs.pending.outcome.${action.deadline_outcome}`) }) : t("runs.pending.due_by", { when: at })}
    </span>
  );
}

/** One request in the inbox. */
function RequestRow({ action }: { action: PendingAction }) {
  const t = useT();
  const me = useMe();
  const subject = useSubject(action);
  const nameOf = usePersonName();
  const run = useHeldRun(action.run_id);
  const what = useWhatRan(run.data);
  // The canvas only once the workflow's own read succeeded: that read is the answer to "may they open it".
  const link = heldRunLink(run.data, action.run_id ?? "", what?.readable === true);
  return (
    <TableRow data-pending-id={action.id}>
      <TableCell slot="title">
        <div className="grid gap-1">
          <Link href={`/runs/pending/${encodeURIComponent(action.id)}`} className="font-medium text-fg underline-offset-4 hover:underline">
            {subject}
          </Link>
          {/* The lines under the subject take the cell's width and add none of their own, so on a phone the
              card's first line is the subject with the state beside it (LAYOUT.md, "Tables on phones"). */}
          <p className="w-0 min-w-full text-sm text-fg-muted" data-testid="pending-meta">
            {t(`runs.pending.kind.${action.kind}`)}
            {what && (
              <>
                {" · "}
                {what.agent && <AgentRobotAvatar agentId={what.agent.id} robotSeed={what.agent.robotSeed} pictureFileId={what.agent.pictureFileId} pending={what.agent.pending} size={20} className="mr-inline-xs" />}
                <span data-testid="pending-what">{what.name}</span>
                {action.kind === "tool_approval" && action.tool_id && (
                  <>
                    {", "}
                    <code className="font-mono text-xs">{action.tool_id}</code>
                  </>
                )}
              </>
            )}
            {" · "}
            <span data-testid="pending-creator">{t("runs.pending.asked_by", { who: askedByText(action, me, t, nameOf) })}</span>
          </p>
          {action.run_id && action.status === "open" && (
            <p className="w-0 min-w-full text-sm">
              <Link href={link.href} data-testid="pending-open-run" className="text-accent underline underline-offset-4">
                {t(link.canvas ? "runs.pending.open_run_canvas" : "runs.pending.open_run")}
                <span className="sr-only">: {what?.name || subject}</span>
              </Link>
            </p>
          )}
        </div>
      </TableCell>
      <TableCell label={t("runs.pending.deadline")} className="text-sm text-fg-muted">
        <DueText action={action} />
      </TableCell>
      <TableCell slot="status" className="whitespace-nowrap">
        <PendingStatusBadge status={action.status} />
      </TableCell>
    </TableRow>
  );
}

/** One page of requests, open ones or all; the open page also counts what waits. */
function usePendingList(status: Show, cursor: string | undefined) {
  const client = useApi();
  return useQuery({
    queryKey: [...PENDING_KEY, { status, cursor }],
    placeholderData: keepPreviousData,
    queryFn: (query) =>
      readPage(async (from, signal) => {
        const { data, error } = await client.GET("/v1/pending-actions", {
          signal,
          params: { query: { limit: PENDING_PAGE, cursor: from, status: status === ALL ? undefined : status } },
        });
        if (!data) throw error;
        return data;
      }, cursor, { query }),
  });
}

/** `/runs/pending`: what waits on someone in the workspace, open ones by default. */
export default function PendingActions() {
  const t = useT();
  const [status, setStatus] = useState<Show>("open");
  const pager = usePager(status);
  const list = usePendingList(status, pager.cursor);
  // The first page of open requests, shared with the list when it shows them: the count in the filter.
  const open = usePendingList("open", undefined);
  const items = list.data?.items;
  // No rows but a cursor: more further on, so not "nothing waits".
  const empty = list.data !== undefined && listIsEmpty(list.data);
  const openCount = open.data?.items.length;
  // Nothing waits at all: the page is its empty state, as drawn, with no count, intro or filter.
  const nothingWaits = status === "open" && open.data !== undefined && listIsEmpty(open.data) && !pager.hasPrevious;
  const countText =
    openCount === undefined || openCount === 0 ? undefined : open.data?.next_cursor ? t("runs.pending.waiting_count_more", { count: openCount }) : t("runs.pending.waiting_count", { count: openCount });
  const openLabel =
    openCount === undefined || openCount === 0 ? t("runs.pending.status.open") : t(open.data?.next_cursor ? "runs.pending.link_count_more" : "runs.pending.link_count", { count: openCount });

  // The runs pages' one width (LAYOUT.md "Page widths").
  return (
    <Page width="wide">
      <div className="grid gap-1">
        <PageHeader title={t("runs.pending.title")} />
        {countText && (
          <p className="oaf-plate w-fit text-sm text-fg-muted" data-testid="pending-count">
            {countText}
          </p>
        )}
      </div>
      <section className="grid gap-stack-md" aria-labelledby="pending-list-title">
        <h2 id="pending-list-title" className="sr-only text-fg">
          {t("runs.pending.requests")}
        </h2>
        {!nothingWaits && <p className="oaf-plate w-fit text-sm text-fg-muted">{t("runs.pending.intro")}</p>}
        {!nothingWaits && (
          <Segmented
            label={t("runs.pending.filter")}
            className="w-fit"
            value={status}
            onValueChange={setStatus}
            options={[
              { value: "open", label: openLabel },
              { value: ALL, label: t("runs.pending.filter_all") },
            ]}
            data-testid="pending-filter"
          />
        )}
        {list.isError && <ApiErrorBanner error={asErrorBody(list.error)} onRetry={() => void list.refetch()} />}
        {list.isPending && (
          <Loading
            data-testid="pending-loading"
            thing={t("runs.pending.loading_thing")}
            onRetry={() => void list.refetch()}
            skeleton={
              <div className="grid gap-stack-sm">
                {[0, 1, 2].map((n) => (
                  <Skeleton key={n} className="h-12 w-full" />
                ))}
              </div>
            }
          />
        )}
        {items && items.length === 0 && !empty && <NothingHereYet className="oaf-plate w-fit" />}
        {empty && !pager.hasPrevious ? (
          <CardGridEmpty>
            <EmptyState
              illustration="needsYou"
              draw={false}
              titleKey={status === "open" ? "runs.pending.empty_open_title" : "runs.pending.empty_title"}
              bodyKey={status === "open" ? "runs.pending.empty_open_body" : "runs.pending.empty_body"}
              action={
                status === "open" && (
                  <Button variant="secondary" onClick={() => setStatus(ALL)}>
                    {t("runs.pending.see_answered")}
                  </Button>
                )
              }
            />
          </CardGridEmpty>
        ) : (
          items &&
          items.length > 0 && (
            <Table stack aria-label={t("runs.pending.requests")}>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-1/2">{t("runs.pending.request")}</TableHead>
                  <TableHead>{t("runs.pending.deadline")}</TableHead>
                  <TableHead>{t("runs.pending.status_label")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((action) => (
                  <RequestRow key={action.id} action={action} />
                ))}
              </TableBody>
            </Table>
          )
        )}
        <PagerControls pager={pager} nextCursor={list.data?.next_cursor} busy={list.isFetching} />
      </section>
    </Page>
  );
}
