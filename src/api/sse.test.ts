// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { describe, expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
import { SessionHolder } from "./session";
import { RunEventReader, SseParser, type RunEvent, type StreamStatus } from "./sse";

const EVENTS = [1, 2, 3, 4, 5].map((n) => ({ id: `1.${n}`, event: "run.step", data: { n } }));

async function setup() {
  const fake = new FakeApi();
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  return { fake, session, client: createApiClient(fake.baseUrl, session) };
}

function collect(reader: RunEventReader, until: (events: RunEvent[]) => boolean) {
  const events: RunEvent[] = [];
  const statuses: StreamStatus[] = [];
  return new Promise<{ events: RunEvent[]; statuses: StreamStatus[] }>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out with ${events.length} events`)), 3000);
    reader.onStatus = (s) => statuses.push(s);
    reader.onEvent = (e) => {
      events.push(e);
      if (until(events)) {
        clearTimeout(timer);
        reader.stop();
        resolve({ events, statuses });
      }
    };
    reader.start();
  });
}

describe("event-stream reader", () => {
  test("parses ids, event names, multi-line data, comments and retry", () => {
    const parser = new SseParser();
    const out = parser.push("retry: 2500\n: ping\n\nid: 1.1\nevent: run.step\ndata: {\"a\":\ndata: 1}\n\nid: 1.2\nda");
    expect(out).toEqual([{ id: "1.1", event: "run.step", data: '{"a":\n1}' }]);
    expect(parser.retryMs).toBe(2500);
    expect(parser.push("ta: x\n\n")).toEqual([{ id: "1.2", event: "message", data: "x" }]);
  });

  test("a CRLF split across two chunks is one line ending", () => {
    const parser = new SseParser();
    expect(parser.push("id: 1.1\r\ndata: first\r")).toEqual([]);
    expect(parser.push("\ndata: second\r\n\r\n")).toEqual([{ id: "1.1", event: "message", data: "first\nsecond" }]);
    // A lone CR is still a line ending once the next chunk shows it is not part of a CRLF.
    const lone = new SseParser();
    expect(lone.push("data: a\r")).toEqual([]);
    expect(lone.push("\r")).toEqual([]); // the blank line's CR might still be half a CRLF
    expect(lone.push("data: b\n\n")).toEqual([
      { id: "", event: "message", data: "a" },
      { id: "", event: "message", data: "b" },
    ]);
  });

  test("test_sse_reader_sends_bearer_and_resumes_with_last_event_id", async () => {
    const { fake, session, client } = await setup();
    fake.scriptRunEvents("run_1", { events: EVENTS, dropAfter: 2 });
    const reader = new RunEventReader(client, "run_1");
    const { events, statuses } = await collect(reader, (e) => e.length === 5);
    expect(events.map((e) => e.id)).toEqual(["1.1", "1.2", "1.3", "1.4", "1.5"]); // no gap, no duplicate
    expect(statuses).toContain("interrupted");
    const calls = fake.requestsTo("/v1/runs/run_1/events/stream");
    expect(calls).toHaveLength(2);
    for (const c of calls) {
      expect(c.headers.get("authorization")).toBe(`Bearer ${session.token}`);
      expect(c.query.has("access_token")).toBe(false);
    }
    expect(calls[0].headers.get("last-event-id")).toBeNull();
    expect(calls[1].headers.get("last-event-id")).toBe("1.2");
  });

  test("starts after a given cursor", async () => {
    const { fake, client } = await setup();
    fake.scriptRunEvents("run_1", { events: EVENTS });
    const reader = new RunEventReader(client, "run_1", { after: "1.3" });
    const { events } = await collect(reader, (e) => e.length === 2);
    expect(events.map((e) => e.id)).toEqual(["1.4", "1.5"]);
    expect(fake.requestsTo("/v1/runs/run_1/events/stream")[0].query.get("after")).toBe("1.3");
  });

  test("test_sse_reader_refreshes_and_reconnects_on_expiry", async () => {
    const { fake, session, client } = await setup();
    const first = session.token;
    fake.scriptRunEvents("run_1", { events: EVENTS, dropAfter: 3, expireOnDrop: true });
    fake.refreshCalls = 0;
    const reader = new RunEventReader(client, "run_1");
    const { events } = await collect(reader, (e) => e.length === 5);
    expect(events.map((e) => e.id)).toEqual(["1.1", "1.2", "1.3", "1.4", "1.5"]);
    expect(fake.refreshCalls).toBe(1);
    expect(session.token).not.toBe(first);
    const calls = fake.requestsTo("/v1/runs/run_1/events/stream");
    const last = calls.at(-1)!;
    expect(last.headers.get("authorization")).toBe(`Bearer ${session.token}`);
    expect(last.headers.get("last-event-id")).toBe("1.3");
  });

  test("a refused stream stops with the API error", async () => {
    const { client } = await setup();
    const reader = new RunEventReader(client, "run_missing");
    const done = new Promise<string | undefined>((resolve) => {
      reader.onStatus = (s) => s === "closed" && resolve(reader.error?.error.code);
    });
    reader.start();
    expect(await done).toBe("run.not_found");
  });
});
