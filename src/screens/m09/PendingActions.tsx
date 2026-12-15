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
import { Ban, CircleCheck, CircleMinus, ClockAlert, Hand, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { useApi, useMe, type Me } from "../../api/react";
import type { Run } from "../../api/runs";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Segmented } from "../../ds/components/segmented";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorBanner } from "../../ds/patterns/ApiErrorMessage";
import { Badge, type BadgeTone } from "../../ds/patterns/Badge";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT, type Translate } from "../../i18n";
import { Link } from "../../shell/router";
import { useAgent } from "../m06/agents";
import { useActionSubject } from "./approvalSubject";
import { answeredLine, usePersonName } from "./PendingActionInline";
import { PagerControls, usePager } from "../shared/Pager";

export { PendingActionPage } from "./PendingActionPage";

export type PendingAction = components["schemas"]["PendingAction"];
type PendingStatus = PendingAction["status"];

/** A screenful; `listPendingActions` allows 1..200. */
export const PENDING_PAGE = 25;
export const PENDING_KEY = ["pending-actions"] as const;

const ALL = "all";
type Show = "open" | typeof ALL;
const PERSON_KINDS = new Set<PendingAction["created_by_kind"]>(["session", "api_key", "delegation"]);

/** Whether `me` created this action themselves, which is what `pending_action.self_answer` refuses. */
export function isOwnAction(action: PendingAction, me: Pick<Me, "user_id">): boolean {
  return PERSON_KINDS.has(action.created_by_kind) && action.created_by_subject === me.user_id;
}

/** An answered state's tone and icon; an open request is the run state "Needs you" (`StatusBadge`). */
export const ANSWERED_BADGE: Record<Exclude<PendingStatus, "open">, { tone: BadgeTone; icon: LucideIcon }> = {
  approved: { tone: "ok", icon: CircleCheck },
  rejected: { tone: "neutral", icon: Ban },
  expired: { tone: "warning", icon: ClockAlert },
  cancelled: { tone: "neutral", icon: CircleMinus },
};

/**
 * A request's state in one word, the same everywhere: "Needs you" with the hand while it is open (the
 * run state of a run waiting on it, in the same colours), then Approved, Rejected, Expired or Cancelled.
 */
export function PendingStatusBadge({ status }: { status: PendingStatus }) {
  const t = useT();
  const label = t(`runs.pending.status.${status}`);
  if (status === "open")
    return (
      <span data-pending-status={status} className="inline-flex">
        <StatusBadge state="waiting_for_person" icon={Hand} label={label} />
      </span>
    );
  const { tone, icon } = ANSWERED_BADGE[status];
  return (
    <Badge data-pending-status={status} tone={tone} icon={icon}>
      {label}
    </Badge>
  );
}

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
 * What a run ran, by name, and where it lives (the agent's or the workflow's page); while the name is
 * unknown, the neutral words for its kind. `null` for no run.
 */
export function useWhatRan(run: Run | undefined): { name: string; href: string | null } | null {
  const t = useT();
  const kind = run?.definition.kind;
  const id = run?.definition.id ?? null;
  const agent = useAgent(kind === "agent" ? id : null);
  const workflow = useWorkflowNameOf(kind === "workflow" ? id : null);
  if (!run || !id) return null;
  if (kind === "agent") return { name: agent.data?.name ?? t("runs.list.untitled.agent"), href: `/agents/${encodeURIComponent(id)}` };
  if (kind === "workflow") return { name: workflow ?? t("runs.list.untitled.workflow"), href: `/workflows/${encodeURIComponent(id)}` };
  return { name: t(`runs.details.kind.${kind}`), href: null };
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
  const subjectOf = useActionSubject();
  const nameOf = usePersonName();
  const run = useHeldRun(action.run_id);
  const what = useWhatRan(run.data);
  const subject = subjectOf(action);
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
              <Link href={`/runs/${encodeURIComponent(action.run_id)}`} className="text-accent underline underline-offset-4">
                {t("runs.pending.open_run")}
                <span className="sr-only">: {what?.name ?? subject}</span>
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
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/pending-actions", {
        params: { query: { limit: PENDING_PAGE, cursor, status: status === ALL ? undefined : status } },
      });
      if (!data) throw error;
      return data;
    },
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
  const openCount = open.data?.items.length;
  // Nothing waits at all: the page is its empty state, as drawn, with no count, intro or filter.
  const nothingWaits = status === "open" && openCount === 0 && !pager.hasPrevious;
  const countText =
    openCount === undefined || openCount === 0 ? undefined : open.data?.next_cursor ? t("runs.pending.waiting_count_more", { count: openCount }) : t("runs.pending.waiting_count", { count: openCount });
  const openLabel =
    openCount === undefined || openCount === 0 ? t("runs.pending.status.open") : t(open.data?.next_cursor ? "runs.pending.link_count_more" : "runs.pending.link_count", { count: openCount });

  return (
    <Page width="content" className="gap-6">
      <div className="grid gap-1">
        <PageHeader title={t("runs.pending.title")} />
        {countText && (
          <p className="text-sm text-fg-muted" data-testid="pending-count">
            {countText}
          </p>
        )}
      </div>
      <section className="grid gap-3" aria-labelledby="pending-list-title">
        <h2 id="pending-list-title" className="sr-only text-fg">
          {t("runs.pending.requests")}
        </h2>
        {!nothingWaits && <p className="text-sm text-fg-muted">{t("runs.pending.intro")}</p>}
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
        {items && items.length === 0 && !pager.hasPrevious ? (
          <section className="flex w-full flex-col items-center gap-3 rounded-lg border border-dashed border-border-strong bg-surface p-8 text-center" aria-labelledby="pending-empty-title">
            <Hand aria-hidden className="size-6 text-fg-muted" />
            <h2 id="pending-empty-title" className="text-lg font-semibold text-fg">
              {status === "open" ? t("runs.pending.empty_open_title") : t("runs.pending.empty_title")}
            </h2>
            <p className="max-w-prose text-sm text-fg-muted">{status === "open" ? t("runs.pending.empty_open_body") : t("runs.pending.empty_body")}</p>
            {status === "open" && (
              <Button variant="secondary" onClick={() => setStatus(ALL)}>
                {t("runs.pending.see_answered")}
              </Button>
            )}
          </section>
        ) : (
          items && (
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
