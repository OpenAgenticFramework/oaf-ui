// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **"Needs you" on the agent page's ribbon** (slice C3b; COMPONENTS.md: "Needs you" is the one status
 * for a run waiting for a person): whether a run of this agent is waiting for somebody, read **only
 * from what the page has already read** — the runs lists in the query cache (the Runs tab, Home's and
 * the runs screen's lists when the person came from there). No request is made for it: when nothing
 * has read this agent's runs yet, the flag is simply not shown.
 */
import { useQueryClient, type Query } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";

interface RunRow {
  status?: unknown;
  definition?: { kind?: unknown; id?: unknown } | null;
}

/** A cached runs list (`["runs", …]`, a page with `items`) holding a waiting run of `agentId`. */
export function holdsWaitingRun(query: Pick<Query, "queryKey" | "state">, agentId: string): boolean {
  if (query.queryKey[0] !== "runs") return false;
  const data = query.state.data as { items?: unknown } | undefined;
  if (!data || !Array.isArray(data.items)) return false;
  return (data.items as RunRow[]).some((run) => run.status === "waiting" && run.definition?.kind === "agent" && run.definition.id === agentId);
}

export function useNeedsYou(agentId: string, enabled: boolean): boolean {
  const cache = useQueryClient().getQueryCache();
  const subscribe = useCallback((onChange: () => void) => cache.subscribe(onChange), [cache]);
  const read = useCallback(() => enabled && cache.getAll().some((q) => holdsWaitingRun(q, agentId)), [cache, enabled, agentId]);
  return useSyncExternalStore(subscribe, read, read);
}
