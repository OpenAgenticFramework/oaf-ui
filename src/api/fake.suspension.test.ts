// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The fake's suspend and reactivate routes parse the workspace id as oaf-api does (`_target`, `to_uuid(id, "ten")`):
 * the prefixed form is found, and a plain UUID, the form the real operator directory lists today, is `tenant.not_found`
 * (review of #438, P0-1, still open).
 */
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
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
  return { suspend, reactivate };
}

test("a prefixed workspace id is suspended and reactivated", async () => {
  const api = await operator();
  expect((await api.suspend("ten_2")).state).toBe("suspended");
  expect(await api.reactivate("ten_2")).toBe("active");
});

test("a plain UUID, as the real operator directory lists it, is tenant.not_found", async () => {
  const api = await operator();
  const answer = await api.suspend("2b7a1e9c-4d3f-4a8b-9c1d-0e5f6a7b8c9d");
  expect(answer.status).toBe(404);
  expect(answer.code).toBe("tenant.not_found");
});

test("the reason limit counts characters, not UTF-16 units", async () => {
  const api = await operator();
  expect((await api.suspend("ten_2", "\u{1F642}".repeat(500))).status).toBe(200);
  expect((await api.suspend("ten_3", "a".repeat(501))).status).toBe(422);
});
