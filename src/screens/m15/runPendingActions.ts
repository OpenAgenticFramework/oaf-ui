// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The open requests of an assistant's run, kept current** (oaf-ui#112, oaf-ui#116): the one read
 * both builders show their approval cards from, so the agent and workflow builders cannot drift
 * apart again.
 *
 * A request can appear with no tool call completed beside it: a tool approval (`agents.create`,
 * `workflows.create`, publish) waits *before* its call runs, so the live log does not move. The open
 * requests are therefore read again on every `run.pending_action.*` event of the run (created,
 * answered, expired), whenever the caller says the other panes moved, and on a timer while the run
 * is still going. Without the last two a card showed only after a reload. While the run's events
 * arrive on its stream, each such event is heard at once, so the timer is only a net and runs slower.
 */
import { type QueryFunctionContext, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { readPage } from "../../api/paging";
import { useApi } from "../../api/react";
import type { RunEvent } from "../../api/runs";
import { PENDING_KEY } from "../m09/PendingActions";

/** How often the open requests are read again while the assistant's run is still going. */
export const PENDING_POLL_MS = 3000;
/** The same, while the run's events arrive on its stream: a request is heard from its event at once. */
export const PENDING_STREAM_POLL_MS = 15_000;

export function useRunPendingActions(runId: string, opts: { events: readonly RunEvent[]; moved: number; stopped: boolean; streaming?: boolean; pollMs?: number }) {
  const client = useApi();
  const asked = useMemo(() => opts.events.filter((e) => e.type.startsWith("run.pending_action.")).length, [opts.events]);
  return useQuery({
    queryKey: [...PENDING_KEY, "run", runId, opts.moved, asked],
    placeholderData: (previous) => previous,
    refetchInterval: opts.stopped ? false : (opts.pollMs ?? (opts.streaming ? PENDING_STREAM_POLL_MS : PENDING_POLL_MS)),
    // An empty page with more after it is read on from (`readPage`): an open request is not missed.
    queryFn: async (query: QueryFunctionContext) => {
      const page = await readPage(
        async (cursor, signal) => {
          const { data, error } = await client.GET("/v1/pending-actions", { params: { query: { run_id: runId, status: "open", limit: 50, cursor } }, signal });
          if (!data) throw error;
          return data;
        },
        undefined,
        { query },
      );
      return page.items;
    },
  });
}

/**
 * **A publish approved and not yet carried out** (oaf-ui#170): the run's approved request to publish `agentId`
 * whose call has not been used yet (M09: approved with `used_at` null). It is data, so the builder says
 * "Publishing…" however the publish was approved: from its own card, or from the Needs you page. A publish the
 * platform refused leaves its approval unused (a retry after a fix may use it); its refused call in the log ends
 * it. Read again on every `run.pending_action.*` event of the run and whenever the log moves (the publish call
 * shows there), and on the poll while one is found. Lists come newest first; a build run asks only a few times,
 * so one page holds it.
 */
export function useQueuedPublish(
  runId: string,
  agentId: string | null,
  opts: { events: readonly RunEvent[]; moved: number; stopped: boolean; refused: ReadonlySet<string>; pollMs?: number },
): boolean {
  const client = useApi();
  const asked = useMemo(() => opts.events.filter((e) => e.type.startsWith("run.pending_action.")).length, [opts.events]);
  const read = useQuery<readonly Answered[]>({
    queryKey: [...PENDING_KEY, "run", runId, "approved", opts.moved, asked],
    enabled: agentId !== null && !opts.stopped,
    placeholderData: (previous) => previous,
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/pending-actions", { params: { query: { run_id: runId, status: "approved", limit: 50 } }, signal });
      if (!data) throw error;
      return data.items;
    },
    refetchInterval: (query) => (queued(query.state.data, agentId, opts.refused) ? (opts.pollMs ?? PENDING_POLL_MS) : false),
  });
  return !opts.stopped && queued(read.data, agentId, opts.refused);
}

type Answered = { id: string; confirms?: { operation_id: string; target_id: string } | null; used_at?: string | null };

/** An approved, unused publish of `agentId` whose last call was not refused (a refused one is over: `refusedApprovals`). */
function queued(items: readonly Answered[] | undefined, agentId: string | null, refused: ReadonlySet<string>): boolean {
  return agentId !== null && !!items?.some((a) => a.confirms?.operation_id === "publishAgent" && a.confirms.target_id === agentId && !a.used_at && !refused.has(a.id));
}
