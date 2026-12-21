// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderScreen } from "../harness";
import SignUp from "./SignUp";
import { forgetSignUp, lastSignUp } from "./signUpOutcome";
import VerifyEmail from "./VerifyEmail";

afterEach(() => {
  forgetSignUp();
});

const GOOD_PASSWORD = "a long enough password";

async function fill(fake: FakeApi, opts: { email?: string; password?: string } = {}) {
  const rendered = renderScreen(fake, () => <SignUp />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Your name"), "Ana Pérez");
  await user.type(screen.getByLabelText("Email"), opts.email ?? "new@example.test");
  await user.type(screen.getByLabelText("Password"), opts.password ?? GOOD_PASSWORD);
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste(opts.password ?? GOOD_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Create account" }));
  return rendered;
}

test("sends the sign-up and then says to look for the email", async () => {
  const fake = new FakeApi({ signedIn: false });
  await fill(fake);

  await waitFor(() => expect(fake.signUps).toHaveLength(1));
  expect(fake.signUps[0]).toMatchObject({ email: "new@example.test", name: "Ana Pérez", language: "en" });
  expect(await screen.findByText("Check your email")).toBeVisible();
  // 202 is not a session: nothing may read as signed in here.
  expect(fake.lastToken).toBeNull();
});

test("the language sent is the one the person is reading, not a guess", async () => {
  const fake = new FakeApi({ signedIn: false });
  await fill(fake);
  await waitFor(() => expect(fake.signUps).toHaveLength(1));
  expect(fake.signUps[0].language).toBe("en");
});

test("a second password that differs stops the sign-up and says why", async () => {
  const fake = new FakeApi({ signedIn: false });
  renderScreen(fake, () => <SignUp />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Your name"), "Ana Pérez");
  await user.type(screen.getByLabelText("Email"), "new@example.test");
  await user.type(screen.getByLabelText("Password"), GOOD_PASSWORD);
  await user.type(screen.getByLabelText("Confirm password"), "a long enough passwort{Enter}");

  // Said on submit (validation B), as an alert, with focus on the field; the button stays usable.
  expect(await screen.findByRole("alert")).toHaveTextContent("The passwords do not match.");
  expect(screen.getByLabelText("Confirm password")).toHaveAccessibleDescription("The passwords do not match.");
  await waitFor(() => expect(screen.getByLabelText("Confirm password")).toHaveFocus());
  expect(screen.getByRole("button", { name: "Create account" })).not.toBeDisabled();
  expect(fake.signUps).toHaveLength(0);

  await user.clear(screen.getByLabelText("Confirm password"));
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste(GOOD_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Create account" }));
  await waitFor(() => expect(fake.signUps).toHaveLength(1));
});

test("an install with no email delivery says what to do instead", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.verificationDelivery = "not_configured";
  await fill(fake);

  // "Check your email" would be a lie on this install: no email was sent and none will be.
  expect(await screen.findByText("Ask your administrator to confirm your account")).toBeVisible();
  expect(screen.queryByText("Check your email")).toBeNull();
  // Kept for the sign-in that follows, so its refusal does not claim a link was sent.
  expect(lastSignUp()).toEqual({ email: "new@example.test", verification: "not_configured", invited: false });
});

test("an invited sign-up on a server with no email says to confirm with the invite code (oaf-ui#143)", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.verificationDelivery = "not_configured";
  fake.signInOptions = { methods: ["password"], sign_up: "invite_only" };
  fake.issueInvitation("inv_code");
  window.history.replaceState(null, "", "/sign-up#invitation_token=inv_code");
  await fill(fake);

  expect(await screen.findByRole("heading", { name: "Confirm your account with your invite code" })).toBeVisible();
  expect(
    screen.getByText("This server does not send email. Sign in with new@example.test and your password, then enter the invite code the person who invited you gave you."),
  ).toBeVisible();
  expect(screen.queryByText("Ask your administrator to confirm your account")).toBeNull();
  expect(lastSignUp()).toMatchObject({ verification: "not_configured", invited: true });
});

test("an address that already has an account is told so by the API's own message", async () => {
  const fake = new FakeApi({ signedIn: false });
  await fill(fake, { email: fake.me.email });

  expect(await screen.findByRole("alert")).toHaveTextContent("An account with this email already exists.");
  expect(fake.signUps).toHaveLength(0);
});

test("a password the server refuses is shown as the server's reason", async () => {
  const fake = new FakeApi({ signedIn: false });
  await fill(fake, { password: "short" });

  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a longer password.");
});

test("an invitation-only server refuses and says why", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.signInOptions = { methods: ["password"], sign_up: "invite_only" };
  await fill(fake);

  expect(await screen.findByRole("alert")).toHaveTextContent("Sign-up on this server is by invitation only.");
});

test("an invitation link signs up with its token, which never reaches the address bar", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.signInOptions = { methods: ["password"], sign_up: "invite_only" };
  // Issued, because the fake refuses an invitation nobody sent — as the service does.
  fake.issueInvitation("inv_abc");
  window.history.replaceState(null, "", "/sign-up#invitation_token=inv_abc");

  await fill(fake);

  await waitFor(() => expect(fake.signUps).toHaveLength(1));
  expect(fake.signUps[0].invitation_token).toBe("inv_abc");
  // Read from the fragment and cleared: a credential in a link must not stay in history or referrer.
  expect(window.location.hash).toBe("");
  expect(window.location.search).toBe("");
});

test("an invitation link that names its address starts the form with it (oaf-ui#143)", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.signInOptions = { methods: ["password"], sign_up: "invite_only" };
  fake.issueInvitation("inv_named", "invited@example.test");
  window.history.replaceState(null, "", "/auth/invitation#token=inv_named&email=invited%40example.test");
  renderScreen(fake, () => <SignUp tokenName="token" />);

  expect(await screen.findByLabelText("Email")).toHaveValue("invited@example.test");
  // Neither the token nor the address is left in the address bar.
  expect(window.location.hash).toBe("");

  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Your name"), "Invitada");
  await user.type(screen.getByLabelText("Password"), GOOD_PASSWORD);
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste(GOOD_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Create account" }));
  await waitFor(() => expect(fake.signUps).toHaveLength(1));
  expect(fake.signUps[0]).toMatchObject({ email: "invited@example.test", invitation_token: "inv_named" });
});

test("an address in a link with no invitation is not taken", async () => {
  const fake = new FakeApi({ signedIn: false });
  window.history.replaceState(null, "", "/sign-up#email=someone%40example.test");
  renderScreen(fake, () => <SignUp />);

  expect(await screen.findByLabelText("Email")).toHaveValue("");
});

test("an invitation is spent once: the same link cannot sign up a second person", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.signInOptions = { methods: ["password"], sign_up: "invite_only" };
  fake.issueInvitation("inv_once");
  window.history.replaceState(null, "", "/sign-up#invitation_token=inv_once");

  const first = await fill(fake, { email: "first@example.test" });
  await waitFor(() => expect(fake.signUps).toHaveLength(1));
  first.unmount();

  window.history.replaceState(null, "", "/sign-up#invitation_token=inv_once");
  await fill(fake, { email: "second@example.test" });

  expect(await screen.findByRole("alert")).toHaveTextContent("This invitation is not valid.");
  expect(fake.signUps).toHaveLength(1);
});

test("an invitation sent to one address is refused for another", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.signInOptions = { methods: ["password"], sign_up: "invite_only" };
  fake.issueInvitation("inv_bound", "invited@example.test");
  window.history.replaceState(null, "", "/sign-up#invitation_token=inv_bound");

  await fill(fake, { email: "someone.else@example.test" });

  expect(await screen.findByRole("alert")).toHaveTextContent("This invitation was sent to a different email address.");
  expect(fake.signUps).toHaveLength(0);
});

test("the password is gone from the form even when the call never answered", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.setNetworkDown(true);

  await fill(fake);

  // A thrown transport error used to skip the line that cleared it, leaving the secret in a field
  // on a screen somebody may walk away from.
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByLabelText("Password")).toHaveValue("");
  expect(screen.getByLabelText("Confirm password")).toHaveValue("");
  expect(document.body.innerHTML).not.toContain(GOOD_PASSWORD);
});

test("signing up, verifying and then signing in with the new password", async () => {
  // The lifecycle in one place: the browser test cannot carry an account across a page load, so
  // the claim "a new account can sign in" is measured here, against one fake.
  const fake = new FakeApi({ signedIn: false });
  fake.issueVerificationToken("vt_flow", "flow@example.test");
  const { session, unmount } = await fill(fake, { email: "flow@example.test" });
  expect(await screen.findByText("Check your email")).toBeVisible();
  unmount();

  // **Before verification the account cannot sign in**, which is what makes the step in the middle
  // part of the flow rather than decoration. Without this the test passed with verification
  // removed entirely.
  await expect(session.signInWithPassword("flow@example.test", GOOD_PASSWORD)).rejects.toMatchObject({
    error: { code: "auth.email_not_verified" },
  });

  window.history.replaceState(null, "", "/verify-email#token=vt_flow");
  renderScreen(fake, () => <VerifyEmail />);
  expect(await screen.findByText("Your email is confirmed")).toBeVisible();

  expect(await session.signInWithPassword("flow@example.test", GOOD_PASSWORD)).toBe("signed_in");
  // And the session belongs to the account that just signed in, not to the seeded one.
  expect(fake.me.email).toBe("flow@example.test");
  expect(fake.me.name).toBe("Ana Pérez");
});

test("a mismatch is not said while the second password is still being typed", async () => {
  renderScreen(new FakeApi({ signedIn: false }), () => <SignUp />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Password"), GOOD_PASSWORD);
  await user.type(screen.getByLabelText("Confirm password"), "a long");
  expect(screen.queryByText("The passwords do not match.")).toBeNull();
});

test("Create account is busy while the sign-up is sent", async () => {
  const fake = new FakeApi({ signedIn: false });
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("POST", "/v1/auth/sign-up", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  renderScreen(fake, () => <SignUp />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Your name"), "Ana Pérez");
  await user.type(screen.getByLabelText("Email"), "new@example.test");
  await user.type(screen.getByLabelText("Password"), GOOD_PASSWORD);
  await user.type(screen.getByLabelText("Confirm password"), GOOD_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Create account" }));
  expect(await screen.findByRole("button", { name: /Creating/ })).toHaveAttribute("aria-busy", "true");
  release();
  const next = await screen.findByTestId("sign-up-next");
  expect(next).toHaveAttribute("data-tone", "info");
});
