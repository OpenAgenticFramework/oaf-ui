// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { describe, expect, test, vi } from "vitest";
import { createHash } from "node:crypto";
import { errorResponse, FAKE_PASSWORD, FAKE_STEP_UP_CODE, FakeApi } from "./fake";
import { createApiClient } from "./client";
import { SESSION_HINT_KEY, SessionHolder, VERIFIER_KEY, type LockManagerLike } from "./session";

/** A lock manager shared by the "tabs" of one test, granting in request order like navigator.locks. */
function sharedLocks(): LockManagerLike {
  const queues = new Map<string, Promise<unknown>>();
  return {
    request<T>(name: string, cb: () => Promise<T>): Promise<T> {
      const prev = queues.get(name) ?? Promise.resolve();
      const next = prev.then(cb, cb);
      queues.set(name, next.catch(() => undefined));
      return next;
    },
  };
}

function newSession(fake: FakeApi, extra: Partial<ConstructorParameters<typeof SessionHolder>[0]> = {}) {
  return new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null, ...extra });
}

async function signIn(fake: FakeApi, session = newSession(fake)) {
  expect(await session.resume()).toBe(true);
  return session;
}

describe("session holder", () => {
  test("test_access_token_never_written_to_local_or_session_storage", async () => {
    const fake = new FakeApi();
    const session = await signIn(fake);
    const client = createApiClient(fake.baseUrl, session);
    await client.GET("/v1/me");
    expect(fake.lastToken).toBeTruthy();
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(fake.lastToken);
    expect(document.cookie).not.toContain(fake.lastToken!);
    expect(window.location.href).not.toContain(fake.lastToken!);
  });

  test("test_verifier_kept_in_session_storage_and_deleted_after_attempt", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);
    const redirect = await session.beginRedirectLogin("google");
    expect(redirect).toBe("https://idp.example.test/authorize");
    const verifier = sessionStorage.getItem(VERIFIER_KEY);
    expect(verifier).toBeTruthy();
    // The verifier itself never leaves the browser at start: only its hash does.
    expect(JSON.stringify(fake.requestsTo("/v1/auth/login/start")[0].body)).not.toContain(verifier!);
    fake.issueHandoffCode("hc_ok");
    const replace = vi.fn();
    const result = await session.completeLoginFromFragment({ hash: "#code=hc_ok", search: "" }, { replaceState: replace });
    expect(result.outcome).toBe("signed_in");
    expect(sessionStorage.getItem(VERIFIER_KEY)).toBeNull();
    expect(fake.requestsTo("/v1/auth/login/complete")[0].body).toEqual({ code: "hc_ok", verifier });

    // A failed attempt also ends it.
    await session.beginRedirectLogin("google");
    expect(sessionStorage.getItem(VERIFIER_KEY)).toBeTruthy();
    const failed = await session.completeLoginFromFragment({ hash: "#code=hc_unknown", search: "" }, { replaceState: replace });
    expect(failed.outcome).toBe("failed");
    // The service's own refusal, for the sign-in screen to show by `message_key` (rule 10).
    expect(failed.error?.error.code).toBe("auth.handoff_invalid");
    expect(sessionStorage.getItem(VERIFIER_KEY)).toBeNull();
  });

  test("test_handoff_code_read_from_fragment_not_query", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);
    await session.beginRedirectLogin("oidc");
    fake.issueHandoffCode("hc_fragment");
    const replace = vi.fn();
    const result = await session.completeLoginFromFragment(
      { hash: "#code=hc_fragment", search: "?code=hc_query" },
      { replaceState: replace },
    );
    expect(result.outcome).toBe("signed_in");
    expect((fake.requestsTo("/v1/auth/login/complete")[0].body as { code: string }).code).toBe("hc_fragment");
    // The fragment is cleared at once, so the code is not left in history or the address bar.
    expect(replace).toHaveBeenCalledTimes(1);
    expect(String(replace.mock.calls[0][2])).not.toContain("hc_fragment");

    // A code only in the query is ignored.
    const before = fake.requestsTo("/v1/auth/login/complete").length;
    const none = await session.completeLoginFromFragment({ hash: "", search: "?code=hc_query" }, { replaceState: replace });
    expect(none.outcome).toBe("no_code");
    expect(fake.requestsTo("/v1/auth/login/complete").length).toBe(before);
  });

  test("test_refresh_serialised_across_tabs_and_token_shared", async () => {
    const fake = new FakeApi();
    const locks = sharedLocks();
    const channelName = `oaf-session-test-${Math.random()}`;
    const tab1 = newSession(fake, { locks, channel: new BroadcastChannel(channelName) });
    const tab2 = newSession(fake, { locks, channel: new BroadcastChannel(channelName) });
    await tab1.resume();
    // Both tabs hold the same token (shared at sign-in), which then expires.
    await vi.waitFor(() => expect(tab2.token).toBe(tab1.token));
    const stale = tab1.token;
    fake.expireToken(stale);
    fake.refreshCalls = 0;
    const [a, b] = await Promise.all([tab1.refresh(stale), tab2.refresh(stale)]);
    expect(a && b).toBe(true);
    expect(fake.refreshCalls).toBe(1);
    expect(tab1.token).toBe(tab2.token);
    expect(tab1.token).not.toBe(stale);
    tab1.dispose();
    tab2.dispose();
  });

  test("a browser's tabs share one two-factor enrolment until it is confirmed", async () => {
    const fake = new FakeApi();
    const locks = sharedLocks();
    const name = `oaf-session-test-${Math.random()}`;
    const open = () => newSession(fake, { locks, channel: new BroadcastChannel(name) });
    const [tab1, tab2, signedOut] = [open(), open(), open()];
    await tab1.resume();
    // The sign-in reaches the other tabs over the channel.
    await vi.waitFor(() => expect([tab2.token, signedOut.token]).toEqual([tab1.token, tab1.token]));
    let made = 0;
    const start = () => Promise.resolve({ enrollment_id: `enr_${++made}`, otpauth_uri: "otpauth://totp/x" });

    const [a, b] = await Promise.all([tab1.startEnrolment("usr_1", start), tab2.startEnrolment("usr_1", start)]);
    expect([a.enrollment_id, b.enrollment_id]).toEqual(["enr_1", "enr_1"]);
    // Nobody else's, and a refused start leaves nothing behind and the lock free.
    expect(tab2.pendingEnrolment("usr_2")).toBeNull();
    await expect(tab2.startEnrolment("usr_2", () => Promise.reject(new Error("refused")))).rejects.toThrow("refused");
    expect(tab2.pendingEnrolment("usr_2")).toBeNull();

    // Confirmed in one tab, it is spent in both: removing the factor and adding it again is a new one.
    const told = new Promise<boolean | undefined>((r) => tab2.subscribe((e) => e.type === "enrolled" && r(e.wasRequired)));
    tab1.enrolmentConfirmed();
    expect(await told).toBe(false);
    expect((await tab2.startEnrolment("usr_1", start)).enrollment_id).toBe("enr_2");

    await signedOut.logout().catch(() => undefined);
    await vi.waitFor(() => expect(tab1.state).toBe("signed_out"));
    expect(tab1.pendingEnrolment("usr_1")).toBeNull();
    for (const tab of [tab1, tab2, signedOut]) tab.dispose();
  });

  test("a tab too slow to answer moves to the enrolment that replaced its own", async () => {
    const fake = new FakeApi();
    const name = `oaf-session-test-${Math.random()}`;
    // Separate locks, and the first tab's answer arrives after the second has given up asking.
    const line = new BroadcastChannel(name);
    const slow = newSession(fake, { channel: line });
    await slow.resume();
    const own = await slow.startEnrolment("usr_1", () => Promise.resolve({ enrollment_id: "enr_old", otpauth_uri: "otpauth://totp/x" }));
    expect(own.enrollment_id).toBe("enr_old");
    const raw = new BroadcastChannel(name);
    const moved = new Promise<void>((r) => slow.subscribe((e) => e.type === "enrolment_replaced" && r()));
    raw.postMessage({ type: "enrolment_started", user: "usr_1", enrolment: { enrollment_id: "enr_new", otpauth_uri: "otpauth://totp/x" } });
    await moved;
    raw.postMessage({ type: "enrolment_held", user: "usr_1", enrolment: { enrollment_id: "enr_late", otpauth_uri: "otpauth://totp/x" } });
    await new Promise((r) => setTimeout(r, 20));
    expect(slow.pendingEnrolment("usr_1")?.enrollment_id).toBe("enr_new");
    slow.dispose();
    raw.close();
  });

  test("a pending enrolment older than ten minutes is let go, and passing it on does not renew it", async () => {
    const fake = new FakeApi();
    const locks = sharedLocks();
    const name = `oaf-session-test-${Math.random()}`;
    const open = () => newSession(fake, { locks, channel: new BroadcastChannel(name) });
    const [tab1, tab2] = [open(), open()];
    await tab1.resume();
    await vi.waitFor(() => expect(tab2.token).toBe(tab1.token));
    // The clock still moves (the ask waits on it); only the minutes are added.
    const real = Date.now.bind(Date);
    let skipped = 0;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => real() + skipped);
    try {
      let made = 0;
      const start = () => Promise.resolve({ enrollment_id: `enr_${++made}`, otpauth_uri: "otpauth://totp/x" });
      await tab1.startEnrolment("usr_1", start);
      await vi.waitFor(() => expect(tab2.pendingEnrolment("usr_1")?.enrollment_id).toBe("enr_1"));
      // Nine minutes on, a third tab asks and is handed the same one, with its first start time.
      skipped = 9 * 60_000;
      const tab3 = open();
      expect(await tab3.resume()).toBe(true);
      expect((await tab3.startEnrolment("usr_1", start)).enrollment_id).toBe("enr_1");
      // Eleven minutes after the start it is gone from all three, not only withheld.
      skipped = 11 * 60_000;
      for (const tab of [tab1, tab2, tab3]) expect(tab.pendingEnrolment("usr_1")).toBeNull();
      // Asked again, an expired one is not handed back by anybody: a new one is started.
      expect((await tab2.startEnrolment("usr_1", start)).enrollment_id).toBe("enr_2");
      tab3.dispose();
    } finally {
      clock.mockRestore();
      tab1.dispose();
      tab2.dispose();
    }
  });

  test("a pending enrolment is let go at ten minutes even when nobody asks for it", async () => {
    const fake = new FakeApi();
    const name = `oaf-session-test-${Math.random()}`;
    const started = newSession(fake);
    const received = newSession(fake, { channel: new BroadcastChannel(name) });
    await started.resume();
    await received.resume();
    const raw = new BroadcastChannel(name);
    // Only the timers are faked: the clock stays real, so the check made on asking never sees ten
    // minutes pass and only the release scheduled at the start can let the secret go.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await started.startEnrolment("usr_1", () => Promise.resolve({ enrollment_id: "enr_1", otpauth_uri: "otpauth://totp/x" }));
      // Passed on nine minutes after its start: one minute is left of its life, not ten.
      raw.postMessage({ type: "enrolment_started", user: "usr_1", enrolment: { enrollment_id: "enr_2", otpauth_uri: "otpauth://totp/x" }, at: Date.now() - 9 * 60_000 });
      await vi.waitFor(() => expect(received.pendingEnrolment("usr_1")?.enrollment_id).toBe("enr_2"), { interval: 5 });
      vi.advanceTimersByTime(60_000);
      expect(received.pendingEnrolment("usr_1")).toBeNull();
      expect(started.pendingEnrolment("usr_1")?.enrollment_id).toBe("enr_1");
      vi.advanceTimersByTime(9 * 60_000);
      expect(started.pendingEnrolment("usr_1")).toBeNull();
    } finally {
      vi.useRealTimers();
      started.dispose();
      received.dispose();
      raw.close();
    }
  });

  test("a tab never keeps an enrolment that arrives already expired", async () => {
    const fake = new FakeApi();
    const name = `oaf-session-test-${Math.random()}`;
    const tab = newSession(fake, { channel: new BroadcastChannel(name) });
    await tab.resume();
    const raw = new BroadcastChannel(name);
    raw.postMessage({ type: "enrolment_started", user: "usr_1", enrolment: { enrollment_id: "enr_old", otpauth_uri: "otpauth://totp/x" }, at: Date.now() - 11 * 60_000 });
    raw.postMessage({ type: "enrolment_started", user: "usr_2", enrolment: { enrollment_id: "enr_ok", otpauth_uri: "otpauth://totp/x" }, at: Date.now() });
    await vi.waitFor(() => expect(tab.pendingEnrolment("usr_2")?.enrollment_id).toBe("enr_ok"));
    expect(tab.pendingEnrolment("usr_1")).toBeNull();
    tab.dispose();
    raw.close();
  });

  test("a dropped enrolment is let go in every tab, so the next start makes a new one", async () => {
    const fake = new FakeApi();
    const locks = sharedLocks();
    const name = `oaf-session-test-${Math.random()}`;
    const open = () => newSession(fake, { locks, channel: new BroadcastChannel(name) });
    const [tab1, tab2] = [open(), open()];
    await tab1.resume();
    await vi.waitFor(() => expect(tab2.token).toBe(tab1.token));
    let made = 0;
    const start = () => Promise.resolve({ enrollment_id: `enr_${++made}`, otpauth_uri: "otpauth://totp/x" });
    await tab1.startEnrolment("usr_1", start);
    await vi.waitFor(() => expect(tab2.pendingEnrolment("usr_1")?.enrollment_id).toBe("enr_1"));

    tab2.enrolmentDropped("usr_1");
    expect(tab2.pendingEnrolment("usr_1")).toBeNull();
    await vi.waitFor(() => expect(tab1.pendingEnrolment("usr_1")).toBeNull());
    expect((await tab2.startEnrolment("usr_1", start)).enrollment_id).toBe("enr_2");
    tab1.dispose();
    tab2.dispose();
  });

  test("concurrent 401s in one tab share one refresh", async () => {
    const fake = new FakeApi();
    const session = await signIn(fake);
    const client = createApiClient(fake.baseUrl, session);
    fake.expireToken();
    fake.refreshCalls = 0;
    const results = await Promise.all([client.GET("/v1/me"), client.GET("/v1/tenant"), client.GET("/v1/me/memberships")]);
    expect(results.every((r) => r.response.ok)).toBe(true);
    expect(fake.refreshCalls).toBe(1);
  });

  test("a failed refresh signs out and reports ui.session_expired", async () => {
    const fake = new FakeApi();
    const session = await signIn(fake);
    const notices: string[] = [];
    session.subscribe((e) => e.notice && notices.push(e.notice));
    const client = createApiClient(fake.baseUrl, session);
    fake.expireToken();
    fake.refreshCookie = false;
    const { response } = await client.GET("/v1/me");
    expect(response.status).toBe(401);
    expect(session.state).toBe("signed_out");
    expect(notices).toContain("ui.session_expired");
  });

  test("resume with no refresh cookie is a quiet sign-out", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);
    const notices: string[] = [];
    session.subscribe((e) => e.notice && notices.push(e.notice));
    expect(await session.resume()).toBe(false);
    expect(session.state).toBe("signed_out");
    expect(notices).toEqual([]);
  });

  // oaf-ui#143 (A15): a public page must not log a 401 refresh it could have known about.
  test("after a refused resume, the next start does not ask for a refresh at all", async () => {
    const fake = new FakeApi({ signedIn: false });
    expect(await newSession(fake).resume()).toBe(false);
    expect(fake.requestsTo("/v1/auth/refresh")).toHaveLength(1);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("0");

    const next = newSession(fake);
    expect(await next.resume()).toBe(false);
    expect(next.state).toBe("signed_out");
    expect(fake.requestsTo("/v1/auth/refresh")).toHaveLength(1);
  });

  test("after a sign-out, a reload does not ask for a refresh", async () => {
    const fake = new FakeApi();
    const session = await signIn(fake);
    await session.logout();
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("0");

    expect(await newSession(fake).resume()).toBe(false);
    expect(fake.requestsTo("/v1/auth/refresh")).toHaveLength(1);
  });

  // A 5xx while the server is being deployed says nothing about the session: it must not write the
  // sign-out hint, or every reload after it would show sign-in over a refresh cookie that still works.
  test("a 503 on the refresh at start keeps the hint, and the next start asks again and signs in", async () => {
    const fake = new FakeApi();
    expect(await newSession(fake).resume()).toBe(true);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");

    fake.failNext("POST", "/v1/auth/refresh", 503, "platform.unavailable");
    const during = newSession(fake);
    const notices: string[] = [];
    during.subscribe((e) => e.notice && notices.push(e.notice));
    expect(await during.resume()).toBe(false);
    expect(during.state).toBe("signed_out");
    expect(notices).toEqual([]);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");

    const after = newSession(fake);
    expect(await after.resume()).toBe(true);
    expect(after.state).toBe("signed_in");
    expect(fake.requestsTo("/v1/auth/refresh")).toHaveLength(3);
  });

  test("a browser with no hint that meets a 503 stays without one, so it asks again", async () => {
    const fake = new FakeApi();
    fake.failNext("POST", "/v1/auth/refresh", 502, "platform.unavailable");
    expect(await newSession(fake).resume()).toBe(false);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
    expect(await newSession(fake).resume()).toBe(true);
  });

  test("a 503 on the refresh behind an expired token keeps the session, reports unreachable, and recovers", async () => {
    const fake = new FakeApi();
    const session = await signIn(fake);
    const notices: string[] = [];
    session.subscribe((e) => e.notice && notices.push(e.notice));
    const client = createApiClient(fake.baseUrl, session);
    fake.expireToken();
    fake.failNext("POST", "/v1/auth/refresh", 503, "platform.unavailable");
    await expect(client.GET("/v1/me")).rejects.toMatchObject({ name: "NetworkUnreachableError" });
    expect(session.state).toBe("signed_in");
    expect(notices).toEqual([]);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");

    const { response } = await client.GET("/v1/me");
    expect(response.ok).toBe(true);
  });

  test("a 401 on the refresh still ends the session and writes the hint", async () => {
    const fake = new FakeApi({ signedIn: false });
    expect(await newSession(fake).resume()).toBe(false);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("0");
  });

  test("a browser with no hint asks once, so a session from before the hint is not lost", async () => {
    const fake = new FakeApi();
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
    await signIn(fake);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
  });

  test("a sign-in leaves the hint for the next start, which then resumes", async () => {
    const fake = new FakeApi({ signedIn: false });
    expect(await newSession(fake).resume()).toBe(false);
    const session = newSession(fake);
    await session.signInWithPassword(fake.me.email, FAKE_PASSWORD);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");

    expect(await newSession(fake).resume()).toBe(true);
  });

  test("storage that refuses the hint is only a missing hint", async () => {
    const fake = new FakeApi();
    const refusing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    } as unknown as Storage;
    expect(await newSession(fake, { hintStorage: refusing }).resume()).toBe(true);
  });

  test("the hint holds no credential", async () => {
    const fake = new FakeApi();
    await signIn(fake);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
    expect(JSON.stringify({ ...localStorage })).not.toContain(fake.lastToken!);
  });

  test("test_step_up_required_prompts_for_code_then_retries", async () => {
    const fake = new FakeApi();
    const session = await signIn(fake);
    const prompt = vi.fn(async () => FAKE_STEP_UP_CODE);
    session.setStepUpPrompter(prompt);
    const client = createApiClient(fake.baseUrl, session);
    fake.failNext("GET", "/v1/tenant", 403, "auth.step_up_required");
    const { data, response } = await client.GET("/v1/tenant");
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(fake.requestsTo("/v1/auth/step-up")[0].body).toEqual({ code: FAKE_STEP_UP_CODE });
    expect(response.status).toBe(200);
    expect(data?.name).toBe("Acme");
    expect(fake.requestsTo("/v1/tenant").length).toBe(2);
  });

  test("a refusal that arrives after the step-up it was refused before is retried, not asked again", async () => {
    // Two reads go out before the person has stepped up; both are refused. The second refusal reaches the
    // page only after the step-up has finished (a slow answer), and must not open a second prompt.
    const fake = new FakeApi();
    let steppedUp = false;
    let refused = 0;
    let deliverLate!: () => void;
    const late = new Promise<void>((resolve) => (deliverLate = resolve));
    const fetch: typeof globalThis.fetch = async (input, init) => {
      const req = new Request(input, init);
      const path = new URL(req.url).pathname;
      if (req.method === "GET" && path === "/v1/tenant" && !steppedUp) {
        refused += 1;
        const refusal = errorResponse(403, "auth.step_up_required");
        if (refused === 2) await late;
        return refusal;
      }
      const response = await fake.fetch(req);
      if (path === "/v1/auth/step-up" && response.ok) steppedUp = true;
      return response;
    };
    const session = await signIn(fake, newSession(fake, { fetch }));
    const prompt = vi.fn(async () => FAKE_STEP_UP_CODE);
    session.setStepUpPrompter(prompt);
    const client = createApiClient(fake.baseUrl, session);
    const first = client.GET("/v1/tenant");
    const second = client.GET("/v1/tenant");
    expect((await first).response.status).toBe(200);
    deliverLate();
    expect((await second).response.status).toBe(200);
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(fake.requestsTo("/v1/auth/step-up")).toHaveLength(1);
  });

  test("a cancelled step-up returns the original refusal", async () => {
    const fake = new FakeApi();
    const session = await signIn(fake);
    session.setStepUpPrompter(async () => null);
    const client = createApiClient(fake.baseUrl, session);
    fake.failNext("GET", "/v1/tenant", 403, "auth.step_up_required");
    const { error } = await client.GET("/v1/tenant");
    expect(error?.error.code).toBe("auth.step_up_required");
    expect(fake.requestsTo("/v1/auth/step-up")).toHaveLength(0);
  });

  test("test_tenant_switch_mints_new_token_and_reloads_workspace", async () => {
    const fake = new FakeApi();
    const session = await signIn(fake);
    const client = createApiClient(fake.baseUrl, session);
    const before = session.token;
    const switched = vi.fn();
    session.subscribe((e) => e.type === "switched" && switched());
    await session.switchTenant("mem_2");
    expect(session.token).not.toBe(before);
    expect(switched).toHaveBeenCalledTimes(1);
    const { data } = await client.GET("/v1/tenant");
    expect(data?.name).toBe("Beta Labs");
    expect(fake.requestsTo("/v1/tenant").at(-1)!.headers.get("authorization")).toBe(`Bearer ${session.token}`);
  });

  test("logout everywhere clears the token", async () => {
    const fake = new FakeApi();
    const session = await signIn(fake);
    await session.logout({ everywhere: true });
    expect(fake.requestsTo("/v1/auth/logout-all")).toHaveLength(1);
    expect(session.token).toBeNull();
    expect(session.state).toBe("signed_out");
  });

  test("switching after the token expired refreshes, then switches", async () => {
    const fake = new FakeApi();
    const session = await signIn(fake);
    fake.expireToken();
    await session.switchTenant("mem_2");
    expect(fake.requestsTo("/v1/auth/refresh")).toHaveLength(2); // resume, then the expiry
    expect(fake.requestsTo("/v1/auth/switch").map((r) => r.headers.get("x-oaf-auth"))).toEqual(["1", "1"]);
    expect(session.state).toBe("signed_in");
    expect(fake.me.membership_id).toBe("mem_2");
  });

  test("signing out after the token expired still ends the session on the server", async () => {
    const fake = new FakeApi();
    const session = await signIn(fake);
    fake.expireToken();
    await session.logout({ everywhere: true });
    const calls = fake.requestsTo("/v1/auth/logout-all");
    expect(calls).toHaveLength(2);
    expect(fake.refreshCookie).toBe(false); // the server revoked the family
    expect(fake.liveTokens.size).toBe(0);
    expect(session.state).toBe("signed_out");
  });

  test("a return without a handoff code ends the attempt and deletes the verifier", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);
    await session.beginRedirectLogin("google");
    expect(sessionStorage.getItem(VERIFIER_KEY)).toBeTruthy();
    const result = await session.completeLoginFromFragment({ hash: "#error=access_denied", search: "" }, { replaceState: vi.fn() });
    expect(result.outcome).toBe("no_code");
    expect(sessionStorage.getItem(VERIFIER_KEY)).toBeNull();
  });

  test("a call may need both a refresh and a step-up, in either order", async () => {
    const fake = new FakeApi();
    const session = await signIn(fake);
    const prompt = vi.fn(async () => FAKE_STEP_UP_CODE);
    session.setStepUpPrompter(prompt);
    // Idle past the token's life, then switch into a workspace that needs a second factor.
    fake.stepUpRequired.add("mem_2");
    fake.expireToken();
    await session.switchTenant("mem_2");
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(fake.requestsTo("/v1/auth/switch")).toHaveLength(3); // 401, then 403, then the switch
    expect(fake.me.membership_id).toBe("mem_2");
    expect(session.state).toBe("signed_in");
  });
});

describe("password sign-in", () => {
  test("test_password_login_signs_in_and_the_token_is_never_written_anywhere", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);

    expect(await session.signInWithPassword(fake.me.email, FAKE_PASSWORD)).toBe("signed_in");

    expect(session.state).toBe("signed_in");
    expect(session.token).toBe(fake.lastToken);
    // ADR 0009 point 1 and the repository's rule 2: memory only, and not in the address bar.
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(fake.lastToken);
    expect(document.cookie).not.toContain(fake.lastToken!);
    expect(window.location.href).not.toContain(fake.lastToken!);
    // The password is sent once, to the login call, and is in no other request.
    const sent = fake.requests.filter((r) => JSON.stringify(r.body ?? "").includes(FAKE_PASSWORD));
    expect(sent.map((r) => r.path)).toEqual(["/v1/auth/login/password"]);
  });

  test("the login call carries the auth header and the cookie, as every /v1/auth call must", async () => {
    const fake = new FakeApi({ signedIn: false });
    await newSession(fake).signInWithPassword(fake.me.email, FAKE_PASSWORD);
    const [call] = fake.requestsTo("/v1/auth/login/password");
    expect(call.headers.get("x-oaf-auth")).toBe("1");
    expect(call.credentials).toBe("include");
  });

  test("test_password_login_stops_for_a_second_factor_without_signing_in", async () => {
    const fake = new FakeApi({ signedIn: false });
    fake.secondFactorEmails.add(fake.me.email);
    const session = newSession(fake);

    expect(await session.signInWithPassword(fake.me.email, FAKE_PASSWORD)).toBe("second_factor");

    // The attempt is not a session: no token, still signed out, and nothing cached behind it.
    expect(session.token).toBeNull();
    expect(session.state).toBe("signed_out");
    // What is left is the attempt the challenge screen answers, and it is held here rather than
    // handed out: both kinds of login end in the same challenge.
    expect(session.pendingSecondFactor).toBeTruthy();
  });

  test("wrong credentials leave the holder signed out and throw the API's own code", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);

    await expect(session.signInWithPassword(fake.me.email, "not the password")).rejects.toMatchObject({
      error: { code: "auth.invalid_credentials" },
    });

    expect(session.state).toBe("signed_out");
    expect(session.token).toBeNull();
    // A failed login must not be retried by the transport: that would spend a second attempt.
    expect(fake.requestsTo("/v1/auth/login/password")).toHaveLength(1);
    expect(fake.requestsTo("/v1/auth/refresh")).toHaveLength(0);
  });

  test("an unreachable service is reported as unreachable, not as a wrong password", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);
    fake.setNetworkDown(true);

    await expect(session.signInWithPassword(fake.me.email, FAKE_PASSWORD)).rejects.toMatchObject({
      body: { error: { code: "ui.network_unreachable" } },
    });
    expect(session.state).toBe("signed_out");
  });
});

describe("the second-factor challenge", () => {
  /** A login that has stopped for a code, ready for `completeSecondFactor`. */
  async function stopped(fake: FakeApi) {
    fake.secondFactorEmails.add(fake.me.email);
    const session = newSession(fake);
    expect(await session.signInWithPassword(fake.me.email, FAKE_PASSWORD)).toBe("second_factor");
    return session;
  }

  test("the code finishes the attempt the login left behind, and signs in", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = await stopped(fake);
    const attempt = session.pendingSecondFactor;

    await session.completeSecondFactor(FAKE_STEP_UP_CODE);

    expect(session.state).toBe("signed_in");
    expect(session.token).toBe(fake.lastToken);
    expect(session.pendingSecondFactor).toBeNull();
    const [call] = fake.requestsTo("/v1/auth/login/second-factor");
    expect(call.body).toEqual({ attempt_id: attempt, code: FAKE_STEP_UP_CODE });
    // Every `/v1/auth` call, including this one, carries the header and the cookie.
    expect(call.headers.get("x-oaf-auth")).toBe("1");
    expect(call.credentials).toBe("include");
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(fake.lastToken);
  });

  test("a wrong code is refused by its own message and the attempt stays open for another go", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = await stopped(fake);
    const attempt = session.pendingSecondFactor;

    await expect(session.completeSecondFactor("000000")).rejects.toMatchObject({
      error: { code: "auth.second_factor_invalid" },
    });

    expect(session.state).toBe("signed_out");
    expect(session.token).toBeNull();
    // Still the same attempt: a mistyped code must not cost the person their password as well.
    expect(session.pendingSecondFactor).toBe(attempt);
    await session.completeSecondFactor(FAKE_STEP_UP_CODE);
    expect(session.state).toBe("signed_in");
  });

  test("signing out ends the challenge instead of leaving an attempt to answer", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = await stopped(fake);
    await session.logout();
    expect(session.pendingSecondFactor).toBeNull();
    await expect(session.completeSecondFactor(FAKE_STEP_UP_CODE)).rejects.toThrow();
    expect(fake.requestsTo("/v1/auth/login/second-factor")).toHaveLength(0);
  });

  test("a login that starts while the challenge is open owns the holder, and the late code loses", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = await stopped(fake);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    fake.on("POST", "/v1/auth/login/second-factor", async () => {
      await held;
      return new Response(JSON.stringify({ access_token: "tok_late", expires_at: "2026-01-01T00:00:00Z" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    // The challenge is left open and somebody signs in as somebody else in the same tab — the
    // address in the form is not the one whose code is still in flight.
    const answering = session.completeSecondFactor(FAKE_STEP_UP_CODE);
    fake.secondFactorEmails.clear();
    expect(await session.signInWithPassword(fake.me.email, FAKE_PASSWORD)).toBe("signed_in");
    const winner = session.token;
    release();
    await answering;

    expect(session.token).toBe(winner);
    expect(session.token).not.toBe("tok_late");
    expect(session.state).toBe("signed_in");
  });
});

describe("overlapping password sign-ins", () => {
  test("a slower earlier attempt does not replace the session a later one won", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);
    // Two attempts in flight at once. A form cannot prevent this on its own: signing in, following
    // "forgot your password?", coming back and submitting again remounts the form and clears the
    // flag that was guarding against a second submission, while the first request is still open.
    let releaseFirst = () => {};
    const held = new Promise<void>((resolve) => (releaseFirst = resolve));
    fake.on("POST", "/v1/auth/login/password", async () => {
      await held;
      return new Response(JSON.stringify({ access_token: "tok_first", expires_at: "2026-01-01T00:00:00Z" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const first = session.signInWithPassword(fake.me.email, FAKE_PASSWORD);
    const second = await session.signInWithPassword(fake.me.email, FAKE_PASSWORD);
    expect(second).toBe("signed_in");
    const winner = session.token;
    expect(winner).toBe(fake.lastToken);

    releaseFirst();
    expect(await first).toBe("superseded");
    expect(session.token).toBe(winner);
    expect(session.token).not.toBe("tok_first");
    expect(session.state).toBe("signed_in");
  });

  test("a superseded attempt that is refused does not sign the newer session out", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);
    let releaseFirst = () => {};
    const held = new Promise<void>((resolve) => (releaseFirst = resolve));
    fake.on("POST", "/v1/auth/login/password", async () => {
      await held;
      return errorResponse(401, "auth.invalid_credentials");
    });

    const first = session.signInWithPassword(fake.me.email, "wrong").catch((e: unknown) => e);
    expect(await session.signInWithPassword(fake.me.email, FAKE_PASSWORD)).toBe("signed_in");

    releaseFirst();
    await first;
    // The earlier failure belongs to an attempt nobody is waiting on; the session stands.
    expect(session.state).toBe("signed_in");
    expect(session.token).toBe(fake.lastToken);
  });
});

describe("a superseded attempt that never got an answer", () => {
  test("reports as superseded rather than rejecting into the newer attempt's caller", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);
    let failFirst = () => {};
    const held = new Promise<void>((_resolve, reject) => {
      failFirst = () => reject(new TypeError("Failed to fetch"));
    });
    fake.on("POST", "/v1/auth/login/password", async () => {
      await held;
      return new Response(null, { status: 500 });
    });

    const first = session.signInWithPassword(fake.me.email, FAKE_PASSWORD);
    expect(await session.signInWithPassword(fake.me.email, FAKE_PASSWORD)).toBe("signed_in");
    const winner = session.token;

    failFirst();
    // Checking supersession only after a *returned* answer left this path rejecting, which a
    // caller would have shown as the live session's failure.
    expect(await first).toBe("superseded");
    expect(session.state).toBe("signed_in");
    expect(session.token).toBe(winner);
  });
});

// The service stores `verifier_hash` and later compares `sha256(verifier).hexdigest()` against it
// (ADR 0009 point 4), and `POST /v1/setup/admin` refuses anything but 64 lower-case hex characters.
// The expected value is computed here with node's own sha256, not with anything from `session.ts`.
describe("verifier hash encoding", () => {
  const sha256Hex = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

  test("redirect login sends sha256(verifier) as 64 lower-case hex", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);
    await session.beginRedirectLogin("google");
    const verifier = sessionStorage.getItem(VERIFIER_KEY)!;
    const sent = (fake.requestsTo("/v1/auth/login/start")[0].body as { verifier_hash: string }).verifier_hash;
    expect(sent).toMatch(/^[0-9a-f]{64}$/);
    expect(sent).toBe(sha256Hex(verifier));
    sessionStorage.removeItem(VERIFIER_KEY);
  });

  test("handoff sign-in hands issue() sha256(verifier) as 64 lower-case hex, and spends that same verifier", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);
    let handed = "";
    await expect(
      session.signInWithHandoff(async (verifierHash) => {
        handed = verifierHash;
        return "hc_not_registered";
      }),
    ).rejects.toBeDefined();
    const { verifier } = fake.requestsTo("/v1/auth/login/complete")[0].body as { verifier: string };
    expect(handed).toMatch(/^[0-9a-f]{64}$/);
    expect(handed).toBe(sha256Hex(verifier));
  });

  test("the fake refuses a verifier hash that is not 64 lower-case hex, as the service does", async () => {
    const fake = new FakeApi({ signedIn: false });
    const b64 = createHash("sha256").update("v").digest("base64url");
    for (const bad of [b64, sha256Hex("v").toUpperCase(), sha256Hex("v").slice(1)]) {
      const res = await fake.fetch(
        new Request(`${fake.baseUrl}/v1/auth/login/start`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-oaf-auth": "1" },
          body: JSON.stringify({ provider: "google", verifier_hash: bad }),
        }),
      );
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatchObject({ code: "request.validation", details: { field: "verifier_hash" } });
    }
  });
});

/**
 * oaf-ui#110: on a plain-HTTP address that is not `localhost` the browser gives the page
 * `crypto.getRandomValues` and nothing else — no `randomUUID`, no `subtle`. Signing in must still
 * work there, because that is where a self-hosted install on a LAN is opened from.
 */
describe("outside a secure context", () => {
  const sha256Hex = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

  function insecureCrypto() {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: real.getRandomValues.bind(real) });
    return () => vi.unstubAllGlobals();
  }

  test("handoff sign-in (the first admin's) still sends sha256(verifier)", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);
    const restore = insecureCrypto();
    let handed = "";
    try {
      await expect(
        session.signInWithHandoff(async (verifierHash) => {
          handed = verifierHash;
          return "hc_not_registered";
        }),
      ).rejects.toBeDefined();
    } finally {
      restore();
    }
    const { verifier } = fake.requestsTo("/v1/auth/login/complete")[0].body as { verifier: string };
    expect(handed).toBe(sha256Hex(verifier));
  });

  test("redirect login still starts, and the fake accepts its hash", async () => {
    const fake = new FakeApi({ signedIn: false });
    const session = newSession(fake);
    const restore = insecureCrypto();
    try {
      expect(await session.beginRedirectLogin("google")).toBe("https://idp.example.test/authorize");
    } finally {
      restore();
    }
    const verifier = sessionStorage.getItem(VERIFIER_KEY)!;
    const sent = (fake.requestsTo("/v1/auth/login/start")[0].body as { verifier_hash: string }).verifier_hash;
    expect(sent).toBe(sha256Hex(verifier));
    sessionStorage.removeItem(VERIFIER_KEY);
  });
});

test("the started setup's id outlives the page but not a Start over or a sign-out (oaf-ui#223)", async () => {
  sessionStorage.clear();
  const make = () => new SessionHolder({ baseUrl: "https://oaf.test", fetch: async () => new Response(null, { status: 500 }), channel: null, locks: null });
  const first = make();
  await first.startEnrolment("usr_1", async () => ({ enrollment_id: "enr_1", otpauth_uri: "otpauth://totp/x?secret=S" }));
  expect(sessionStorage.getItem("oaf.enrolment_id")).not.toContain("secret");
  first.dispose();

  const reloaded = make();
  expect(reloaded.pendingEnrolment("usr_1")).toBeNull();
  expect(reloaded.pendingEnrolmentId("usr_1")).toBe("enr_1");
  expect(reloaded.pendingEnrolmentId("usr_2")).toBeNull();
  reloaded.enrolmentDropped("usr_1");
  expect(reloaded.pendingEnrolmentId("usr_1")).toBeNull();
  reloaded.dispose();
  sessionStorage.clear();
});

test("another person's dropped setup leaves this tab's kept setup id alone", async () => {
  sessionStorage.clear();
  const name = `oaf-session-test-${Math.random()}`;
  const tab = new SessionHolder({ baseUrl: "https://oaf.test", fetch: async () => new Response(null, { status: 500 }), channel: new BroadcastChannel(name), locks: null });
  await tab.startEnrolment("usr_1", async () => ({ enrollment_id: "enr_1", otpauth_uri: "otpauth://totp/x?secret=S" }));
  const raw = new BroadcastChannel(name);
  raw.postMessage({ type: "enrolment_dropped", user: "usr_2" });
  await new Promise((done) => setTimeout(done, 100));
  expect(tab.pendingEnrolmentId("usr_1")).toBe("enr_1");
  expect(sessionStorage.getItem("oaf.enrolment_id")).toContain("enr_1");
  raw.postMessage({ type: "enrolment_dropped", user: "usr_1" });
  await vi.waitFor(() => expect(sessionStorage.getItem("oaf.enrolment_id")).toBeNull());
  tab.dispose();
  raw.close();
  sessionStorage.clear();
});
