// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** One retained version of an agent, read once: a version is immutable (`getAgentVersion`). */
import { useQuery } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import { versionKey, type AgentVersion } from "./profile";

export function useAgentVersion(agentId: string, version: number | null | undefined) {
  const client = useApi();
  return useQuery({
    queryKey: versionKey(agentId, version ?? 0),
    enabled: version != null,
    // A version is immutable: once read, it never needs reading again.
    staleTime: Infinity,
    queryFn: async (): Promise<AgentVersion> => {
      const { data, error } = await client.GET("/v1/agents/{agent_id}/versions/{version}", {
        params: { path: { agent_id: agentId, version: version! } },
      });
      if (!data) throw error;
      return data;
    },
  });
}
