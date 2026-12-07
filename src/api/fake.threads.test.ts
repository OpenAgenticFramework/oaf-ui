// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The fake's threads hold M06's and M09's slice 3 rules, so a screen tested against it cannot pass
 * on behaviour the service refuses: one run at a time per thread, the key's pattern, memory off,
 * a thread is its creator's, and only a succeeded run appends.
 */
import { expect, test } from "vitest";
import { FakeApi } from "./fake";

async function call(fake: FakeApi, method: string, path: string, body?: unknown, key = crypto.randomUUID()) {
  const token = fake.mintToken();
  const response = await fake.fetch(`${fake.baseUrl}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "idempotency-key": key },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> & { error?: { code: string } } };
}

function start(fake: FakeApi, agentId: string, threadKey: string | undefined, message = "hi") {
  return call(fake, "POST", "/v1/runs", { definition: { kind: "agent", id: agentId, version: 1 }, input: { message }, thread_key: threadKey });
}

/** Plays a run to its end, as polling its events from the cursor held does. */
async function finish(fake: FakeApi, runId: string) {
  let after = "";
  for (let i = 0; i < 10; i++) {
    const items = (await call(fake, "GET", `/v1/runs/${runId}/events${after}`)).body.items as { epoch: number; seq: number }[];
    const last = items.at(-1);
    if (last) after = `?after=${last.epoch}.${last.seq}`;
  }
  expect((await call(fake, "GET", `/v1/runs/${runId}`)).body.status).toMatch(/succeeded|failed/);
}

test("a thread takes one run at a time, and the next starts once it has ended", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "A", memory: true });
  const first = await start(fake, agent.id, "k1");
  expect(first.status).toBe(202);
  expect(first.body.thread_id).toMatch(/^thr_/);
  const busy = await start(fake, agent.id, "k1");
  expect(busy.status).toBe(409);
  expect(busy.body.error?.code).toBe("thread.busy");
  // Another key is another thread, and is not held up.
  expect((await start(fake, agent.id, "k2")).status).toBe(202);

  await finish(fake, first.body.id as string);
  const next = await start(fake, agent.id, "k1", "again");
  expect(next.status).toBe(202);
  expect(next.body.thread_id).toBe(first.body.thread_id);
});

test("the key's pattern and the agent's memory are checked", async () => {
  const fake = new FakeApi();
  const on = fake.publishAgent({ name: "On", memory: true });
  const off = fake.publishAgent({ name: "Off" });
  const bad = await start(fake, on.id, "has space");
  expect([bad.status, bad.body.error?.code]).toEqual([400, "thread.key_invalid"]);
  expect((await start(fake, on.id, "x".repeat(121))).body.error?.code).toBe("thread.key_invalid");
  expect((await start(fake, on.id, "x".repeat(120))).status).toBe(202);
  const refused = await start(fake, off.id, "k1");
  expect([refused.status, refused.body.error?.code]).toEqual([409, "agent.memory_off"]);
  // Without a key, memory does not matter and no thread is opened.
  const plain = await start(fake, off.id, undefined);
  expect(plain.status).toBe(202);
  expect(plain.body.thread_id).toBeNull();
});

test("only a succeeded run appends, as the next two seq numbers", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "A", memory: true });
  fake.runOutcome = "failed";
  const failed = await start(fake, agent.id, "k1", "lost");
  await finish(fake, failed.body.id as string);
  const threadId = failed.body.thread_id as string;
  expect((await call(fake, "GET", `/v1/threads/${threadId}/messages`)).body.items).toEqual([]);

  fake.runOutcome = "succeeded";
  const ok = await start(fake, agent.id, "k1", "kept");
  await finish(fake, ok.body.id as string);
  const items = (await call(fake, "GET", `/v1/threads/${threadId}/messages`)).body.items as { seq: number; role: string; text: string; run_id: string }[];
  expect(items.map((m) => [m.seq, m.role, m.text, m.run_id])).toEqual([
    [1, "user", "kept", ok.body.id],
    [2, "assistant", "Lima is the capital of Peru.", ok.body.id],
  ]);
});

test("a member sees only their own threads; an admin sees every one", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "A", memory: true });
  const mine = fake.plantThread(agent.id, "mine", [["q", "a"]]);
  const theirs = fake.plantThread(agent.id, "theirs", [["q2", "a2"]], "usr_other");
  fake.me.role = "builder";
  const listed = (await call(fake, "GET", `/v1/agents/${agent.id}/threads`)).body.items as { id: string }[];
  expect(listed.map((t) => t.id)).toEqual([mine.id]);
  const hidden = await call(fake, "GET", `/v1/threads/${theirs.id}/messages`);
  expect([hidden.status, hidden.body.error?.code]).toEqual([404, "thread.not_found"]);

  fake.me.role = "admin";
  const all = (await call(fake, "GET", `/v1/agents/${agent.id}/threads`)).body.items as { id: string }[];
  // Newest first.
  expect(all.map((t) => t.id)).toEqual([theirs.id, mine.id]);
  expect((await call(fake, "GET", `/v1/threads/${theirs.id}/messages`)).status).toBe(200);
  // The same key from a different person is a different thread: an admin starting a run with
  // another member's key gets a thread of their own, never a turn in the other one.
  const run = await start(fake, agent.id, "theirs");
  expect(run.body.thread_id).not.toBe(theirs.id);
});
