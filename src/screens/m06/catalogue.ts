// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The catalogues the profile picks from: providers and their models (M04), tools (M05), and the
 * workspace's members (M01, for the lock holder's name). Each is read once per screen and cached
 * under the key the other screens use for the same read.
 */
import { useQuery } from "@tanstack/react-query";
import { MAX_PAGES as WALK_MAX_PAGES, walkPages } from "../../api/paging";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";

// Query keys shared with Try an agent, kept here so that screen can load on demand.
export const PROVIDERS_KEY = ["providers"] as const;
export const modelsKey = (providerId: string) => ["provider-models", providerId] as const;

export type ToolSummary = components["schemas"]["ToolSummary"];
export type Member = components["schemas"]["Member"];

/** Every list here takes the kernel's page parameters (1..200). */
const PAGE = 100;

export function useProviders() {
  const client = useApi();
  return useQuery({
    queryKey: PROVIDERS_KEY,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/providers", { params: { query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
}

export function useProviderModels(providerId: string | null) {
  const client = useApi();
  return useQuery({
    queryKey: modelsKey(providerId ?? ""),
    enabled: providerId !== null && providerId !== "",
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/providers/{provider_id}/models", {
          params: { path: { provider_id: providerId! }, query: { limit: PAGE, cursor } },
        });
        if (!data) throw error;
        return data;
      }, WALK_MAX_PAGES),
  });
}

export const TOOLS_KEY = ["tools"] as const;

export function useTools(enabled = true) {
  const client = useApi();
  return useQuery({
    queryKey: TOOLS_KEY,
    enabled,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/tools", { params: { query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
}

/**
 * The published agents this one may use as tools (`child_agents`, oaf-ui#58), newest name first.
 *
 * **Published only, and this agent never itself.** `publishAgent` pins each child at its live
 * version, so a draft cannot be one, and an agent naming itself is a cycle. Offering either would
 * put the refusal after the choice.
 *
 * Under the `["agents", …]` prefix the list screen and the profile's own save already invalidate,
 * so publishing or renaming an agent elsewhere does not leave a stale picker here.
 */
export const CHILD_AGENTS_KEY = ["agents", "published"] as const;

export function usePublishedAgents(enabled: boolean) {
  const client = useApi();
  return useQuery({
    queryKey: CHILD_AGENTS_KEY,
    enabled,
    queryFn: async () => {
      const all = await walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/agents", { params: { query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }, WALK_MAX_PAGES);
      return all.filter((agent) => agent.state === "published");
    },
  });
}

export const MEMBERS_KEY = ["members"] as const;

/**
 * The workspace's members by user id. Only the lock banner asks, and only for a name: a refusal (a
 * role that may not list members) leaves the banner with "another member" rather than an id.
 */
export function useMemberNames(enabled: boolean) {
  const client = useApi();
  return useQuery({
    queryKey: MEMBERS_KEY,
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const members = await walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/members", { params: { query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      });
      return new Map(members.map((m: Member) => [m.user_id, m.name]));
    },
  });
}
