// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Agent names, robots and pictures by id**, for a place that holds only an agent's id (a workflow's agent step keeps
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

type Page = {
  items: { id: string; name: string; avatar_seed?: string; avatar_file_id?: string | null; state?: "draft" | "published"; current_version?: number | null }[];
  next_cursor?: string | null;
};

/**
 * What the directory knows of one agent: its name, its robot's seed, its uploaded picture's file id when it has
 * one, whether it is published, and the version that runs (`current_version`, `null` for a draft).
 */
export interface DirectoryEntry {
  name: string;
  /** `avatar_seed`; `null` only from an older API, and then the robot is the id's. */
  robotSeed: string | null;
  pictureFileId: string | null;
  published: boolean;
  version: number | null;
}

export async function readAgentDirectory(client: ApiClient): Promise<ReadonlyMap<string, DirectoryEntry>> {
  const names = new Map<string, DirectoryEntry>();
  let cursor: string | undefined;
  for (let n = 0; n < PAGES; n += 1) {
    const { data, error } = await client.GET("/v1/agents", { params: { query: { limit: PAGE, cursor } } });
    if (!data) throw error;
    const page = data as Page;
    for (const item of page.items) names.set(item.id, {
        name: item.name,
        robotSeed: item.avatar_seed || null,
        pictureFileId: item.avatar_file_id || null,
        published: item.state === "published",
        version: item.current_version ?? null,
      });
    // A page may come back short and still go on: only the cursor says whether there is more.
    if (!page.next_cursor) break;
    cursor = page.next_cursor;
  }
  return names;
}

/**
 * The whole directory, read once and shared (see above); `data` is `undefined` while reading, after a failure, or
 * while not `enabled` (no client, or a place that has no agent to name). `fresh` reads it again each time the caller
 * mounts, for a place that acts on what is published (the workflow step's agent picker: an agent published a moment
 * ago must not still show under Drafts); the shared copy shows meanwhile.
 */
export function useAgentDirectory(client: ApiClient | undefined, enabled = true, fresh = false) {
  return useQuery({
    queryKey: AGENT_DIRECTORY_KEY,
    queryFn: () => readAgentDirectory(client!),
    enabled: enabled && client !== undefined,
    staleTime: 60_000,
    refetchOnMount: fresh ? "always" : true,
    retry: false,
    retryOnMount: false,
  });
}

/** The agent `id` when the person may read it; `undefined` while reading or otherwise. */
export function useAgentEntry(client: ApiClient, id: string): DirectoryEntry | undefined {
  return useAgentDirectory(client).data?.get(id);
}

/** The name of the agent `id` when the person may read it; `undefined` while reading or otherwise. */
export function useAgentName(client: ApiClient, id: string): string | undefined {
  return useAgentEntry(client, id)?.name;
}
