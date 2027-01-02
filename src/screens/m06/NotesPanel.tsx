// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Notes** on the agent profile (phase 3 Task 4c; design 6.6, M06 *Memory*): the facts the agent's
 * runs chose to keep, through `listAgentNotes` and `deleteAgentNote` (oaf-api#481).
 *
 * - **What a person sees is what the service answers:** the agent-wide notes, and the notes of the
 *   threads **this person owns**, admins included (oaf-api#481 ruling 8). Narrowing to one thread is
 *   offered only for a thread of this person's own (`ThreadsPanel`); another caller's thread would
 *   answer `thread.not_found`.
 * - **Delete** is offered to whoever `listRoles` gives `note.delete` (builder and up), after a
 *   confirmation; a deleted note is gone from the list and from every later run's notes. A refusal
 *   is shown by its key either way, since the role set is a hint and the service decides.
 * - The agent's own notes setting (on or off, agent-wide or per thread) is shown above the list, from
 *   the draft or, for a published agent, from the version it runs.
 *
 * `MemoryTab` puts this and `ThreadsPanel` on one tab.
 */
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { MAX_EMPTY_FOLLOWS, readPage, readsOf } from "../../api/paging";
import { useApi, useMe, useMyActions } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Markdown } from "../../ds/patterns/Markdown";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import feedbackWords from "../../i18n/lazy/agentFeedback.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { Link } from "../../shell/router";
import { NothingHereYet } from "../shared/Pager";
import type { Agent } from "./agents";
import type { AgentVersion } from "./profile";
import { threadLabel, ThreadsPanel, useAgentThreads, type ThreadLabel } from "./ThreadsPanel";

addCatalogue(feedbackWords);
addCatalogue(agentsScreenWords);

export type Note = components["schemas"]["Note"];
type NotePage = components["schemas"]["NotePage"];

/** M06's note deletion action, as `listRoles` names it (`oaf_kernel.contracts.m06_agents`). */
export const NOTE_DELETE = "note.delete";
/** A screenful of notes; `listAgentNotes` allows 1..200. */
export const NOTES_PAGE = 50;
/**
 * The most reads of threads the Memory tab makes for itself on opening: enough to know whose they are.
 * Reads, not pages: a page may take several when empty pages are stepped over (`readPage`). A next page
 * is read only while it fits in what is left, so full pages (50 threads, one read each) stop at 20
 * pages, and a service that answers only empty pages costs at most this many reads.
 */
export const MAX_THREAD_READS = 25;

/**
 * How many times the Memory tab reads a failed next page of conversations again on its own. Past it,
 * the failure is shown with Try again, and each press is one more read.
 */
export const MAX_NEXT_PAGE_RETRIES = 2;

export const notesKey = (agentId: string, threadId: string | null) => ["agent-notes", agentId, threadId] as const;

/** The notes setting in force: the version's for a published agent, the draft's otherwise. */
function notesSetting(agent: Agent, version: AgentVersion | undefined): { notes: boolean; scope: "agent" | "thread" } {
  const memory = agent.state === "published" && version ? version.definition.memory : agent.memory;
  return { notes: memory?.notes ?? false, scope: memory?.notes_scope ?? "agent" };
}

export function NotesPanel({
  agent,
  version,
  thread,
  onClearThread,
  threadLabel,
}: {
  agent: Agent;
  version: AgentVersion | undefined;
  /** One of this person's own threads to narrow to, or `null` for every note they can see. */
  thread: ThreadLabel | null;
  onClearThread(): void;
  /** The label of a thread id a note names when the thread is this person's own, else `null`. */
  threadLabel(threadId: string): string | null;
}) {
  const t = useT();
  const id = useId();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const canDelete = actions.has(NOTE_DELETE);
  const threadId = thread?.id ?? null;
  const notes = useInfiniteQuery({
    queryKey: notesKey(agent.id, threadId),
    retry: false,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page: NotePage) => page.next_cursor ?? undefined,
    queryFn: (query) =>
      readPage(async (cursor, signal) => {
        const { data, error } = await client.GET("/v1/agents/{agent_id}/notes", {
          signal,
          params: { path: { agent_id: agent.id }, query: { limit: NOTES_PAGE, cursor, thread_id: threadId } },
        });
        if (!data) throw error;
        return data;
      }, query.pageParam ?? undefined, { query }),
  });
  const [confirming, setConfirming] = useState<Note | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const setting = notesSetting(agent, version);
  // Filtered here as well as by the service (oaf-api#481 ruling 8): a note is shown only when it is
  // agent-wide or its thread is one of this person's own, whatever a looser answer might carry.
  const items = (notes.data?.pages.flatMap((p) => p.items) ?? []).filter((note) => !note.thread_id || threadLabel(note.thread_id) !== null);

  const remove = async (note: Note) => {
    setBusy(true);
    setError(null);
    try {
      const { error: refused, response } = await client.DELETE("/v1/agents/{agent_id}/notes/{note_id}", {
        params: { path: { agent_id: agent.id, note_id: note.id } },
      });
      if (!response.ok) throw refused;
      setConfirming(null);
      await queryClient.invalidateQueries({ queryKey: ["agent-notes", agent.id] });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby={`${id}-notes`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <div className="grid gap-1">
        <h2 id={`${id}-notes`} className="text-base font-semibold">
          {t("agents.notes.title")}
        </h2>
        <p className="text-sm text-fg-muted" data-testid="notes-setting">
          {setting.notes ? t(`agents.notes.setting_${setting.scope}`) : t("agents.notes.setting_off")}
        </p>
        <p className="text-sm text-fg-muted">{t("agents.notes.visibility")}</p>
      </div>
      {thread && (
        <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
          <span>{t("agents.notes.only_thread", { thread: thread.label })}</span>
          <Button variant="ghost" size="sm" onClick={onClearThread}>
            <X aria-hidden />
            {t("agents.notes.show_all")}
          </Button>
        </div>
      )}
      {notes.isError && <ApiErrorMessage error={asErrorBody(notes.error)} />}
      {notes.isPending && <Loading thing={t("agents.notes.list").toLowerCase()} onRetry={() => void notes.refetch()} />}
      {notes.isSuccess && items.length === 0 && !notes.hasNextPage && <EmptyState titleKey="agents.notes.empty" bodyKey="agent_feedback.notes_empty_body" />}
      {notes.isSuccess && items.length === 0 && notes.hasNextPage && <NothingHereYet />}
      {items.length > 0 && (
        <ul className="grid gap-2" aria-label={t("agents.notes.list")}>
          {items.map((note) => {
            const scope = note.thread_id ? threadLabel(note.thread_id) : null;
            return (
              <li key={note.id} className="grid gap-1 rounded-md border border-border p-3 text-sm" data-testid="note">
                <Markdown source={note.text} compact />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
                  <span>
                    {scope ? t("agents.notes.scope_thread", { thread: scope }) : t("agents.notes.scope_agent")}
                  </span>
                  <time dateTime={note.created_at}>{date.format(new Date(note.created_at))}</time>
                  <Link href={`/runs/${encodeURIComponent(note.run_id)}`} className="text-accent underline-offset-4 hover:underline">
                    {t("agents.notes.from_run")}
                  </Link>
                  {canDelete && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="ml-auto"
                      aria-label={t("agents.notes.delete_named", { text: note.text.slice(0, 60) })}
                      onClick={() => {
                        setError(null);
                        setConfirming(note);
                      }}
                    >
                      <Trash2 aria-hidden />
                      {t("agents.notes.delete")}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {notes.hasNextPage && (
        <Button variant="secondary" size="sm" className="w-fit" busy={notes.isFetchingNextPage} busyLabel={t("ds.busy.loading")} onClick={() => void notes.fetchNextPage()}>
          {t("agents.notes.more")}
        </Button>
      )}
      {confirming && (
        <Dialog open onOpenChange={(open) => !open && !busy && setConfirming(null)}>
          <DialogContent>
            <DialogTitle>{t("agents.notes.delete_title")}</DialogTitle>
            <DialogDescription>{t("agents.notes.delete_body")}</DialogDescription>
            <blockquote className="whitespace-pre-wrap break-words rounded-md border border-border p-3 text-sm">{confirming.text}</blockquote>
            {error && <ApiErrorMessage error={error} />}
            <DialogFooter>
              <Button variant="secondary" onClick={() => setConfirming(null)} disabled={busy}>
                {t("ds.cancel")}
              </Button>
              <Button busy={busy} busyLabel={t("ds.busy.deleting")} onClick={() => void remove(confirming)}>
                <Trash2 aria-hidden />
                {t("agents.notes.delete")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

/** The **Memory** tab: the agent's notes over its threads, both from one read of `listThreads`. */
export function MemoryTab({ agent, version, memberNames }: { agent: Agent; version: AgentVersion | undefined; memberNames: Map<string, string> | undefined }) {
  const t = useT();
  const me = useMe();
  const { i18n } = useTranslation();
  const threads = useAgentThreads(agent.id);
  // Every page of threads (up to a bound on reads), so a note from one of this person's own threads is
  // never filtered out only because its thread sits on a page not read yet. Past the bound, the
  // conversations' own "Show more" reads on, one press at a time. A next page that fails is read again
  // at most `MAX_NEXT_PAGE_RETRIES` times (a failed read adds no reads to count, so the bound on reads
  // alone would not stop it); then the conversations show the failure with Try again.
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = threads;
  const readsMade = threads.data?.pages.reduce((sum, page) => sum + readsOf(page), 0) ?? 0;
  const retries = useRef(0);
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || readsMade + 1 + MAX_EMPTY_FOLLOWS > MAX_THREAD_READS) return;
    if (isFetchNextPageError) {
      if (retries.current >= MAX_NEXT_PAGE_RETRIES) return;
      retries.current += 1;
    } else retries.current = 0;
    void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, readsMade, fetchNextPage]);
  const [thread, setThread] = useState<ThreadLabel | null>(null);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  // Only this person's own threads name notes they can see (oaf-api#481 ruling 8).
  const own = new Map(
    (threads.data?.pages.flatMap((p) => p.items) ?? [])
      .filter((th) => th.creator_user_id === me.user_id)
      .map((th) => [th.id, threadLabel(t, th, date.format(new Date(th.created_at)))]),
  );
  return (
    <div className="grid gap-6">
      <NotesPanel agent={agent} version={version} thread={thread} onClearThread={() => setThread(null)} threadLabel={(tid) => own.get(tid) ?? null} />
      <ThreadsPanel agent={agent} threads={threads} memberNames={memberNames} onShowNotes={setThread} />
    </div>
  );
}
