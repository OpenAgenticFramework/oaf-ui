// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The fake's read models of oaf-ui#138 answer as oaf-api's `ui-read-models` does:
 *
 * - `getConnection` carries `used_by`: the agents and workflows whose draft names the connection,
 *   oldest first, the ones the viewer may not read only counted in `hidden`. `listConnections` carries
 *   no `used_by`.
 * - `listAgentVersions` rows carry `release_generation` and the newest `migration_candidate` frozen
 *   from the version, with its status read from the outcomes on its snapshot.
 * - `AgentTestResult` names its `snapshot_id`, and `listAgentTestResults` keeps one snapshot's.
 */
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi, FAKE_CURRENT_GENERATION } from "./fake";
import { SessionHolder } from "./session";

async function clientOf(fake: FakeApi) {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  return createApiClient(fake.baseUrl, session);
}

test("getConnection names what uses the connection and counts what the viewer cannot see", async () => {
  const fake = new FakeApi();
  const client = await clientOf(fake);
  const weather = fake.connections.plant({ name: "Weather API", kind: "http_api_key", status: "ok" });
  const other = fake.connections.plant({ name: "Other", kind: "serpapi", status: "ok" });
  const forecaster = fake.publishAgent({ name: "Forecaster" });
  const secret = fake.publishAgent({ name: "Payroll" });
  fake.agents.find((a) => a.id === forecaster.id)!.connections = [weather.id];
  fake.agents.find((a) => a.id === secret.id)!.connections = [weather.id];
  fake.targetAccess.set(`agent:${secret.id}`, "hidden");
  const flow = fake.workflows.draft("Morning report", {
    nodes: [{ id: "fetch", kind: { slug: "tool.call", version: 1 }, settings: { connection_id: weather.id }, position: { x: 0, y: 0 }, mode: "per_item" }],
    edges: [],
  });

  const read = await client.GET("/v1/connections/{connection_id}", { params: { path: { connection_id: weather.id } } });
  expect(read.data?.used_by).toEqual({ agents: [{ id: forecaster.id, name: "Forecaster" }], workflows: [{ id: flow.id, name: "Morning report" }], hidden: 1 });
  const unused = await client.GET("/v1/connections/{connection_id}", { params: { path: { connection_id: other.id } } });
  expect(unused.data?.used_by).toEqual({ agents: [], workflows: [], hidden: 0 });
  const list = await client.GET("/v1/connections", { params: { query: {} } });
  expect(list.data?.items.every((c) => c.used_by == null)).toBe(true);
});

test("a version's migration candidate follows its tests' outcomes on the candidate's snapshot", async () => {
  const fake = new FakeApi();
  const client = await clientOf(fake);
  const agent = fake.publishAgent({ name: "Triage bot" });
  const contains = [{ type: "contains" as const, path: "answer", text: "Re:", case_sensitive: false }];
  const greets = fake.plantAgentTest(agent.id, { name: "Greets", input: { message: "hi" }, assertions: contains });
  const routes = fake.plantAgentTest(agent.id, { name: "Routes", input: { message: "bill" }, assertions: contains });
  fake.agentMigrationTests = { tests: [greets, routes], failing: [routes], state: "not_run" };
  const versions = async () => (await client.GET("/v1/agents/{agent_id}/versions", { params: { path: { agent_id: agent.id }, query: {} } })).data!.items;

  expect((await versions())[0]).toMatchObject({ version: 1, migration_candidate: null });
  const fresh = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agent.id } } });
  const etag = fresh.response.headers.get("etag") ?? "";
  const started = await client.POST("/v1/agents/{agent_id}/versions/{version}/migrate", { params: { path: { agent_id: agent.id, version: 1 }, header: { "if-match": etag } }, body: {} });
  expect(started.error?.error.details).toMatchObject({ tests_started: true, snapshot_id: "tsnap_migration" });
  expect((await versions())[0].migration_candidate).toMatchObject({ snapshot_id: "tsnap_migration", target_generation: FAKE_CURRENT_GENERATION, status: "pending", tests_passed: 0, tests_failed: 0, tests_pending: 2 });

  // One outcome on the candidate, one on an earlier draft run: only the first counts, and the filter
  // keeps only the candidate's.
  const now = new Date().toISOString();
  const result = { agent_id: agent.id, draft_revision: null, version: null, details: [], created_at: now, completed_at: now, run_id: null };
  fake.agentTestResults.push({ ...result, id: "atr_draft", test_id: routes, status: "passed", snapshot_id: "snap_draft" });
  fake.agentTestResults.push({ ...result, id: "atr_c1", test_id: greets, status: "passed", snapshot_id: "tsnap_migration" });
  expect((await versions())[0].migration_candidate).toMatchObject({ status: "pending", tests_passed: 1, tests_pending: 1 });
  const kept = await client.GET("/v1/agents/{agent_id}/tests/results", { params: { path: { agent_id: agent.id }, query: { snapshot_id: "tsnap_migration" } } });
  expect(kept.data?.items.map((r) => [r.id, r.snapshot_id])).toEqual([["atr_c1", "tsnap_migration"]]);

  fake.agentTestResults.push({ ...result, id: "atr_c2", test_id: routes, status: "failed", snapshot_id: "tsnap_migration" });
  expect((await versions())[0].migration_candidate).toMatchObject({ status: "failed", tests_passed: 1, tests_failed: 1, tests_pending: 0 });

  // A test written after the candidate was frozen makes it outdated.
  fake.plantAgentTest(agent.id, { name: "New one", input: { message: "x" }, assertions: contains });
  expect((await versions())[0].migration_candidate?.status).toBe("outdated");
});

test("a run of the tests records each outcome with the snapshot it answered", async () => {
  const fake = new FakeApi();
  const client = await clientOf(fake);
  const agent = fake.publishAgent({ name: "Triage bot" });
  const contains = [{ type: "contains" as const, path: "answer", text: "Re:", case_sensitive: false }];
  fake.plantAgentTest(agent.id, { name: "Greets", input: { message: "hi" }, assertions: contains });
  const run = await client.POST("/v1/agents/{agent_id}/tests/run", { params: { path: { agent_id: agent.id } }, body: {} });
  const results = await client.GET("/v1/agents/{agent_id}/tests/results", { params: { path: { agent_id: agent.id }, query: {} } });
  expect(results.data?.items.map((r) => r.snapshot_id)).toEqual([run.data!.snapshot_id]);
});
