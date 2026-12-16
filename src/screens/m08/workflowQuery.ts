// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The read of one workflow the page, the builder's embedded editor and the lock all share. */
import type { useApi } from "../../api/react";
import { workflowKey, type Workflow } from "./workflows";

export interface Loaded {
  workflow: Workflow;
  /** The ETag it came with (revision and lock): what the viewer's poll sends as `If-None-Match`. */
  etag: string | null;
}

/**
 * The editor's read of one workflow, as query options: the builder reads the same cache entry (the
 * revision a request was asked at is compared with it), which every save of the editor updates.
 */
export function workflowQuery(client: ReturnType<typeof useApi>, workflowId: string) {
  return {
    queryKey: workflowKey(workflowId),
    retry: false,
    queryFn: async (): Promise<Loaded> => {
      // Never from the browser's cache: a revalidation the service answers 304 for keeps the body
      // read before, and a test ending moves neither the revision nor the lock (#779).
      const { data, error, response } = await client.GET("/v1/workflows/{workflow_id}", { params: { path: { workflow_id: workflowId } }, cache: "no-store" });
      if (!data) throw error;
      return { workflow: data, etag: response.headers.get("etag") };
    },
  };
}
