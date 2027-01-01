// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The fake's egress allowlist answers `PUT` as the kernel and the runner do (review of oaf-ui#425): an entry the runner
 * would refuse is refused here too, so a screen that sends one fails its tests instead of passing against a fake.
 */
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import type { EgressEntry } from "./egress";
import { FakeApi } from "./fake";
import { SessionHolder } from "./session";

const GOOD: EgressEntry = { target: "ollama.internal", port: 11434, tenants: ["ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61"], route_kinds: ["provider", "key_test"], reason: "Lab" };

async function put(entries: unknown[]) {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  const client = createApiClient(fake.baseUrl, session);
  const { response, error } = await client.PUT("/v1/operator/egress-allowlist", { body: { entries } as never });
  return { status: response.status, code: (error as { error?: { code?: string } } | undefined)?.error?.code, fake };
}

test("a well-formed list is stored whole", async () => {
  const { status, fake } = await put([GOOD]);
  expect(status).toBe(200);
  expect(fake.egressAllowlist).toEqual([GOOD]);
});

test.each([
  ["an entry naming mail, which the runner refuses until its migration lands", { ...GOOD, route_kinds: ["mail"] }],
  ["a host name in upper case", { ...GOOD, target: "Ollama.Internal" }],
  ["a host name with a trailing dot", { ...GOOD, target: "ollama.internal." }],
  ["an IPv6 address in brackets", { ...GOOD, target: "[fd12::5]" }],
  ["a public IP address", { ...GOOD, target: "8.8.8.8" }],
  ["a range reaching past a private one", { ...GOOD, target: "10.0.0.0/7" }],
  ["a loopback name", { ...GOOD, target: "localhost" }],
  ["a workspace that does not exist", { ...GOOD, tenants: ["ten_999"] }],
])("refuses %s, and stores nothing", async (_, entry) => {
  const { status, code, fake } = await put([GOOD, entry]);
  expect(status).toBe(400);
  expect(code).toBe("egress.allowlist_entry_invalid");
  expect(fake.egressAllowlist).toEqual([]);
});
