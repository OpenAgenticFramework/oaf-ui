// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderScreen, renderSignedIn } from "../harness";
import SignIn from "../m01/SignIn";
import SignUp from "../m01/SignUp";
import { forgetSignUp } from "../m01/signUpOutcome";
import VerifyEmail from "../m01/VerifyEmail";
import People from "./People";

// What a sign-up on the page was told is kept in memory for the sign-in after it; each test is a new page.
afterEach(() => {
  forgetSignUp();
});

function admin(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "admin" };
  return fake;
}

async function invite(user: ReturnType<typeof userEvent.setup>, email: string) {
  const section = await screen.findByRole("region", { name: "Invite someone" });
  await user.type(within(section).getByLabelText("Email"), email);
  await user.click(within(section).getByRole("button", { name: "Send invite" }));
  return section;
}

test("on a server with no email the admin gets the whole invite link to pass on", async () => {
  const fake = admin();
  fake.verificationDelivery = "not_configured";
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();

  const section = await invite(user, "nina@example.test");

  const link = await within(section).findByRole("textbox", { name: "Invite link" });
  expect(link).toHaveValue(`${window.location.origin}/auth/invitation#token=tok_inv_1`);
  // And the code to pass on with it, for confirming the address at first sign-in.
  expect(within(section).getByRole("textbox", { name: "Invite code" })).toHaveValue("K7P2-0001");
  expect(within(section).getByText(/Send it a different way than the link/)).toBeVisible();
  expect(fake.requestsTo("/v1/invitations", "POST")[0].body).toEqual({ email: "nina@example.test", role: "builder" });
  // And the person now waits in the list.
  const pending = screen.getByRole("region", { name: "Waiting to join" });
  expect(await within(pending).findByRole("cell", { name: "nina@example.test" })).toBeVisible();
});

test("on a server that sends email the admin is told it went, and no link is shown", async () => {
  const fake = admin();
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();

  const section = await invite(user, "nina@example.test");

  expect(await within(section).findByRole("status")).toHaveTextContent("Invite sent to nina@example.test.");
  expect(within(section).queryByRole("textbox", { name: "Invite link" })).toBeNull();
  expect(within(section).queryByRole("textbox", { name: "Invite code" })).toBeNull();
});

test("the operator is told the email went, and still gets the link and code to copy", async () => {
  const fake = admin();
  fake.me = { ...fake.me, is_operator: true };
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();

  const section = await invite(user, "nina@example.test");

  expect(await within(section).findByText(/^Invite sent to nina@example\.test\./)).toBeVisible();
  expect(within(section).queryByText(/does not send email/)).toBeNull();
  expect(within(section).getByRole("textbox", { name: "Invite link" })).toHaveValue(`${window.location.origin}/auth/invitation#token=tok_inv_1`);
  await user.click(within(section).getByRole("button", { name: "Copy link" }));
  expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/auth/invitation#token=tok_inv_1`);
  await user.click(within(section).getByRole("button", { name: "Copy code" }));
  expect(await navigator.clipboard.readText()).toBe("K7P2-0001");
});

test("the operator can send a new link to somebody already waiting, and the old one stops working", async () => {
  const fake = admin();
  fake.me = { ...fake.me, is_operator: true };
  fake.invitationRows.push({ invitation_id: "inv_1", email: "nina@example.test", role: "viewer", team_ids: [], state: "pending", expires_at: new Date(Date.now() + 86_400_000).toISOString(), token: "tok_inv_1" });
  fake.issueInvitation("tok_inv_1", "nina@example.test");
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();
  const pending = await screen.findByRole("region", { name: "Waiting to join" });

  await user.click(await within(pending).findByRole("button", { name: "Send new link to nina@example.test" }));

  expect(await within(pending).findByRole("textbox", { name: "Invite link" })).toHaveValue(`${window.location.origin}/auth/invitation#token=tok_inv_2`);
  expect(within(pending).getByRole("textbox", { name: "Invite code" })).toHaveValue("K7P2-0002");
  expect(fake.invitationRows.map((r) => [r.role, r.state])).toEqual([["viewer", "revoked"], ["viewer", "pending"]]);

  // Taking the new one back takes its link off the screen too.
  await user.click(await within(pending).findByRole("button", { name: "Take back the invite for nina@example.test" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Take back" }));
  await waitFor(() => expect(within(pending).queryByRole("textbox", { name: "Invite link" })).toBeNull());
});

test("when a new link cannot be made, the invite already out keeps working", async () => {
  const fake = admin();
  fake.me = { ...fake.me, is_operator: true };
  // An owner made it: the caller is an admin, who may not invite owners.
  fake.invitationRows.push({ invitation_id: "inv_1", email: "nina@example.test", role: "owner", team_ids: [], state: "pending", expires_at: new Date(Date.now() + 86_400_000).toISOString(), token: "tok_inv_1" });
  await renderSignedIn(fake, () => <People />);
  const pending = await screen.findByRole("region", { name: "Waiting to join" });

  await userEvent.setup().click(await within(pending).findByRole("button", { name: "Send new link to nina@example.test" }));

  expect(await within(pending).findByRole("alert")).toBeVisible();
  expect(fake.invitationRows.map((r) => r.state)).toEqual(["pending"]);
});

test("an admin cannot pick a role above their own", async () => {
  const fake = admin();
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("combobox", { name: "Role" }));
  const offered = (await screen.findAllByRole("option")).map((o) => o.textContent);
  expect(offered).toEqual(["Viewer", "Operator", "Builder", "Admin"]);
});

test("somebody who is not an admin is told so and nothing is read", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "builder" };
  await renderSignedIn(fake, () => <People />);

  expect(await screen.findByText("Only admins and owners can invite people.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Send invite" })).toBeNull();
  expect(fake.requestsTo("/v1/invitations", "GET")).toHaveLength(0);
});

test("taking an invite back asks first, then the link stops working", async () => {
  const fake = admin();
  fake.verificationDelivery = "not_configured";
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();
  await invite(user, "nina@example.test");
  await invite(user, "omar@example.test");

  await user.click(await screen.findByRole("button", { name: "Take back the invite for nina@example.test" }));
  const dialog = await screen.findByRole("dialog", { name: "Take back this invite?" });
  expect(fake.invitationRows[0].state).toBe("pending");
  await user.click(within(dialog).getByRole("button", { name: "Take back" }));

  await waitFor(() => expect(fake.invitationRows[0].state).toBe("revoked"));
  const pending = screen.getByRole("region", { name: "Waiting to join" });
  await waitFor(() => expect(within(pending).queryByRole("cell", { name: "nina@example.test" })).toBeNull());
  // Only that one: the other invite is untouched.
  expect(within(pending).getByRole("cell", { name: "omar@example.test" })).toBeVisible();
  expect(fake.invitationRows[1].state).toBe("pending");
});

test("the link an admin copies opens the sign-up form, and signing up sends its token", async () => {
  const fake = admin();
  fake.verificationDelivery = "not_configured";
  fake.signInOptions = { methods: ["password"], sign_up: "invite_only" };
  const admins = await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();
  const section = await invite(user, "nina@example.test");
  const link = new URL(((await within(section).findByRole("textbox", { name: "Invite link" })) as HTMLInputElement).value);
  admins.unmount();

  // The invited person opens it in their own browser, signed out. Someone who already has an
  // account is told how to use the invite.
  window.history.replaceState(null, "", `${link.pathname}${link.hash}`);
  // Same fake, so the invite the admin made is the one the sign-up presents. Not resumed: signed out.
  const invited = fake;
  renderScreen(invited, () => <SignUp tokenName="token" />);
  expect(window.location.hash).toBe("");
  expect(await screen.findByRole("heading", { name: "Accept your invitation" })).toBeVisible();
  expect(screen.getByText(/Sign in, then open the invite link again\./)).toBeVisible();
  await user.type(screen.getByLabelText("Your name"), "Ana");
  await user.type(screen.getByLabelText("Email"), "nina@example.test");
  await user.click(screen.getByLabelText("Password"));
  await user.paste("a long enough password");
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste("a long enough password");
  await user.click(screen.getByRole("button", { name: "Create account" }));

  await waitFor(() => expect(invited.signUps).toHaveLength(1));
  expect(invited.signUps[0].invitation_token).toBe("tok_inv_1");
  // Still waiting until the address is confirmed; confirming it accepts the invite.
  expect(invited.invitationRows[0].state).toBe("pending");
  invited.issueVerificationToken("vt_nina", "nina@example.test");
  window.history.replaceState(null, "", "/verify-email#token=vt_nina");
  renderScreen(invited, () => <VerifyEmail />);
  expect(await screen.findByText("Your email is confirmed")).toBeVisible();
  expect(invited.invitationRows[0].state).toBe("accepted");
  // And she is now a member of the workspace the admin invited her to.
  expect(invited.memberships.find((m) => m.membership_id === "mem_inv_1")).toMatchObject({ workspace_name: "Acme", role: "builder", state: "active" });
});

/** Invite on a no-email server, sign up from the link, and answer the code the admin was shown. */
async function invitedAndSignedUp(): Promise<{ fake: FakeApi; code: string; user: ReturnType<typeof userEvent.setup> }> {
  const fake = admin();
  fake.verificationDelivery = "not_configured";
  fake.signInOptions = { methods: ["password"], sign_up: "invite_only" };
  const admins = await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();
  const section = await invite(user, "nina@example.test");
  const link = new URL(((await within(section).findByRole("textbox", { name: "Invite link" })) as HTMLInputElement).value);
  const code = (within(section).getByRole("textbox", { name: "Invite code" }) as HTMLInputElement).value;
  admins.unmount();
  window.history.replaceState(null, "", `${link.pathname}${link.hash}`);
  const form = renderScreen(fake, () => <SignUp tokenName="token" />);
  await user.type(await screen.findByLabelText("Your name"), "Nina");
  await user.type(screen.getByLabelText("Email"), "nina@example.test");
  await user.click(screen.getByLabelText("Password"));
  await user.paste("a long enough password");
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste("a long enough password");
  await user.click(screen.getByRole("button", { name: "Create account" }));
  await waitFor(() => expect(fake.signUps).toHaveLength(1));
  form.unmount();
  return { fake, code, user };
}

async function signInAs(user: ReturnType<typeof userEvent.setup>, fake: FakeApi, password: string) {
  window.history.replaceState(null, "", "/sign-in");
  renderScreen(fake, () => <SignIn />);
  // Just signed up on this page, so the address may already be there (oaf-ui#143).
  await user.clear(await screen.findByLabelText("Email"));
  await user.type(screen.getByLabelText("Email"), "nina@example.test");
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Sign in" }));
}

test("on a server with no email, the code the admin passed on confirms the address at first sign-in", async () => {
  const { fake, code, user } = await invitedAndSignedUp();
  await signInAs(user, fake, "a long enough password");

  // The first try is refused as unconfirmed, and the code field is offered beside it.
  // In the screen's own words: this server sends no email, so no link was sent (oaf-ui#143, A5).
  // Not a failure: the sign-in screen says it in the info tone (feedback states, F-077), not as an alert.
  expect(await screen.findByTestId("sign-in-notice")).toHaveTextContent("this server does not send email");
  expect(screen.getByTestId("sign-in-notice")).not.toHaveTextContent("We sent you a link");
  await user.type(screen.getByLabelText("Invite code"), code.toLowerCase().replace("-", ""));
  await user.click(screen.getByRole("button", { name: "Confirm and sign in" }));

  // Signed in for real: the page went home, which only a held session does.
  await waitFor(() => expect(window.location.pathname).toBe("/"));
  expect(fake.me.email).toBe("nina@example.test");
  expect(fake.requestsTo("/v1/auth/invitation-code")[0].body).toEqual({ email: "nina@example.test", password: "a long enough password", code: code.toLowerCase().replace("-", "") });
  expect(fake.invitationRows[0].state).toBe("accepted");
  expect(fake.memberships.find((m) => m.membership_id === "mem_inv_1")).toMatchObject({ role: "builder", state: "active" });
});

test("when signing in fails right after the code worked, the password is not left in the form", async () => {
  const { fake, code, user } = await invitedAndSignedUp();
  await signInAs(user, fake, "a long enough password");
  await user.type(await screen.findByLabelText("Invite code"), code);
  fake.failNext("POST", "/v1/auth/login/password", 503, "platform.unavailable");
  await user.click(screen.getByRole("button", { name: "Confirm and sign in" }));

  expect(await screen.findByRole("alert")).toBeVisible();
  expect(fake.accounts.get("nina@example.test")?.verified).toBe(true);
  expect(screen.getByLabelText("Password")).toHaveValue("");
});

test("a wrong invite code is refused and nobody joins", async () => {
  const { fake, user } = await invitedAndSignedUp();
  await signInAs(user, fake, "a long enough password");

  await user.type(await screen.findByLabelText("Invite code"), "AAAA-AAAA");
  await user.click(screen.getByRole("button", { name: "Confirm and sign in" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("That code did not work.");
  // The password stays for another try at the code.
  expect(screen.getByLabelText("Password")).toHaveValue("a long enough password");
  expect(fake.invitationRows[0].state).toBe("pending");
  expect(fake.accounts.get("nina@example.test")?.verified).toBe(false);
});

test("a wrong password never offers the code field", async () => {
  const { fake, user } = await invitedAndSignedUp();
  await signInAs(user, fake, "not her password at all");

  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByLabelText("Invite code")).toBeNull();
});

test("a code for an invite taken back confirms the address and says nobody joined", async () => {
  const { fake, code, user } = await invitedAndSignedUp();
  fake.invitationRows[0].state = "revoked";
  await signInAs(user, fake, "a long enough password");

  await user.type(await screen.findByLabelText("Invite code"), code);
  await user.click(screen.getByRole("button", { name: "Confirm and sign in" }));

  expect(await screen.findByRole("status")).toHaveTextContent("The invite could no longer be used");
  expect(fake.accounts.get("nina@example.test")?.verified).toBe(true);
  expect(fake.memberships.find((m) => m.membership_id === "mem_inv_1")).toBeUndefined();
});

test("a link that was taken back is no longer offered", async () => {
  const fake = admin();
  fake.verificationDelivery = "not_configured";
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();
  const section = await invite(user, "nina@example.test");
  expect(await within(section).findByRole("textbox", { name: "Invite link" })).toBeVisible();

  await user.click(await screen.findByRole("button", { name: "Take back the invite for nina@example.test" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Take back" }));

  await waitFor(() => expect(within(section).queryByRole("textbox", { name: "Invite link" })).toBeNull());
});

test("the link stays on screen when the list refresh after inviting fails", async () => {
  const fake = admin();
  fake.verificationDelivery = "not_configured";
  await renderSignedIn(fake, () => <People />);
  expect(await screen.findByText("Nobody is waiting to join.")).toBeVisible();
  fake.failNext("GET", "/v1/invitations", 500, "internal.error");

  const section = await invite(userEvent.setup(), "nina@example.test");
  await waitFor(() => expect(fake.requestsTo("/v1/invitations").filter((r) => r.method === "GET")).toHaveLength(2));

  expect(await within(section).findByRole("textbox", { name: "Invite link" })).toBeVisible();
});

test("the email field is locked while an invite is on its way", async () => {
  const fake = admin();
  await renderSignedIn(fake, () => <People />);
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("POST", "/v1/invitations", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  const section = await invite(userEvent.setup(), "nina@example.test");

  await waitFor(() => expect(within(section).getByLabelText("Email")).toBeDisabled());
  release();
  await waitFor(() => expect(within(section).getByLabelText("Email")).toBeEnabled());
});

test("a failed second invite leaves the first link on screen", async () => {
  const fake = admin();
  fake.verificationDelivery = "not_configured";
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();
  const section = await invite(user, "nina@example.test");
  const first = (await within(section).findByRole("textbox", { name: "Invite link" })) as HTMLInputElement;
  const firstLink = first.value;

  fake.failNext("POST", "/v1/invitations", 503, "platform.unavailable");
  await invite(user, "omar@example.test");

  expect(await within(section).findByRole("alert")).toBeVisible();
  expect(within(section).getByRole("textbox", { name: "Invite link" })).toHaveValue(firstLink);
});

test("an expired invite cannot be used to sign up", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.invitationRows.push({ invitation_id: "inv_8", email: "lia@example.test", role: "viewer", team_ids: [], state: "pending", expires_at: "2026-11-01T09:00:00.000Z", token: "tok_inv_8" });
  fake.issueInvitation("tok_inv_8", "lia@example.test");
  window.history.replaceState(null, "", "/auth/invitation#token=tok_inv_8");
  renderScreen(fake, () => <SignUp tokenName="token" />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Your name"), "Lia");
  await user.type(screen.getByLabelText("Email"), "lia@example.test");
  await user.click(screen.getByLabelText("Password"));
  await user.paste("a long enough password");
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste("a long enough password");
  await user.click(screen.getByRole("button", { name: "Create account" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("This invitation has expired. Ask for a new one.");
  expect(fake.signUps).toHaveLength(0);
});

test("an invite taken back between sign-up and confirming the address is not accepted", async () => {
  const fake = admin();
  fake.invitationRows.push({ invitation_id: "inv_7", email: "pia@example.test", role: "viewer", team_ids: [], state: "pending", expires_at: "2026-12-15T09:00:00.000Z", token: "tok_inv_7" });
  fake.accounts.set("pia@example.test", { password: "a long enough password", name: "Pia", verified: false, invitation_token: "tok_inv_7" });
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();

  // A planted row with no matching entry in the sign-up token list can still be taken back.
  await user.click(await screen.findByRole("button", { name: "Take back the invite for pia@example.test" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Take back" }));
  // The dialog closes only on a clean answer, not on an error after the row changed.
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.invitationRows[0].state).toBe("revoked");

  fake.issueVerificationToken("vt_pia", "pia@example.test");
  window.history.replaceState(null, "", "/verify-email#token=vt_pia");
  renderScreen(fake, () => <VerifyEmail />);
  expect(await screen.findByText("Your email is confirmed")).toBeVisible();
  expect(screen.getByText(/The invite could no longer be used, so you have not joined a workspace\./)).toBeVisible();
  expect(fake.invitationRows[0].state).toBe("revoked");
});

test("an invite whose email was not delivered says why, and Send again replaces it", async () => {
  const fake = admin();
  const expires = new Date(Date.now() + 86_400_000).toISOString();
  // The server gave up on Nina's email; Omar's is fine.
  fake.invitationRows.push(
    { invitation_id: "inv_1", email: "nina@example.test", role: "builder", team_ids: [], state: "pending", expires_at: expires, token: "tok_inv_1", delivery_error: "smtp_refused" },
    { invitation_id: "inv_2", email: "omar@example.test", role: "builder", team_ids: [], state: "pending", expires_at: expires, token: "tok_inv_2" },
  );
  fake.issueInvitation("tok_inv_1", "nina@example.test");
  fake.issueInvitation("tok_inv_2", "omar@example.test");
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();
  const pending = await screen.findByRole("region", { name: "Waiting to join" });
  const nina = (await within(pending).findByText("nina@example.test")).closest("tr")!;
  expect(within(nina as HTMLElement).getByText("Not delivered: the server refused the sender or the recipient.")).toBeVisible();
  const omar = within(pending).getByText("omar@example.test").closest("tr")!;
  expect(within(omar as HTMLElement).queryByText(/Not delivered/)).toBeNull();
  expect(within(omar as HTMLElement).queryByRole("button", { name: /Send the invite/ })).toBeNull();

  // On a server that has since turned email off, the new invite comes back as a link and code.
  fake.verificationDelivery = "not_configured";
  await user.click(within(nina as HTMLElement).getByRole("button", { name: "Send the invite to nina@example.test again" }));

  expect(await within(pending).findByRole("textbox", { name: "Invite link" })).toHaveValue(`${window.location.origin}/auth/invitation#token=tok_inv_3`);
  expect(within(pending).getByRole("textbox", { name: "Invite code" })).toBeVisible();
  expect(fake.requestsTo("/v1/invitations/inv_1", "DELETE")).toHaveLength(1);
  expect(fake.requestsTo("/v1/invitations", "POST").at(-1)!.body).toEqual({ email: "nina@example.test", role: "builder" });
  expect(fake.invitationRows.map((r) => [r.email, r.state])).toEqual([
    ["nina@example.test", "revoked"],
    ["omar@example.test", "pending"],
    ["nina@example.test", "pending"],
  ]);
});

