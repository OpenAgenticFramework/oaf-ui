// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AcceptInvitation from "./AcceptInvitation";

function withInvite(state: "pending" | "revoked", email?: string, expires_at = "2026-12-15T09:00:00.000Z"): FakeApi {
  const fake = new FakeApi();
  fake.invitationRows.push({
    invitation_id: "inv_9",
    email: email ?? fake.me.email,
    workspace_name: "Gamma Works",
    role: "builder",
    team_ids: [],
    state,
    expires_at,
    token: "tok_inv_9",
  });
  return fake;
}

test("a signed-in person who opens an invite link joins, once, and the token leaves the address", async () => {
  const fake = withInvite("pending");
  window.history.replaceState(null, "", "/auth/invitation#token=tok_inv_9");
  await renderSignedIn(fake, () => <AcceptInvitation />);

  expect(await screen.findByRole("status")).toHaveTextContent("You have joined the workspace.");
  expect(fake.requestsTo("/v1/invitations/acceptance", "POST").map((r) => r.body)).toEqual([{ token: "tok_inv_9" }]);
  expect(fake.invitationRows[0].state).toBe("accepted");
  expect(window.location.hash).toBe("");

  // Continue moves the person into the workspace they joined.
  await userEvent.setup().click(screen.getByRole("button", { name: "Continue" }));
  await waitFor(() => expect(fake.me.membership_id).toBe("mem_inv_9"));
  expect(fake.requestsTo("/v1/auth/switch", "POST").map((r) => r.body)).toEqual([{ membership_id: "mem_inv_9" }]);
  expect(window.location.pathname).toBe("/");
});

test("an invite sent to someone else is refused for the person signed in", async () => {
  const fake = withInvite("pending", "someone.else@example.test");
  window.history.replaceState(null, "", "/auth/invitation#token=tok_inv_9");
  await renderSignedIn(fake, () => <AcceptInvitation />);

  expect(await screen.findByRole("alert")).toHaveTextContent("This invitation was sent to a different email address.");
  expect(fake.invitationRows[0].state).toBe("pending");
});

test("when accepting fails for a moment, Try again uses the same invite without the link", async () => {
  const fake = withInvite("pending");
  fake.failNext("POST", "/v1/invitations/acceptance", 503, "platform.unavailable");
  window.history.replaceState(null, "", "/auth/invitation#token=tok_inv_9");
  await renderSignedIn(fake, () => <AcceptInvitation />);

  expect(await screen.findByRole("alert")).toBeVisible();
  expect(fake.invitationRows[0].state).toBe("pending");
  expect(window.location.hash).toBe("");
  await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));

  expect(await screen.findByRole("status")).toHaveTextContent("You have joined the workspace.");
  expect(fake.invitationRows[0].state).toBe("accepted");
});

test("an invite past its expiry is refused as expired", async () => {
  const fake = withInvite("pending", undefined, "2026-11-01T09:00:00.000Z");
  window.history.replaceState(null, "", "/auth/invitation#token=tok_inv_9");
  await renderSignedIn(fake, () => <AcceptInvitation />);

  expect(await screen.findByRole("alert")).toHaveTextContent("This invitation has expired. Ask for a new one.");
  expect(fake.invitationRows[0].state).toBe("pending");
});

test("an invite that was taken back says so", async () => {
  const fake = withInvite("revoked");
  window.history.replaceState(null, "", "/auth/invitation#token=tok_inv_9");
  await renderSignedIn(fake, () => <AcceptInvitation />);

  expect(await screen.findByRole("alert")).toHaveTextContent("This invitation is not valid.");
  await waitFor(() => expect(screen.queryByRole("button", { name: "Continue" })).toBeNull());
});
