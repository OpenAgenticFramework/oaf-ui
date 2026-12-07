// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The fake's secret assignments (OpenAgenticFramework#671 slice 1c) hold the kernel's order and answers,
 * so a screen built against it meets what oaf-api answers: who may not read the connection gets
 * `connection.not_found`; one who may read it and is neither its creator nor an admin
 * `connection.assign_forbidden`; then `connection.not_restricted`; then, for assigning only, the target
 * (`connection.assign_target_not_found`, then `connection.assign_forbidden`). Both writes are
 * idempotent, and removing reads no target.
 */
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
import { SessionHolder } from "./session";

async function clientOf(fake: FakeApi) {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  return createApiClient(fake.baseUrl, session);
}

function codeOf(error: unknown): string | null {
  return (error as { error?: { code?: string } } | undefined)?.error?.code ?? null;
}

test("the writes answer in the kernel's order, and both are idempotent", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  const client = await clientOf(fake);
  const agent = fake.publishAgent({ name: "Forecaster" });
  const mine = fake.connections.plant({ name: "Mine", kind: "http_api_key", assignment_required: true });
  const free = fake.connections.plant({ name: "Free", kind: "http_api_key" });
  const theirs = fake.connections.plant({ name: "Theirs", kind: "http_api_key", assignment_required: true, created_by: "usr_2" });
  const readable = fake.connections.plant({ name: "Readable", kind: "http_api_key", assignment_required: true, created_by: "usr_2", share: "read" });
  const put = async (connection: string, kind: "agent" | "workflow", id: string) =>
    codeOf((await client.PUT("/v1/connections/{connection_id}/assignments/{target_kind}/{target_id}", { params: { path: { connection_id: connection, target_kind: kind, target_id: id } } })).error);
  const del = async (connection: string, kind: "agent" | "workflow", id: string) =>
    (await client.DELETE("/v1/connections/{connection_id}/assignments/{target_kind}/{target_id}", { params: { path: { connection_id: connection, target_kind: kind, target_id: id } } })).response.status;

  expect(await put(theirs.id, "agent", agent.id)).toBe("connection.not_found");
  expect(await put("conn_none", "agent", agent.id)).toBe("connection.not_found");
  expect(await put(readable.id, "agent", "agt_none")).toBe("connection.assign_forbidden");
  expect(await put(free.id, "agent", agent.id)).toBe("connection.not_restricted");
  expect(await put(mine.id, "agent", "agt_none")).toBe("connection.assign_target_not_found");
  fake.targetAccess.set(`agent:${agent.id}`, "read");
  expect(await put(mine.id, "agent", agent.id)).toBe("connection.assign_forbidden");
  fake.targetAccess.delete(`agent:${agent.id}`);
  // The control: assigned, twice, one row.
  expect(await put(mine.id, "agent", agent.id)).toBeNull();
  expect(await put(mine.id, "agent", agent.id)).toBeNull();
  expect(fake.connections.assignments.get(mine.id)?.map((a) => a.target_id)).toEqual([agent.id]);
  // Removing reads no target: one that is not there answers as one that is.
  expect(await del(mine.id, "agent", "agt_none")).toBe(204);
  expect(await del(mine.id, "agent", agent.id)).toBe(204);
  expect(await del(mine.id, "agent", agent.id)).toBe(204);
  expect(fake.connections.assignments.get(mine.id)).toEqual([]);
});

test("a key kind is created restricted and the creator may assign it; any other kind is not", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  const client = await clientOf(fake);
  const key = await client.POST("/v1/connections", {
    body: { name: "Weather", kind: "http_api_key", secret: { api_key: "k" }, settings: { base_url: "https://api.weather.example" } },
  });
  expect([key.data?.assignment_required, key.data?.may_assign]).toEqual([true, true]);
  const repo = await client.POST("/v1/connections", { body: { name: "Repo", kind: "github_token", secret: { token: "t" }, settings: { repository: "acme/site" } } });
  expect([repo.data?.assignment_required, repo.data?.may_assign]).toEqual([false, false]);
});
