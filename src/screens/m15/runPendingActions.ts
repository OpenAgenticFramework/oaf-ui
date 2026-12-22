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
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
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
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/pending-actions", { params: { query: { run_id: runId, status: "open", limit: 50 } } });
      if (!data) throw error;
      return data.items;
    },
  });
}
