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

async function join(fake: FakeApi) {
  window.history.replaceState(null, "", "/auth/invitation#token=tok_inv_9");
  await renderSignedIn(fake, () => <AcceptInvitation />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Join workspace" }));
  return user;
}

test("a signed-in person who opens an invite link is offered to join, joins once, and the token leaves the address", async () => {
  const fake = withInvite("pending");
  window.history.replaceState(null, "", "/auth/invitation#token=tok_inv_9");
  await renderSignedIn(fake, () => <AcceptInvitation />);

  // Nothing is joined until the person says so.
  expect(await screen.findByText("You have been invited to join a workspace.")).toBeVisible();
  expect(fake.requestsTo("/v1/invitations/acceptance", "POST")).toEqual([]);
  expect(window.location.hash).toBe("");

  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Join workspace" }));
  expect(await screen.findByRole("status")).toHaveTextContent("You joined Gamma Works.");
  expect(fake.requestsTo("/v1/invitations/acceptance", "POST").map((r) => r.body)).toEqual([{ token: "tok_inv_9" }]);
  expect(fake.invitationRows[0].state).toBe("accepted");

  // Open workspace moves the person into the workspace they joined.
  await user.click(screen.getByRole("button", { name: "Open workspace" }));
  await waitFor(() => expect(fake.me.membership_id).toBe("mem_inv_9"));
  expect(fake.requestsTo("/v1/auth/switch", "POST").map((r) => r.body)).toEqual([{ membership_id: "mem_inv_9" }]);
  expect(window.location.pathname).toBe("/");
});

test("an invite sent to someone else is refused for the person signed in", async () => {
  const fake = withInvite("pending", "someone.else@example.test");
  await join(fake);

  expect(await screen.findByRole("alert")).toHaveTextContent("This invitation was sent to a different email address.");
  expect(fake.invitationRows[0].state).toBe("pending");
});

test("when joining fails for a moment, Try again uses the same invite without the link", async () => {
  const fake = withInvite("pending");
  fake.failNext("POST", "/v1/invitations/acceptance", 503, "platform.unavailable");
  const user = await join(fake);

  expect(await screen.findByRole("alert")).toBeVisible();
  expect(fake.invitationRows[0].state).toBe("pending");
  expect(window.location.hash).toBe("");
  await user.click(screen.getByRole("button", { name: "Try again" }));

  expect(await screen.findByRole("status")).toHaveTextContent("You joined Gamma Works.");
  expect(fake.invitationRows[0].state).toBe("accepted");
});

test("an invite past its expiry is refused as expired", async () => {
  const fake = withInvite("pending", undefined, "2026-11-01T09:00:00.000Z");
  await join(fake);

  expect(await screen.findByRole("alert")).toHaveTextContent("This invitation has expired. Ask for a new one.");
  expect(fake.invitationRows[0].state).toBe("pending");
});

test("an invite that was taken back says so", async () => {
  const fake = withInvite("revoked");
  await join(fake);

  expect(await screen.findByRole("alert")).toHaveTextContent("This invitation is not valid.");
  await waitFor(() => expect(screen.queryByRole("button", { name: "Open workspace" })).toBeNull());
});

test("joining a workspace that requires two-factor says where to set it up", async () => {
  const fake = withInvite("pending");
  const user = await join(fake);
  const open = await screen.findByRole("button", { name: "Open workspace" });
  fake.failNext("POST", "/v1/auth/switch", 403, "auth.two_factor_enrolment_required");
  await user.click(open);

  expect(await screen.findByRole("link", { name: "Set it up, then switch again" })).toHaveAttribute("href", "/account/two-factor");
});

test("joining is busy while it is sent, then said in the success look", async () => {
  const fake = withInvite("pending");
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("POST", "/v1/invitations/acceptance", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await join(fake);
  expect(await screen.findByRole("button", { name: /Working/ })).toHaveAttribute("aria-busy", "true");
  release();
  const joined = await screen.findByTestId("invitation-joined");
  expect(joined.querySelector("[data-draw-icon]")).toHaveClass("text-success");
});
