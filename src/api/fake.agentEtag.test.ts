// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The fake's agent ETag follows oaf-api#209: `"<revision>-<robot>"` (the draft revision and the first 16 hex of
 * sha256 of `avatar_seed`). A robot-only change keeps the revision, `If-None-Match` compares the whole tag and
 * `If-Match` reads the revision only.
 */
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
import { SessionHolder } from "./session";
import { sha256Hex } from "./sha256";

async function clientOf(fake: FakeApi) {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  return createApiClient(fake.baseUrl, session);
}

async function held(fake: FakeApi) {
  const client = await clientOf(fake);
  const agent = fake.draftAgent("Triage bot");
  await client.POST("/v1/agents/{agent_id}/lock", { params: { path: { agent_id: agent.id } } });
  const read = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agent.id } } });
  return { client, agent, etag: read.response.headers.get("etag") ?? "" };
}

const patch = (client: Awaited<ReturnType<typeof clientOf>>, id: string, ifMatch: string, body: Record<string, unknown>) =>
  client.PATCH("/v1/agents/{agent_id}", { params: { path: { agent_id: id }, header: { "if-match": ifMatch } }, body });

test("the tag is the revision and the robot's mark", async () => {
  const fake = new FakeApi();
  const { agent, etag } = await held(fake);
  expect(etag).toBe(`"${agent.revision}-${sha256Hex(agent.avatar_seed).slice(0, 16)}"`);
  expect(etag).toMatch(/^"\d+-[0-9a-f]{16}"$/);
});

test("a robot-only change keeps the revision; a poll with the old tag reads it in full", async () => {
  const fake = new FakeApi();
  const { client, agent, etag } = await held(fake);
  const revision = agent.revision;
  const quiet = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agent.id }, header: { "if-none-match": etag } } as never });
  expect(quiet.response.status).toBe(304);
  const changed = await patch(client, agent.id, etag, { avatar_seed: "rbt_00000000000000aa" });
  expect(changed.data?.avatar_seed).toBe("rbt_00000000000000aa");
  expect(agent.revision).toBe(revision);
  const next = changed.response.headers.get("etag")!;
  expect(next).not.toBe(etag);
  expect(next.startsWith(`"${revision}-`)).toBe(true);
  const polled = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agent.id }, header: { "if-none-match": etag } } as never });
  expect(polled.response.status).toBe(200);
  expect(polled.data?.avatar_seed).toBe("rbt_00000000000000aa");
});

test("If-Match reads the revision only: the tag before a robot change still saves; a stale revision is 412", async () => {
  const fake = new FakeApi();
  const { client, agent, etag } = await held(fake);
  await patch(client, agent.id, etag, { avatar_seed: "rbt_00000000000000bb" });
  // The old tag names the same revision with another robot: accepted, and this write bumps it.
  const saved = await patch(client, agent.id, etag, { purpose: "Sort the inbox." });
  expect(saved.response.status).toBe(200);
  // The tag from before that write names a revision that is gone.
  const stale = await patch(client, agent.id, etag, { purpose: "Again." });
  expect(stale.response.status).toBe(412);
  expect(stale.error?.error.code).toBe("agent.stale_draft");
  // A bare revision and a weak tag are read too.
  expect((await patch(client, agent.id, String(agent.revision), { purpose: "Bare." })).response.status).toBe(200);
  expect((await patch(client, agent.id, `W/"${agent.revision}"`, { purpose: "Weak." })).response.status).toBe(200);
  // The robot part is read in any case, and not compared.
  expect((await patch(client, agent.id, `"${agent.revision}-ABCDEF0123456789"`, { purpose: "Upper." })).response.status).toBe(200);
});
