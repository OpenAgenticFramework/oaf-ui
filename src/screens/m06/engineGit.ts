// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The two reads the `git` engine setting needs: this release's engines, and the connections its
 * setting may name.
 *
 * **Why these are not in `catalogue.ts`.** `AgentProfile` is imported **statically** by `App.tsx`,
 * so everything it imports is in the first load — and `catalogue.ts` imports `./TryAgent` for two
 * query keys, which drags that screen's sixteen imports (Select, Input, dialog, forms) in with it.
 * Adding one import of `catalogue` to the profile took the first-load bundle from **156.8 KB to
 * 300.2 KB gzip** and failed `check:bundle-size` by 0.2 KB — a 143 KB regression that the budget
 * caught only because it happened to cross the line.
 *
 * So this module imports nothing but the API client and react-query, and the heavy graph stays
 * behind the lazy screens that actually use it.
 */
import { useQuery } from "@tanstack/react-query";
import { MAX_PAGES as WALK_MAX_PAGES, walkPages } from "../../api/paging";
import { useApi } from "../../api/react";

/** Every list here takes the kernel's page parameters (1..200). */
const PAGE = 100;

/**
 * The engines of this release (`listEngines`, M07 section 1), so a screen can offer **only** what
 * the chosen engine declares: `supported_settings` is the whole of what `engine_settings` may name,
 * and publish refuses anything else with `agent.setting_unsupported`.
 */
export function useEngines() {
  const client = useApi();
  return useQuery({
    queryKey: ["engines"],
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/engines", {});
      if (!data) throw error;
      return data;
    },
  });
}

/**
 * The connections the `git` setting may name: kind `github_token` and nothing else.
 *
 * oaf-api refuses a `git` setting naming any other kind (`GIT_CONNECTION_KIND`), so the filter is
 * here rather than in the screen: a picker offering a connection publish will reject puts the
 * refusal in front of the person *after* they have chosen.
 */
export function useGitConnections() {
  const client = useApi();
  return useQuery({
    queryKey: ["connections", "github_token"],
    queryFn: async () => {
      const all = await walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/connections", { params: { query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }, WALK_MAX_PAGES);
      return all.filter((connection) => connection.kind === "github_token");
    },
  });
}
