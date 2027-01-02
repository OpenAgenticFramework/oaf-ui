// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Threads** on the agent profile (phase 3 Task 4c; M06 *Memory*): the agent's conversations, from
 * `listThreads` (oaf-api#481).
 *
 * - **Whose threads:** the service answers this person's own threads, or every thread for a
 *   workspace admin; the panel lists exactly what it answers and says whose each one is: "You", the
 *   member's name, or "API key key_…" for a thread an API key created.
 * - **Thread keys are per API key** (oaf-api#481 ruling 1): two keys that send the same key get two
 *   threads with no shared history. So a row is one thread by its id, never one key: the same key
 *   under two API keys is two rows, each with its own owner.
 * - **Notes of a thread** are offered only for this person's own threads: notes are visible for the
 *   agent as a whole and for threads the caller owns, admins included (ruling 8).
 */
import { useInfiniteQuery, type UseInfiniteQueryResult, type InfiniteData } from "@tanstack/react-query";
import { KeyRound, StickyNote, User } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { readPage } from "../../api/paging";
import { useApi, useMe } from "../../api/react";
import type { Thread, ThreadPage } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import feedbackWords from "../../i18n/lazy/agentFeedback.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { NothingHereYet } from "../shared/Pager";
import type { Agent } from "./agents";

addCatalogue(feedbackWords);
addCatalogue(agentsScreenWords);

/** A thread as the notes panel names it. */
export interface ThreadLabel {
  id: string;
  label: string;
}

/** A screenful of threads; `listThreads` allows 1..200. */
export const THREADS_PAGE = 50;
export const agentThreadsKey = (agentId: string) => ["agent-threads", agentId] as const;

/** An API key's thread: M06 records the key id (`key_…`) as its creator. */
export const isKeyThread = (thread: Thread) => thread.creator_user_id.startsWith("key_");

export type AgentThreads = UseInfiniteQueryResult<InfiniteData<ThreadPage>>;

export function useAgentThreads(agentId: string): AgentThreads {
  const client = useApi();
  return useInfiniteQuery({
    queryKey: agentThreadsKey(agentId),
    retry: false,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page: ThreadPage) => page.next_cursor ?? undefined,
    queryFn: (query) =>
      readPage(async (cursor, signal) => {
        const { data, error } = await client.GET("/v1/agents/{agent_id}/threads", {
          signal,
          params: { path: { agent_id: agentId }, query: { limit: THREADS_PAGE, cursor } },
        });
        if (!data) throw error;
        return data;
      }, query.pageParam ?? undefined, { query }),
  });
}

export function ThreadsPanel({
  agent,
  threads,
  memberNames,
  onShowNotes,
}: {
  agent: Agent;
  threads: AgentThreads;
  memberNames: Map<string, string> | undefined;
  onShowNotes(thread: ThreadLabel): void;
}) {
  const t = useT();
  const id = useId();
  const me = useMe();
  const { i18n } = useTranslation();
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const rows = threads.data?.pages.flatMap((p) => p.items) ?? [];

  const owner = (thread: Thread) => {
    if (thread.creator_user_id === me.user_id) return { icon: User, text: t("agents.threads.you") };
    if (isKeyThread(thread)) return { icon: KeyRound, text: t("agents.threads.api_key", { key: thread.creator_user_id }) };
    return { icon: User, text: memberNames?.get(thread.creator_user_id) ?? t("agents.profile.another_member") };
  };

  return (
    <section aria-labelledby={`${id}-threads`} className="grid gap-3 rounded-lg border border-border bg-surface p-4" data-agent={agent.id}>
      <div className="grid gap-1">
        <h2 id={`${id}-threads`} className="text-base font-semibold">
          {t("agents.threads.title")}
        </h2>
        <p className="text-sm text-fg-muted">{t("agents.threads.visibility")}</p>
      </div>
      {threads.isError && <ApiErrorMessage error={asErrorBody(threads.error)} />}
      {threads.isPending && <Loading thing={t("agents.threads.title").toLowerCase()} onRetry={() => void threads.refetch()} />}
      {threads.isSuccess && rows.length === 0 && !threads.hasNextPage && <EmptyState titleKey="agents.threads.empty" bodyKey="agent_feedback.threads_empty_body" />}
      {threads.isSuccess && rows.length === 0 && threads.hasNextPage && <NothingHereYet />}
      {rows.length > 0 && (
        <Table stack aria-label={t("agents.threads.title")}>
          <TableHeader>
            <TableRow>
              <TableHead>{t("agents.threads.key")}</TableHead>
              <TableHead>{t("agents.threads.owner")}</TableHead>
              <TableHead>{t("agents.threads.started")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("agents.threads.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((thread) => {
              const who = owner(thread);
              const Icon = who.icon;
              const own = thread.creator_user_id === me.user_id;
              const started = date.format(new Date(thread.created_at));
              return (
                <TableRow key={thread.id} data-testid="thread-row">
                  <TableCell slot="title" className="max-w-56 break-all font-mono text-xs">{thread.thread_key}</TableCell>
                  <TableCell label={t("agents.threads.owner")}>
                    <span className="inline-flex items-center gap-inline-sm">
                      <Icon aria-hidden className="size-4 text-fg-muted" />
                      {who.text}
                    </span>
                  </TableCell>
                  <TableCell label={t("agents.threads.started")}>
                    <time dateTime={thread.created_at}>{started}</time>
                  </TableCell>
                  <TableCell slot="actions" className="text-right">
                    {own && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t("agents.threads.show_notes_named", { time: started })}
                        onClick={() => onShowNotes({ id: thread.id, label: threadLabel(t, thread, started) })}
                      >
                        <StickyNote aria-hidden />
                        {t("agents.threads.show_notes")}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      {/* A next page that failed is offered again by name: one press, one more read. */}
      {threads.hasNextPage && (
        <Button variant="secondary" size="sm" className="w-fit" busy={threads.isFetchingNextPage} busyLabel={t("ds.busy.loading")} onClick={() => void threads.fetchNextPage()}>
          {threads.isFetchNextPageError ? t("ds.retry") : t("agents.threads.more")}
        </Button>
      )}
    </section>
  );
}

/** How a thread of this person's is named elsewhere on the tab: when it started, and its key. */
export function threadLabel(t: (key: string, values?: Record<string, unknown>) => string, thread: Thread, started: string): string {
  return t("agents.threads.label", { time: started, key: thread.thread_key });
}
