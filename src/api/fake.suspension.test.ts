// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The fake's suspend and reactivate routes parse the workspace id as oaf-api does (`_target`, `to_uuid(id, "ten")`):
 * the prefixed form is found, and a plain UUID is `tenant.not_found`. Its operator directory lists workspaces as the
 * real one does, by the dashed plain UUID (`str(uuid)`), so the screen has to turn that into `ten_<hex>` first.
 */
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
import { workspaceId } from "./ids";
import { SessionHolder } from "./session";

async function operator() {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  const client = createApiClient(fake.baseUrl, session);
  const suspend = async (id: string, reason: string | null = null) => {
    const { response, data, error } = await client.POST("/v1/operator/workspaces/{workspace_id}/suspension", { params: { path: { workspace_id: id } }, body: { reason } });
    return { status: response.status, state: data?.state, code: (error as { error?: { code?: string } } | undefined)?.error?.code };
  };
  const reactivate = async (id: string) => {
    const { data } = await client.POST("/v1/operator/workspaces/{workspace_id}/reactivation", { params: { path: { workspace_id: id } } });
    return data?.state;
  };
  const directory = async () => (await client.GET("/v1/operator/directory/workspaces", { params: { query: {} } })).data?.items ?? [];
  const people = async () => (await client.GET("/v1/operator/directory/users", { params: { query: {} } })).data?.items ?? [];
  return { suspend, reactivate, directory, people };
}

test("a prefixed workspace id is suspended and reactivated", async () => {
  const api = await operator();
  expect((await api.suspend("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62")).state).toBe("suspended");
  expect(await api.reactivate("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62")).toBe("active");
});

test("a plain UUID, as the real operator directory lists it, is tenant.not_found", async () => {
  const api = await operator();
  const answer = await api.suspend("2b7a1e9c-4d3f-4a8b-9c1d-0e5f6a7b8c9d");
  expect(answer.status).toBe(404);
  expect(answer.code).toBe("tenant.not_found");
});

test("the directory lists workspaces by their dashed plain UUID, as oaf-api's does", async () => {
  const api = await operator();
  const ids = (await api.directory()).map((w) => w.id);
  expect(ids).toContain("0193f1a0-5c2b-7e4d-8a9b-1c2d3e4f5a62");
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  const memberships = (await api.people()).flatMap((u) => u.workspaces.map((w) => w.workspace_id));
  expect(memberships.length).toBeGreaterThan(0);
  for (const id of memberships) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
});

test("a listed id is suspended once turned into the prefixed form, and refused as listed", async () => {
  const api = await operator();
  const listed = (await api.directory()).find((w) => w.name === "Beta Labs")!.id;
  expect((await api.suspend(listed)).code).toBe("tenant.not_found");
  expect((await api.suspend(workspaceId(listed)!)).state).toBe("suspended");
});

test("a malformed prefixed id is tenant.not_found", async () => {
  const api = await operator();
  expect((await api.suspend("ten_2")).code).toBe("tenant.not_found");
});

test("the reason limit counts characters, not UTF-16 units", async () => {
  const api = await operator();
  expect((await api.suspend("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62", "\u{1F642}".repeat(500))).status).toBe(200);
  expect((await api.suspend("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a63", "a".repeat(501))).status).toBe(422);
});
