// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Reading one agent, shared by the agent page, the runs list and the run page.
 *
 * **One `getAgent` per distinct id, cached** (plan 2.3, the runs list): the key is the id alone, so a
 * list of fifty runs of three agents asks three times, and the run page opened from it asks none.
 * Nothing on these screens edits an agent, so an answer does not go stale while they are open.
 */
import { useQuery } from "@tanstack/react-query";
import type { components } from "../../api/schema";
import type { LiveVersionFields } from "../../api/liveVersion";
import { useApi } from "../../api/react";

/** The agent, with the fields #597 adds for changing a published one (read before the pin carries them). */
export type Agent = components["schemas"]["Agent"] & Partial<LiveVersionFields>;
export type AgentSummary = components["schemas"]["AgentSummary"];

export const agentKey = (agentId: string) => ["agent", agentId] as const;

export function useAgent(agentId: string | null) {
  const client = useApi();
  return useQuery({
    queryKey: agentKey(agentId ?? ""),
    enabled: agentId !== null,
    staleTime: Infinity,
    // A refusal (`agent.not_found`: deleted, or not this person's to see) is an answer, not a blip.
    retry: false,
    queryFn: async (): Promise<Agent> => {
      const { data, error } = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agentId! } } });
      if (!data) throw error;
      return data;
    },
  });
}

/**
 * The input an agent or a frozen version declares (M06 `input_schema`, OpenAgenticFramework#593), or
 * `null` when it declares none.
 *
 * Read loosely on purpose: the pinned API document does not carry the field yet, and oaf-api serves
 * it once its side of #593 lands. Until then every agent reads as declaring none and runs with no
 * input; from then on the Run form appears without a UI change. Anything that is not an object is
 * treated as none, which is what the service enforces too.
 */
export function declaredInput(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null) return null;
  const schema = (value as { input_schema?: unknown }).input_schema;
  return typeof schema === "object" && schema !== null && !Array.isArray(schema) ? (schema as Record<string, unknown>) : null;
}

