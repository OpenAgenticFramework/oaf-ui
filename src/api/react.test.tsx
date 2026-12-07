// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
import { ApiProvider, useRunEvents } from "./react";
import { SessionHolder } from "./session";

test("useRunEvents reports the interruption, then resumes without a gap", async () => {
  const fake = new FakeApi();
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  const client = createApiClient(fake.baseUrl, session);
  fake.scriptRunEvents("run_1", { events: [1, 2, 3].map((n) => ({ id: `1.${n}`, data: { n } })), dropAfter: 1 });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiProvider client={client} session={session}>
      {children}
    </ApiProvider>
  );
  const seen: (string | undefined)[] = [];
  const { result, unmount } = renderHook(() => {
    const r = useRunEvents("run_1");
    seen.push(r.error?.error.code);
    return r;
  }, { wrapper });
  await waitFor(() => expect(result.current.events.map((e) => e.id)).toEqual(["1.1", "1.2", "1.3"]));
  expect(seen).toContain("ui.stream_interrupted");
  expect(result.current.status).toBe("open");
  expect(result.current.error).toBeNull();
  unmount();
});

test("signing out drops everything read; a new token re-reads what is cached", async () => {
  const { createQueryClient, useMe } = await import("./react");
  const fake = new FakeApi();
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  const client = createApiClient(fake.baseUrl, session);
  const queryClient = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiProvider client={client} session={session} queryClient={queryClient}>
      {children}
    </ApiProvider>
  );
  const { result } = renderHook(() => useMe(), { wrapper });
  await waitFor(() => expect(result.current.name).toBe("Ana Pérez"));
  const reads = fake.requestsTo("/v1/me").length;
  // Another tab refreshed and shared its token: what is cached is read again with it.
  fake.me = { ...fake.me, name: "Ana P." };
  await session.refresh();
  await waitFor(() => expect(result.current.name).toBe("Ana P."));
  expect(fake.requestsTo("/v1/me").length).toBeGreaterThan(reads);
  await session.logout();
  expect(queryClient.getQueryData(["me"])).toBeUndefined();
});

test("a sign-in attempt that failed keeps what a signed-out page read: it never held a session", async () => {
  // `beginRedirectLogin` ends at `signed_out` by way of `signing_in`, so a refused start emits the
  // same state event a sign-out does. Clearing on it drops the signed-out page's own advisory
  // reads — the sign-in options that decide which provider buttons are drawn — and takes the
  // buttons away at the moment the person needs them to try again. Nothing here was ever read
  // under a session, so there is no session boundary to clear across.
  const { createQueryClient } = await import("./react");
  const fake = new FakeApi({ signedIn: false });
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  const client = createApiClient(fake.baseUrl, session);
  const queryClient = createQueryClient();
  renderHook(() => null, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <ApiProvider client={client} session={session} queryClient={queryClient}>
        {children}
      </ApiProvider>
    ),
  });
  queryClient.setQueryData(["sign-in-options"], { methods: ["password", "google"], sign_up: "open" });
  fake.failNext("POST", "/v1/auth/login/start", 500, "platform.internal");

  await expect(session.beginRedirectLogin("google")).rejects.toBeDefined();
  expect(session.state).toBe("signed_out");
  expect(queryClient.getQueryData(["sign-in-options"])).toEqual({ methods: ["password", "google"], sign_up: "open" });
});

test("a token that acts in another workspace drops what was read in the old one at once", async () => {
  const { createQueryClient, useCurrentTenant } = await import("./react");
  const fake = new FakeApi();
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  const client = createApiClient(fake.baseUrl, session);
  const queryClient = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiProvider client={client} session={session} queryClient={queryClient}>
      {children}
    </ApiProvider>
  );
  const { result } = renderHook(() => useCurrentTenant(), { wrapper });
  await waitFor(() => expect(result.current.name).toBe("Acme"));
  queryClient.setQueryData(["workspace-scoped"], "from Acme");
  // Another tab switched to Beta Labs; this tab's refresh lands on the family's last workspace.
  fake.me = { ...fake.me, membership_id: "mem_2" };
  await session.refresh();
  await waitFor(() => expect(queryClient.getQueryData(["workspace-scoped"])).toBeUndefined());
  await waitFor(() => expect(result.current.name).toBe("Beta Labs"));
});

test("a token for the same workspace keeps what is cached while it is re-read", async () => {
  const { createQueryClient } = await import("./react");
  const fake = new FakeApi();
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  const client = createApiClient(fake.baseUrl, session);
  const queryClient = createQueryClient();
  renderHook(() => null, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <ApiProvider client={client} session={session} queryClient={queryClient}>
        {children}
      </ApiProvider>
    ),
  });
  queryClient.setQueryData(["tenant"], { ...fake.tenants.mem_1 });
  queryClient.setQueryData(["workspace-scoped"], "from Acme");
  const tenantReads = fake.requestsTo("/v1/tenant").length;
  await session.refresh();
  await waitFor(() => expect(fake.requestsTo("/v1/tenant").length).toBeGreaterThan(tenantReads));
  await new Promise((r) => setTimeout(r, 20));
  expect(queryClient.getQueryData(["workspace-scoped"])).toBe("from Acme");
});

test("useMemberships reads every workspace past the service's 100-a-page cap", async () => {
  const { createQueryClient, useMemberships } = await import("./react");
  const fake = new FakeApi();
  fake.memberships = Array.from({ length: 250 }, (_, i) => ({
    membership_id: `mem_${i + 1}`,
    workspace_name: `Workspace ${i + 1}`,
    role: "builder" as const,
    state: "active" as const,
  }));
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  const client = createApiClient(fake.baseUrl, session);
  // Held outside the wrapper: the hook suspends, and a client made on each mount would start over.
  const queryClient = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiProvider client={client} session={session} queryClient={queryClient}>
      {children}
    </ApiProvider>
  );
  const { result } = renderHook(() => useMemberships(), { wrapper });
  await waitFor(() => expect(result.current).toHaveLength(250));
  expect(result.current.at(-1)?.membership_id).toBe("mem_250");
  const reads = fake.requestsTo("/v1/me/memberships");
  expect(reads.map((r) => r.query.get("limit"))).toEqual(["100", "100", "100"]);
});

test("the fake refuses a memberships page size the service refuses", async () => {
  const fake = new FakeApi();
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  const client = createApiClient(fake.baseUrl, session);
  for (const limit of [0, 101, 200]) {
    const { error, response } = await client.GET("/v1/me/memberships", { params: { query: { limit } } });
    expect(response.status).toBe(422);
    expect(error).toMatchObject({ error: { code: "request.validation" } });
  }
  const { response } = await client.GET("/v1/me/memberships", { params: { query: { limit: 100 } } });
  expect(response.status).toBe(200);
  for (const limit of [0, 201]) {
    const refused = await client.GET("/v1/providers", { params: { query: { limit } } });
    expect(refused.response.status).toBe(400);
    expect(refused.error).toMatchObject({ error: { code: "request.validation", details: { field: "limit", max: 200 } } });
  }
});
