// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An agent's robot seed when the place's own lists do not have it.** An agent has one robot everywhere, so a place
 * never draws the id's robot for an agent that has a seed of its own: it waits for the seed.
 *
 * A place reads the agent the way it already does (the agent itself, the agent directory `directory.ts`, the readable
 * lists `readable.ts`) and, while that read is out, tells `AgentRobotAvatar` it is `pending` (the empty tile). For an
 * id its lists do not have (an agent the person may not read, or a deleted one), the avatar asks `lookupAgentRobots`,
 * which answers the seed of any agent of the workspace. The ids asked in one moment go in one request (batched over a
 * tick, at most `LOOKUP_MAX` a request), and each answer is kept like the directory's.
 *
 * Until the lookup answers, the avatar is its empty tile, so no robot shows and then changes. An id it does not know,
 * a lookup that fails, or an id that is not a well-formed agent id (never sent: the API would refuse the whole
 * request), draws the robot of the id: the seed of every agent made before seeds were stored.
 */
import { useQuery } from "@tanstack/react-query";
import type { ApiClient } from "../../api/client";

/** The ids one lookup asks at most. */
export const LOOKUP_MAX = 100;

export const AGENT_ROBOT_KEY = ["agent-robot"] as const;

/** A well-formed agent id (oaf-kernel `parse_id`): the lookup refuses the whole request for one that is not. */
const AGENT_ID = /^agt_[0-9a-f]{32}$/;

/** Whether the lookup may be asked about `id`; any other id draws the robot of the id. */
export function lookable(id: string): boolean {
  return AGENT_ID.test(id);
}


/** The seeds of `ids`, as the lookup answered them; an id it does not know is absent. */
export async function lookupAgentRobots(client: ApiClient, ids: readonly string[]): Promise<Map<string, string>> {
  const { data, error } = await client.POST("/v1/agents/robots", { body: { ids: [...ids] } });
  if (!data) throw error ?? new Error("robot lookup refused");
  return new Map(data.items.map((item) => [item.id, item.avatar_seed]));
}

type Waiting = { resolve: (seed: string | null) => void; reject: (reason: unknown) => void };

/** The ids waiting for the next lookup, per client. */
const queues = new WeakMap<ApiClient, Map<string, Waiting[]>>();

/** The seed of `id` from the next batched lookup; `null` when the lookup does not know it. */
export function loadAgentRobot(client: ApiClient, id: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    let queue = queues.get(client);
    if (!queue) {
      queue = new Map();
      queues.set(client, queue);
      setTimeout(() => void flush(client), 0);
    }
    queue.set(id, [...(queue.get(id) ?? []), { resolve, reject }]);
  });
}

async function flush(client: ApiClient) {
  const queue = queues.get(client);
  queues.delete(client);
  if (!queue) return;
  const ids = [...queue.keys()];
  for (let at = 0; at < ids.length; at += LOOKUP_MAX) {
    const part = ids.slice(at, at + LOOKUP_MAX);
    try {
      const seeds = await lookupAgentRobots(client, part);
      for (const id of part) for (const w of queue.get(id)!) w.resolve(seeds.get(id) ?? null);
    } catch (reason) {
      for (const id of part) for (const w of queue.get(id)!) w.reject(reason);
    }
  }
}

/**
 * The seed of agent `agentId` from the lookup: `undefined` while it is not known yet (draw the empty tile), `null`
 * when the robot is the id's (the lookup does not know it, or failed), else the seed.
 */
export function useAgentRobot(client: ApiClient, agentId: string, enabled = true): string | null | undefined {
  const lookup = useQuery({
    queryKey: [...AGENT_ROBOT_KEY, agentId],
    queryFn: () => loadAgentRobot(client, agentId),
    enabled: enabled && lookable(agentId),
    staleTime: 60_000,
    retry: false,
    retryOnMount: false,
  });
  if (!enabled || !lookable(agentId)) return null;
  if (lookup.isSuccess) return lookup.data;
  if (lookup.isError) return null;
  return undefined;
}
