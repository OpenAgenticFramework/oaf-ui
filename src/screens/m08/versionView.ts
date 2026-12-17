// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An older version, opened to be read** (test pass, WF-6): the Versions tab can open any published version
 * of the workflow in the page itself, read-only. This is what the page and the tab share:
 *
 * - The address names it (`?version=2`, next to `?tab=versions`), so a reload or a shared link opens the same
 *   one: `versionFromUrl`, `writeVersionToUrl`.
 * - `useWorkflowVersion` reads it (`getWorkflowVersion`): the frozen graph and settings, who published it and
 *   when. The canvas and the panel read the same key, so it is one request.
 */
import { useQuery } from "@tanstack/react-query";
import { useApi } from "../../api/react";

/** The version the address names (`?version=`), if it is a whole number from 1 up. */
export function versionFromUrl(search: string): number | null {
  const raw = new URLSearchParams(search).get("version");
  if (raw === null || !/^[1-9]\d{0,8}$/.test(raw)) return null;
  return Number(raw);
}

/** The version the page opens from the address: a run named (`?run=`) wins, as it does for the tab (`tabFromUrl`). */
export function versionToRead(search: string): number | null {
  return new URLSearchParams(search).get("run") ? null : versionFromUrl(search);
}

/** Writes the version opened into the address (or takes it out), keeping `?tab=`: no new history entry. */
export function writeVersionToUrl(version: number | null): void {
  const url = new URL(window.location.href);
  if (version !== null) url.searchParams.set("version", String(version));
  else url.searchParams.delete("version");
  window.history.replaceState(window.history.state, "", url);
}

export function workflowVersionKey(workflowId: string, version: number) {
  return ["workflow-version", workflowId, version] as const;
}

/** One published version as the service holds it: immutable, so read once. A refusal is kept to be shown. */
export function useWorkflowVersion(workflowId: string, version: number | null) {
  const client = useApi();
  return useQuery({
    queryKey: workflowVersionKey(workflowId, version ?? 0),
    enabled: version !== null,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}/versions/{version}", { params: { path: { workflow_id: workflowId, version: version! } } });
      if (!data) throw error;
      return data;
    },
  });
}
