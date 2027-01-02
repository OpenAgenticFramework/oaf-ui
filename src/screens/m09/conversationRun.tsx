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
import { useEffect } from "react";
import { CheckCircle2, LoaderCircle, MessageCircle } from "lucide-react";
import type { components } from "../../api/schema";
import type { Run, RunStatus } from "../../api/runs";
import { notFoundYet, readPage } from "../../api/paging";
import { useApi } from "../../api/react";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { RunStatusBadge } from "./runStatus";

addCatalogue(runsScreenWords);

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

/**
 * Whether a run may have a card open for a person: a waiting run, and a running one that has had a
 * pending-action event, since a site card (`host_access`, OpenAgenticFramework#55) never holds its run.
 */
export function asksAPerson(status: RunStatus, seen: number): boolean {
  return status === "waiting" || (status === "running" && seen > 0);
}

/** How often a waiting run's open pending action is asked again while nothing else says it changed. */
export const OPEN_ACTION_REFRESH_MS = 10_000;

/** A spaced read stops doubling its wait at this many times the base wait (10 s doubles up to a minute). */
export const OPEN_ACTION_BACKOFF_CAP = 6;

/**
 * How a list of waiting rows asks again (oaf-ui#156, R2a): only while the row is in view, and each wait
 * longer than the last (starting over when the run's status changes). A row out of view is not asked
 * again; it is asked once when it comes back into view if its answer has gone stale. `baseMs` is the first wait (default
 * `OPEN_ACTION_REFRESH_MS`).
 */
export interface SpacedReads {
  inView: boolean;
  baseMs?: number;
}

/**
 * The wait before a spaced read asks again, after `reads` answers: the base wait, doubling with each
 * answer that came since the question was last changed (a new status or event count is a new question
 * and starts over), up to `OPEN_ACTION_BACKOFF_CAP` times the base.
 */
export function spacedWaitMs(reads: number, baseMs = OPEN_ACTION_REFRESH_MS): number {
  const doublings = Math.max(0, reads - 1);
  return Math.min(baseMs * 2 ** Math.min(doublings, 8), baseMs * OPEN_ACTION_BACKOFF_CAP);
}

/** What one read of a run's open action found: its id (or none) and whether the read went all the way. */
interface OpenAnswer {
  id: string | null;
  known: boolean;
}

/**
 * The run's open pending action, if it has one: `undefined` while unknown (loading, the read was
 * refused, or the requests still went on past the empty pages read), `null` when the service says
 * there is none. Asked only while `enabled`; asked again whenever the run's status or `seen` changes
 * (the run page passes how many pending-action events it has read, so an action raised or answered
 * while the run stays `waiting` is picked up at once), and every `OPEN_ACTION_REFRESH_MS` otherwise
 * (the runs list has no events to watch). With `spaced`, the runs list's way: only while in view, and
 * each wait longer than the last (`SpacedReads`).
 *
 * With `children`, a run with no open action of its own is asked about **its waiting steps' runs**
 * too (oaf-ui#142, A2): a workflow run waits (`wait_kind: "child"`) while an agent step runs, and an
 * approval that step asks for belongs to the step's run, not the workflow's. So the workflow needs a
 * person only when one of those has an open action; otherwise it is waiting for a step to finish.
 */
export function useOpenAction(runId: string, status: RunStatus, enabled: boolean, seen = 0, opts: { children?: boolean; spaced?: SpacedReads } = {}): string | null | undefined {
  const client = useApi();
  const children = opts.children === true;
  const spaced = opts.spaced;
  const baseMs = spaced?.baseMs ?? OPEN_ACTION_REFRESH_MS;
  const query = useQuery<OpenAnswer>({
    queryKey: ["pending-actions", "open-of-run", runId, status, seen, ...(children ? ["children"] : [])],
    enabled,
    refetchInterval: !enabled ? false : !spaced ? OPEN_ACTION_REFRESH_MS : spaced.inView ? (q) => spacedWaitMs(q.state.dataUpdateCount + q.state.errorUpdateCount, baseMs) : false,
    // Each read steps over empty pages with more after them (`readPage`): an open action, or a waiting
    // step, behind one is still found, and a run waiting on a person is not taken for one waiting on a step.
    // Past the bound a list that still goes on is not "none": the answer is unknown (`known: false`).
    queryFn: async (query): Promise<OpenAnswer> => {
      let known = true;
      const openOf = async (id: string) => {
        const page = await readPage(
          async (cursor, signal) => {
            const { data, error } = await client.GET("/v1/pending-actions", { params: { query: { run_id: id, status: "open", limit: 1, cursor } }, signal });
            if (!data) throw error;
            return data;
          },
          undefined,
          { query },
        );
        if (notFoundYet(page)) known = false;
        return page.items[0]?.id ?? null;
      };
      const own = await openOf(runId);
      if (own !== null || !children) return { id: own, known };
      const waiting = await readPage(
        async (cursor, signal) => {
          const { data, error } = await client.GET("/v1/runs", { params: { query: { parent_run_id: runId, status: "waiting", limit: WAITING_STEPS, cursor } }, signal });
          if (!data) throw error;
          return data;
        },
        undefined,
        { query },
      );
      if (notFoundYet(waiting)) known = false;
      for (const step of waiting.items) {
        const found = await openOf(step.id);
        if (found !== null) return { id: found, known: true };
      }
      return { id: null, known };
    },
  });
  // A row that was out of view while its answer aged is asked again as it comes back into view.
  const { refetch, dataUpdatedAt } = query;
  const inView = spaced?.inView;
  useEffect(() => {
    if (enabled && inView === true && dataUpdatedAt > 0 && Date.now() - dataUpdatedAt >= baseMs) void refetch();
  }, [enabled, inView, baseMs, dataUpdatedAt, refetch]);
  if (!enabled || !query.isSuccess) return undefined;
  return query.data.known ? query.data.id : undefined;
}

/** How many of a run's waiting step runs are asked about: a run waits on a handful at most. */
export const WAITING_STEPS = 10;

/** What a waiting run waits on: a person, the person's next message (a conversation), or one of its steps. */
export type WaitOn = "person" | "conversation" | "step";

/**
 * What the latest `run.run.waiting` says it waits on, before the service has been asked: a pending
 * action is a person; a step's run, a timer or an event is not. `undefined` when it does not say.
 */
export function waitHintOf(events: readonly { type: string; payload?: unknown }[]): "person" | "step" | undefined {
  const last = [...events].reverse().find((e) => e.type === "run.run.waiting");
  const p = (last?.payload ?? {}) as { wait_kind?: unknown; pending_action_id?: unknown };
  if (typeof p.pending_action_id === "string" && p.pending_action_id !== "") return "person";
  if (p.wait_kind === "pending_action") return "person";
  if (p.wait_kind === "child" || p.wait_kind === "timer" || p.wait_kind === "event") return "step";
  return undefined;
}

/**
 * What `run` waits on while it is `waiting`, `undefined` otherwise or while it is not known. The
 * service is asked (`useOpenAction`, with the steps' runs for anything but a conversation); until it
 * answers, the run's own events may say (`waitHintOf`). Unknown keeps M09's word, "Needs you":
 * saying "only a step" without having looked would hide a real approval.
 */
export function useWaitOn(
  run: { id: string; status: RunStatus; definition: { kind: string } } | undefined,
  events: readonly { type: string; payload?: unknown }[] = [],
  opts: { spaced?: SpacedReads } = {},
): WaitOn | undefined {
  const waiting = run?.status === "waiting";
  const conversation = run !== undefined && isConversationRun(run);
  const open = useOpenAction(run?.id ?? "", run?.status ?? "queued", waiting, pendingEventsOf(events), { children: !conversation, spaced: opts.spaced });
  if (!waiting) return undefined;
  if (typeof open === "string") return "person";
  if (open === null) return conversation ? "conversation" : "step";
  return conversation ? undefined : waitHintOf(events);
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
  const waiting = run.status === "waiting" && openAction === null;
  return <WaitAwareBadge status={run.status} waitOn={waiting ? (isConversationRun(run) ? "conversation" : "step") : undefined} />;
}

/**
 * A run's status badge that says "Needs you" only when a person has something to answer
 * (oaf-ui#142, A2). A conversation between messages reads as the conversation; a run waiting for one
 * of its steps (a workflow while its agent step works) reads "Working", which is what it is doing, and
 * `data-waiting-on="step"` keeps the exact case for a test. Anything else is M09's status as it stands.
 */
export function WaitAwareBadge({ status, waitOn, answered = false }: { status: RunStatus; waitOn: WaitOn | undefined; answered?: boolean }) {
  const t = useT();
  const idle = status === "waiting" && waitOn === "conversation";
  const step = status === "waiting" && waitOn === "step";
  // The answer is on screen and the run is only wrapping up (`answeredBeforeOver`): "Finishing", not
  // "Working" over an answer (oaf-ui#144, A9). `data-answered` keeps the exact case for a test.
  const finishing = answered && !idle && !step && (status === "running" || status === "starting");
  return (
    <span data-run-status={status} data-conversation={idle ? "idle" : undefined} data-waiting-on={step ? "step" : undefined} data-answered={finishing ? "" : undefined} className="inline-flex">
      {finishing ? (
        <StatusBadge state="running" icon={CheckCircle2} label={t("runs.run.finishing")} />
      ) : idle ? (
        <StatusBadge state="waiting" icon={MessageCircle} label={t("runs.conversation.badge")} />
      ) : step ? (
        <StatusBadge state="running" icon={LoaderCircle} label={t("runs.status.running")} />
      ) : (
        <RunStatusBadge status={status} />
      )}
    </span>
  );
}

/**
 * A listed run's status, wait-aware (`useWaitOn`, without events): what the workflow pages' run rows and
 * last-run cells show, so they say "Needs you" only when a person has something to answer (oaf-ui#142).
 */
export function RunStatusCell({ run }: { run: { id: string; status: RunStatus; definition: { kind: string } } }) {
  return <WaitAwareBadge status={run.status} waitOn={useWaitOn(run)} />;
}
