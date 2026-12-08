// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workspace's models as a choice offers them (M04 section 3): every model `listModels` answers
 * with the capability asked for, and the name of the provider each belongs to.
 *
 * Shared by the assistant's one-time model picker (M15) and the workspace's model settings, so a
 * model the assistant would refuse is left out of both by the same rule: `capability=tools` is
 * asked of the service and then checked on each answer, because a model listed without the flag
 * is one M04 refuses as the assistant's default anyway (`model.capability_missing`).
 *
 * The key sits under `["assistant", ...]` on purpose: adding a provider from the assistant's place
 * invalidates that prefix, and a list held from before the provider existed is exactly the stale
 * answer oaf-ui#120 was about.
 */
import type { ApiClient } from "../../api/client";
import type { components } from "../../api/schema";

export type ModelRef = components["schemas"]["ModelRef"];
type Capability = "tools" | "embeddings";

export interface ModelOptions {
  models: ModelRef[];
  /** Provider id to its name, for every provider listed (a model of an unlisted one shows its id). */
  names: Map<string, string>;
}

/** `listModels` and `listProviders` pages; the caps bound the walks rather than trusting a cursor. */
const PAGE = 200;
const MAX_PAGES = 10;

export const modelOptionsKey = (capability: Capability | null) => ["assistant", "model-options", capability ?? "any"] as const;

export function modelOptionsQuery(client: ApiClient, capability: Capability | null) {
  return {
    queryKey: modelOptionsKey(capability),
    queryFn: async (): Promise<ModelOptions> => {
      const models: ModelRef[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const { data, error } = await client.GET("/v1/models", { params: { query: { capability: capability ?? undefined, limit: PAGE, cursor } } });
        if (!data) throw error;
        for (const m of data.items) {
          // Without a capability, every model that answers: an embedding model answers nothing.
          const offered = capability ? m.capabilities?.[capability] : !m.capabilities?.embeddings;
          if (m.provider_id && offered) models.push({ provider_id: m.provider_id, model_name: m.model_name });
        }
        cursor = data.next_cursor ?? undefined;
        if (!cursor) break;
      }
      const names = new Map<string, string>();
      cursor = undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const listed: { data?: { items: { id: string; name: string }[]; next_cursor?: string | null }; error?: unknown } = await client.GET("/v1/providers", {
          params: { query: { limit: 100, cursor } },
        });
        if (!listed.data) throw listed.error;
        for (const p of listed.data.items) names.set(p.id, p.name);
        cursor = listed.data.next_cursor ?? undefined;
        if (!cursor) break;
      }
      models.sort((a, b) => byName(a.model_name, b.model_name) || byName(names.get(a.provider_id) ?? a.provider_id, names.get(b.provider_id) ?? b.provider_id));
      return { models, names };
    },
  };
}

/**
 * How every model and provider list in the UI is ordered: by the name shown, ignoring case, with
 * numbers compared as numbers (`model-2` before `model-10`). A list in the provider's own order put
 * the model somebody wanted anywhere in hundreds.
 */
const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
export const byName = (a: string, b: string) => collator.compare(a, b);

/** A copy of `items` ordered by `byName` on the name each shows. */
export const sortedByName = <T,>(items: readonly T[], name: (item: T) => string): T[] => [...items].sort((a, b) => byName(name(a), name(b)));

export const sameModel = (a: ModelRef | null | undefined, b: ModelRef | null | undefined) =>
  (!a && !b) || (!!a && !!b && a.provider_id === b.provider_id && a.model_name === b.model_name);

/** `getModelDefaults`, as the workspace's model settings show it. */
export const MODEL_DEFAULTS_KEY = ["model-defaults"] as const;
