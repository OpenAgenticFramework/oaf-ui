// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { afterEach, expect, test } from "vitest";
import { FAKE_APPROVAL_LINK, FakeApi } from "./fake";
import { createLinkClient, forgetApprovalLink, takeApprovalLink } from "./approvalLink";
import { SessionHolder } from "./session";

afterEach(() => forgetApprovalLink());

function at(path: string, hash: string) {
  const calls: string[] = [];
  const location = { pathname: path, search: "", hash };
  const history = {
    replaceState: (_d: unknown, _u: string, url?: string | URL | null) => {
      calls.push(String(url));
      location.hash = "";
    },
  };
  return { location, history, calls };
}

test("the link leaves the address at once and is held in memory for its own path only", () => {
  const { location, history, calls } = at("/approve/pact_1", `#${FAKE_APPROVAL_LINK}`);
  expect(takeApprovalLink(location, history)).toBe(FAKE_APPROVAL_LINK);
  expect(calls).toEqual(["/approve/pact_1"]);
  expect(location.hash).toBe("");
  // StrictMode's second render, with the address already clean: the same value, nothing replaced.
  expect(takeApprovalLink(location, history)).toBe(FAKE_APPROVAL_LINK);
  expect(calls).toHaveLength(1);
  // Another action's page never sees it.
  expect(takeApprovalLink({ ...location, pathname: "/approve/pact_2" }, history)).toBeNull();
});

test("a fragment that is not an approval link is cleared and never becomes a bearer", () => {
  const { location, history, calls } = at("/approve/pact_1", "#code=abc");
  expect(takeApprovalLink(location, history)).toBeNull();
  expect(calls).toEqual(["/approve/pact_1"]);
});

test("the link client presents the link, never the session's token, and no cookie", async () => {
  const fake = new FakeApi({ signedIn: true });
  const id = fake.plantPendingAction({ kind: "workflow_approval", created_by_kind: "session", created_by_subject: "usr_2" });
  fake.issueApprovalLink(id, { credential: FAKE_APPROVAL_LINK, recipient: "usr_3" });
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  expect(session.token).not.toBeNull();
  const client = createLinkClient(session, FAKE_APPROVAL_LINK);
  const { data } = await client.POST("/v1/pending-actions/{action_id}/approve", { params: { path: { action_id: id } }, body: { comment: null } });
  expect(data?.status).toBe("approved");
  expect(data?.answered_by_kind).toBe("approval_link");
  const sent = fake.requestsTo(`/v1/pending-actions/${id}/approve`, "POST")[0];
  expect(sent.headers.get("authorization")).toBe(`Bearer ${FAKE_APPROVAL_LINK}`);
  expect(sent.credentials).toBe("omit");
  // Answered once: the link admits nothing more.
  const again = await client.GET("/v1/pending-actions/{action_id}", { params: { path: { action_id: id } } });
  expect(again.error?.error.code).toBe("auth.forbidden");
});
