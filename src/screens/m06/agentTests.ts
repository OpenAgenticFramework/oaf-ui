// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the tests panel, the test run panel and the publish dialog share (oaf-ui#18): the types of
 * oaf-api#491's agent tests, their cache keys, and the reads every one of them makes.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { walkPages } from "../../api/paging";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { profileKey } from "./profile";

export type AgentTest = components["schemas"]["AgentTest"];
export type AgentTestResult = components["schemas"]["AgentTestResult"];
export type Assertion = AgentTest["assertions"][number];
export type AssertionKind = Assertion["type"];

/** M06's test action, as `listRoles` names it (`oaf_kernel.contracts.m06_agents`): running tests. */
export const AGENT_TEST = "agent.test";

/** `listAgentTests` and `listAgentTestResults` allow 1..200 a page. */
const PAGE = 200;
/** How often outcomes still pending are read again while a run of tests is in flight. */
export const RESULTS_POLL_MS = 2_000;

export const testsKey = (agentId: string) => ["agent-tests", agentId] as const;
export const resultsKey = (agentId: string) => ["agent-test-results", agentId] as const;

/** Every saved test of the agent, oldest first. */
export function useAgentTests(agentId: string) {
  const client = useApi();
  return useQuery({
    queryKey: testsKey(agentId),
    retry: false,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/agents/{agent_id}/tests", { params: { path: { agent_id: agentId }, query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
}

/**
 * Each test's outcome **at the draft revision on screen** (`revision`), read again every `pollMs`
 * while any is pending. Every page is read (`walkPages`), so a test last run long ago is not missed
 * behind newer outcomes of other tests. Results come newest first, so the first one seen for a test at
 * that revision is its current one. `stale` names the tests that have outcomes, but none at this
 * revision: "not run at this revision", never an old verdict shown as current (publish checks the
 * revision being published, oaf-api#491 ruling 1).
 */
export function useLatestResults(agentId: string, revision: number, pollMs: number) {
  const client = useApi();
  const results = useQuery({
    queryKey: resultsKey(agentId),
    retry: false,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/agents/{agent_id}/tests/results", {
          params: { path: { agent_id: agentId }, query: { limit: PAGE, cursor } },
        });
        if (!data) throw error;
        return data;
      }),
    refetchInterval: (query) => (query.state.data?.some((r) => r.status === "pending") ? pollMs : false),
  });
  const latest = new Map<string, AgentTestResult>();
  const stale = new Set<string>();
  for (const r of results.data ?? []) {
    if (r.draft_revision === revision) {
      if (!latest.has(r.test_id)) latest.set(r.test_id, r);
    } else stale.add(r.test_id);
  }
  for (const testId of latest.keys()) stale.delete(testId);
  return { results, latest, stale };
}

/**
 * After a test write: the tests read again, and the profile's agent too — every test write moves the
 * draft revision, so the profile's next save must name the new one.
 */
export function useTestsChanged(agentId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: testsKey(agentId) }),
        queryClient.invalidateQueries({ queryKey: profileKey(agentId) }),
      ]).then(() => undefined),
    [queryClient, agentId],
  );
}

/** The message a test or a test run sends, when its input is the agents' usual `{message}`. */
export function messageOf(input: Record<string, unknown>): string | null {
  return typeof input.message === "string" ? input.message : null;
}
