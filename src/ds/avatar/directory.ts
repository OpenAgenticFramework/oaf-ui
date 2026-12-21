// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Agent names by id**, for a place that holds only an agent's id (a workflow's agent step keeps
 * `settings.agent_id`). `listAgents` answers only the agents the person may read, so an agent missing
 * from it has no name here and the place shows what it showed before; nothing is read by id, so no
 * refusal is ever asked for (the same rule as the runs list's `readable.ts`).
 *
 * The list is read once, when the first such place is drawn, and shared by every place through the
 * query cache; a page that shows no agent step never reads it.
 */
import { useQuery } from "@tanstack/react-query";
import type { ApiClient } from "../../api/client";

/** `listAgents` allows 1..200 a page. */
const PAGE = 200;
/** Pages read at most: far past any workspace. */
const PAGES = 25;

export const AGENT_DIRECTORY_KEY = ["agent-directory"] as const;

type Page = { items: { id: string; name: string }[]; next_cursor?: string | null };

export async function readAgentDirectory(client: ApiClient): Promise<ReadonlyMap<string, string>> {
  const names = new Map<string, string>();
  let cursor: string | undefined;
  for (let n = 0; n < PAGES; n += 1) {
    const { data, error } = await client.GET("/v1/agents", { params: { query: { limit: PAGE, cursor } } });
    if (!data) throw error;
    const page = data as Page;
    for (const item of page.items) names.set(item.id, item.name);
    // A page may come back short and still go on: only the cursor says whether there is more.
    if (!page.next_cursor) break;
    cursor = page.next_cursor;
  }
  return names;
}

/** The name of the agent `id` when the person may read it; `undefined` while reading or otherwise. */
export function useAgentName(client: ApiClient, id: string): string | undefined {
  const query = useQuery({
    queryKey: AGENT_DIRECTORY_KEY,
    queryFn: () => readAgentDirectory(client),
    staleTime: 60_000,
    retry: false,
    retryOnMount: false,
  });
  return query.data?.get(id);
}
