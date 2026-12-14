// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An assistant conversation's run, told apart from work waiting on a person** (OpenAgenticFramework#594).
 *
 * Every assistant conversation is one long-lived run (`definition.kind = "assistant"`). Between
 * messages that run sits in `waiting` — waiting for the person's next message, or paused after an
 * idle spell (`status_reason = "paused"`) — and M09's `waiting` reads "Needs you" on the
 * badge. With nothing in Needs you, that reads as stuck work. So a waiting assistant run is a
 * conversation **unless it has an open pending action**, and only then is it waiting on a person.
 *
 * What is decided here, and why:
 * - **Open pending action first.** An assistant change awaiting approval is a real wait on a person;
 *   it keeps "Needs you" and is answered in place (oaf-ui#108). The question is asked of the service
 *   (`listPendingActions?run_id=&status=open`), never guessed from the run.
 * - **Until that answer arrives, or if it cannot be had, the run keeps M09's own word.** Saying
 *   "only a conversation" without having looked would hide a real approval.
 * - **The conversation is found by its run.** M9 names every assistant run's definition as the one
 *   assistant (`id: "assistant"`), so the run does not say which conversation it is. The person's own
 *   conversations (`listConversations`, narrowed by the mode the run was started with) are read and
 *   matched on `run_id`. One that is not found — somebody else's, or past the pages read — gets the
 *   wording without a link rather than a link to the wrong place.
 */
import { useQuery } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import type { components } from "../../api/schema";
import type { Run, RunStatus } from "../../api/runs";
import { useApi } from "../../api/react";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { RunStatusBadge } from "./runStatus";

type Conversation = components["schemas"]["Conversation"];
type Mode = Conversation["mode"];

const MODES: readonly Mode[] = ["onboarding", "build_agent", "change_agent", "explain", "build_workflow", "change_workflow"];

/** `listConversations` allows 1..200; this many pages is the most read looking for one run. */
export const CONVERSATION_PAGE = 200;
export const CONVERSATION_PAGES = 5;

/** An assistant conversation's run (M15's long-lived run). */
export function isConversationRun(run: { definition: { kind: string } }): boolean {
  return run.definition.kind === "assistant";
}

/** How many `run.pending_action.*` events a run has had: each one may raise or close what it waits on. */
export function pendingEventsOf(events: readonly { type: string }[]): number {
  return events.filter((e) => e.type.startsWith("run.pending_action.")).length;
}

/** How often a waiting run's open pending action is asked again while nothing else says it changed. */
export const OPEN_ACTION_REFRESH_MS = 10_000;

/**
 * The run's open pending action, if it has one: `undefined` while unknown (loading, or the read was
 * refused), `null` when the service says there is none. Asked only while `enabled`; asked again
 * whenever the run's status or `seen` changes (the run page passes how many pending-action events it
 * has read, so an action raised or answered while the run stays `waiting` is picked up at once), and
 * every `OPEN_ACTION_REFRESH_MS` otherwise (the runs list has no events to watch).
 */
export function useOpenAction(runId: string, status: RunStatus, enabled: boolean, seen = 0): string | null | undefined {
  const client = useApi();
  const query = useQuery({
    queryKey: ["pending-actions", "open-of-run", runId, status, seen],
    enabled,
    refetchInterval: enabled ? OPEN_ACTION_REFRESH_MS : false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/pending-actions", { params: { query: { run_id: runId, status: "open", limit: 1 } } });
      if (!data) throw error;
      return data.items[0]?.id ?? null;
    },
  });
  return enabled && query.isSuccess ? query.data : undefined;
}

/** Where a conversation is carried on, by its mode; `null` for one with no page of its own. */
export function conversationPath(conversation: Pick<Conversation, "id" | "mode">): string | null {
  const id = encodeURIComponent(conversation.id);
  switch (conversation.mode) {
    case "build_agent":
    case "change_agent":
      return `/agents/build/${id}`;
    case "build_workflow":
    case "change_workflow":
      return `/workflows/build/${id}`;
    case "onboarding":
      // The onboarding conversation lives in the assistant's place on Home.
      return "/";
    case "explain":
      // An explanation opens beside what it explains (its page keeps it for the visit); no address reopens it.
      return null;
  }
}

/** The mode the run was started with (`input.mode`, as M15 starts it), when it is one M15 declares. */
function modeOf(run: Run): Mode | undefined {
  const mode = (run.input as { mode?: unknown } | null)?.mode;
  return typeof mode === "string" && (MODES as readonly string[]).includes(mode) ? (mode as Mode) : undefined;
}

/** The person's own conversation this run carries, or `null` when it is not among them. */
export function useConversationOf(run: Run, enabled: boolean): Conversation | null | undefined {
  const client = useApi();
  const mode = modeOf(run);
  const query = useQuery({
    queryKey: ["assistant", "conversation-of-run", run.id],
    enabled,
    staleTime: Infinity,
    queryFn: async () => {
      let cursor: string | undefined;
      for (let page = 0; page < CONVERSATION_PAGES; page += 1) {
        const { data, error } = await client.GET("/v1/assistant/conversations", { params: { query: { mode, limit: CONVERSATION_PAGE, cursor } } });
        if (!data) throw error;
        const found = data.items.find((c) => c.run_id === run.id);
        if (found) return found;
        if (!data.next_cursor) return null;
        cursor = data.next_cursor;
      }
      return null;
    },
  });
  if (!enabled) return undefined;
  if (query.isError) return null;
  return query.isSuccess ? query.data : undefined;
}

/**
 * A run's status badge that knows an idle conversation from a wait on a person. `openAction` is the
 * answer of `useOpenAction`; the badge carries the exact status as `data-run-status` either way.
 */
export function ConversationAwareBadge({ run, openAction }: { run: { status: RunStatus; definition: { kind: string } }; openAction: string | null | undefined }) {
  const t = useT();
  const idle = isConversationRun(run) && run.status === "waiting" && openAction === null;
  return (
    <span data-run-status={run.status} data-conversation={idle ? "idle" : undefined} className="inline-flex">
      {idle ? <StatusBadge state="waiting" icon={MessageCircle} label={t("runs.conversation.badge")} /> : <RunStatusBadge status={run.status} />}
    </span>
  );
}
