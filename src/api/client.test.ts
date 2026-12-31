// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { FakeApi } from "./fake";
import { createApiClient, NetworkUnreachableError, reportingReads } from "./client";
import { StepUpUnansweredError } from "./errors";
import { isOnline, resetNetworkStatus } from "./networkStatus";
import { SessionHolder } from "./session";

async function signedIn() {
  const fake = new FakeApi();
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  return { fake, session, client: createApiClient(fake.baseUrl, session) };
}

describe("api client", () => {
  // The network status is the page's, shared by every client: a test that cuts the network must not
  // leave the next one offline.
  afterEach(() => resetNetworkStatus());

  test("test_every_call_sends_bearer_from_memory", async () => {
    const { fake, session, client } = await signedIn();
    await client.GET("/v1/me");
    await client.GET("/v1/tenant");
    await client.PATCH("/v1/me", { body: { theme: "dark" } });
    for (const path of ["/v1/me", "/v1/tenant"]) {
      for (const r of fake.requestsTo(path)) expect(r.headers.get("authorization")).toBe(`Bearer ${session.token}`);
    }
  });

  test("test_auth_calls_send_x_oaf_auth_header", async () => {
    const { fake, client } = await signedIn();
    await client.POST("/v1/auth/switch", { body: { membership_id: "mem_2" } });
    await client.GET("/v1/me");
    const auth = fake.requests.filter((r) => r.path.startsWith("/v1/auth/"));
    expect(auth.length).toBeGreaterThanOrEqual(2); // refresh at resume, then switch
    for (const r of auth) {
      expect(r.headers.get("x-oaf-auth")).toBe("1");
      expect(r.credentials).toBe("include");
    }
    // Ordinary calls carry no ambient credential and no auth header.
    for (const r of fake.requests.filter((r) => !r.path.startsWith("/v1/auth/"))) {
      expect(r.headers.get("x-oaf-auth")).toBeNull();
      expect(r.credentials).toBe("omit");
    }
  });

  test("a base URL with a path prefix still recognises auth calls", async () => {
    const fake = new FakeApi({ baseUrl: "http://api.test/api" });
    const prefixed = (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const url = new URL(req.url);
      url.pathname = url.pathname.replace(/^\/api/, "");
      return fake.fetch(new Request(url, req));
    };
    const s2 = new SessionHolder({ baseUrl: fake.baseUrl, fetch: prefixed, channel: null });
    expect(await s2.resume()).toBe(true);
    expect(fake.requestsTo("/v1/auth/refresh")[0].headers.get("x-oaf-auth")).toBe("1");
    s2.dispose();
  });

  test("an unreachable API raises ui.network_unreachable", async () => {
    const { fake, client } = await signedIn();
    fake.setNetworkDown(true);
    await expect(client.GET("/v1/me")).rejects.toBeInstanceOf(NetworkUnreachableError);
    await expect(client.GET("/v1/me")).rejects.toMatchObject({ body: { error: { code: "ui.network_unreachable" } } });
  });

  describe("network status (feedback states, offline A)", () => {
    test("a read that reaches nobody reports the page offline, and the next answered read brings it back", async () => {
      const { fake, client } = await signedIn();
      expect(isOnline()).toBe(true);
      fake.setNetworkDown(true);
      await expect(client.GET("/v1/me")).rejects.toBeInstanceOf(NetworkUnreachableError);
      expect(isOnline()).toBe(false);
      fake.setNetworkDown(false);
      await client.GET("/v1/me");
      expect(isOnline()).toBe(true);
    });

    test("any answer counts as reached, a refusal included", async () => {
      const { fake, client } = await signedIn();
      fake.setNetworkDown(true);
      await expect(client.GET("/v1/tenant")).rejects.toBeInstanceOf(NetworkUnreachableError);
      fake.setNetworkDown(false);
      const { response } = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: "agt_nobody" } } });
      expect(response.ok).toBe(false);
      expect(isOnline()).toBe(true);
    });

    test("a read that ran out of time, or a refresh the server refused, is not offline", async () => {
      const slow = reportingReads(async () => {
        throw new NetworkUnreachableError(new DOMException("timed out", "TimeoutError"));
      });
      await expect(slow(new Request("http://api.test/v1/me"))).rejects.toBeInstanceOf(NetworkUnreachableError);
      expect(isOnline()).toBe(true);
      const busy = reportingReads(async () => {
        throw new NetworkUnreachableError(new Response(null, { status: 503 }));
      });
      await expect(busy(new Request("http://api.test/v1/me"))).rejects.toBeInstanceOf(NetworkUnreachableError);
      expect(isOnline()).toBe(true);
      const cut = reportingReads(async () => {
        throw new NetworkUnreachableError(new TypeError("Failed to fetch"));
      });
      await expect(cut(new Request("http://api.test/v1/me"))).rejects.toBeInstanceOf(NetworkUnreachableError);
      expect(isOnline()).toBe(false);
    });

    test("a read whose code check got no answer in time is not offline: the service did answer", async () => {
      const stepUpRequired = { error: { code: "auth.step_up_required", message: "", message_key: "errors.auth.step_up_required", details: {}, request_id: "" } };
      const fetch: typeof globalThis.fetch = async (input, init) => {
        const request = input instanceof Request ? input : new Request(input, init);
        if (request.url.endsWith("/v1/auth/step-up")) return new Promise<Response>(() => {});
        return new Response(JSON.stringify(stepUpRequired), { status: 401, headers: { "content-type": "application/json" } });
      };
      const session = new SessionHolder({ baseUrl: "http://api.test", fetch, channel: null, stepUpTimeoutMs: 20 });
      session.setStepUpPrompter(async () => "123456");
      const client = createApiClient("http://api.test", session);
      await expect(client.GET("/v1/me")).rejects.toBeInstanceOf(StepUpUnansweredError);
      expect(isOnline()).toBe(true);
    });

    test("a write that reaches nobody leaves the status to the reads", async () => {
      const { fake, client } = await signedIn();
      fake.setNetworkDown(true);
      await expect(client.PATCH("/v1/me", { body: { theme: "dark" } })).rejects.toBeInstanceOf(NetworkUnreachableError);
      expect(isOnline()).toBe(true);
    });
  });

  test("a retried POST resends its body", async () => {
    const { fake, client } = await signedIn();
    fake.expireToken();
    const { response } = await client.PATCH("/v1/me", { body: { name: "Ana P." } });
    expect(response.ok).toBe(true);
    const patches = fake.requestsTo("/v1/me", "PATCH");
    expect(patches).toHaveLength(2);
    expect(patches[1].body).toEqual({ name: "Ana P." });
  });

  test("test_client_types_match_pinned_document", () => {
    // ADR 0011 point 6: regenerating from the pinned document must give exactly the committed types.
    const out = join(mkdtempSync(join(tmpdir(), "oaf-gen-")), "schema.d.ts");
    execFileSync("node_modules/.bin/openapi-typescript", ["openapi/v1.json", "-o", out], { stdio: "pipe" });
    expect(readFileSync(out, "utf8")).toBe(readFileSync("src/api/schema.d.ts", "utf8"));
  });
});
