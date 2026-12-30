// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FAKE_PASSWORD, FAKE_STEP_UP_CODE, FakeApi } from "../../api/fake";
import { VERIFIER_KEY } from "../../api/session";
import { leaveOrigin } from "../../shell/router";
import { renderScreen } from "../harness";
import { RETURN_KEY } from "./returnTo";
import SignIn from "./SignIn";
import { forgetSignUp, rememberSignUp } from "./signUpOutcome";

/**
 * Leaving this origin is the one thing the real browser does that jsdom will neither perform nor
 * let a test observe — it refuses to navigate and refuses to let `location.assign` be redefined.
 * Only that function is replaced; routing inside the page is the real thing.
 */
vi.mock("../../shell/router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shell/router")>()),
  leaveOrigin: vi.fn(),
}));

afterEach(() => {
  vi.mocked(leaveOrigin).mockClear();
  window.history.replaceState(null, "", "/");
  forgetSignUp();
});

/** An account that exists and has not confirmed its address yet. */
function unconfirmed(fake: FakeApi, email = "new@example.test") {
  fake.accounts.set(email, { password: FAKE_PASSWORD, name: "Nueva", verified: false });
  return email;
}

async function signInAs(email: string) {
  const user = userEvent.setup();
  const field = await screen.findByLabelText("Email");
  await user.clear(field);
  await user.type(field, email);
  await user.type(screen.getByLabelText("Password"), FAKE_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Sign in" }));
}

async function signIn(fake: FakeApi, password = FAKE_PASSWORD) {
  const rendered = renderScreen(fake, () => <SignIn />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Email"), fake.me.email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  return rendered;
}

test("signs in with a password and leaves the holder holding the session", async () => {
  const fake = new FakeApi({ signedIn: false });
  const { session } = await signIn(fake);

  await waitFor(() => expect(session.state).toBe("signed_in"));
  expect(session.token).toBe(fake.lastToken);
});

test("signed in from a deep link, the person stays on the page they asked for (oaf-ui#143)", async () => {
  window.history.replaceState(null, "", "/agents?new=1");
  const fake = new FakeApi({ signedIn: false });
  const { session } = await signIn(fake);

  await waitFor(() => expect(session.state).toBe("signed_in"));
  expect(window.location.pathname + window.location.search).toBe("/agents?new=1");
});

test("signed in on the sign-in form itself, the person goes home", async () => {
  window.history.replaceState(null, "", "/sign-in");
  const fake = new FakeApi({ signedIn: false });
  const { session } = await signIn(fake);

  await waitFor(() => expect(session.state).toBe("signed_in"));
  await waitFor(() => expect(window.location.pathname).toBe("/"));
});

test("a provider sign-in started on a deep link keeps it for the way back", async () => {
  window.history.replaceState(null, "", "/runs");
  const fake = new FakeApi({ signedIn: false });
  fake.signInOptions = { methods: ["password", "google"], sign_up: "open" };
  renderScreen(fake, () => <SignIn />);

  await userEvent.setup().click(await screen.findByRole("button", { name: "Continue with Google" }));

  await waitFor(() => expect(vi.mocked(leaveOrigin)).toHaveBeenCalled());
  expect(sessionStorage.getItem(RETURN_KEY)).toBe("/runs");
});

// oaf-ui#143 (A5): the service's sentence says a link was sent, which is false with no email.
test("an unconfirmed address, with nothing known about email, is told what is true either way", async () => {
  const fake = new FakeApi({ signedIn: false });
  const email = unconfirmed(fake);
  renderScreen(fake, () => <SignIn />);
  await signInAs(email);

  // A situation to act on, not a failure: the info tone, not the red danger box (F-077). It answers the
  // person's own Sign in, so it is said at once: the one alert on the page.
  const notice = await screen.findByTestId("sign-in-notice");
  expect(notice).toHaveAttribute("data-tone", "info");
  expect(screen.getAllByRole("alert")).toEqual([notice]);
  expect(notice).toHaveTextContent("Your email address is not confirmed yet. If you got an email to confirm it, open its link. If you were given an invite code, enter it below.");
  expect(notice).not.toHaveTextContent("We sent you a link");
  // The service's code and reference stay: only the words are this screen's.
  expect(within(notice).getByText("Show technical details")).toBeVisible();
  expect(screen.getByLabelText("Invite code")).toBeVisible();
});

test("after a sign-up told the server sends no email, the refusal says so and points at the code", async () => {
  const fake = new FakeApi({ signedIn: false });
  const email = unconfirmed(fake);
  rememberSignUp({ email, verification: "not_configured", invited: true });
  renderScreen(fake, () => <SignIn />);
  // The address the account was just made with is already in the form.
  expect(await screen.findByLabelText("Email")).toHaveValue(email);
  await signInAs(email);

  const notice = await screen.findByTestId("sign-in-notice");
  expect(notice).toHaveTextContent("Your email address is not confirmed yet, and this server does not send email. Enter the invite code you were given below, or ask your administrator to confirm your account.");
  expect(notice).not.toHaveTextContent("We sent you a link");
});

test("after a sign-up told a link was sent, the service's own sentence is the true one", async () => {
  const fake = new FakeApi({ signedIn: false });
  const email = unconfirmed(fake);
  rememberSignUp({ email, verification: "sent", invited: false });
  renderScreen(fake, () => <SignIn />);
  await signInAs(email);

  expect(await screen.findByTestId("sign-in-notice")).toHaveTextContent("Confirm your email address first. We sent you a link.");
});

test("the password is in the login body and in nothing else, and in no input afterwards", async () => {
  const fake = new FakeApi({ signedIn: false });
  const { session } = await signIn(fake);
  await waitFor(() => expect(session.state).toBe("signed_in"));

  const carrying = fake.requests.filter((r) => JSON.stringify(r.body ?? "").includes(FAKE_PASSWORD));
  expect(carrying.map((r) => r.path)).toEqual(["/v1/auth/login/password"]);
  // Not left in the DOM for the next person at this machine, and never in storage.
  expect(document.body.innerHTML).not.toContain(FAKE_PASSWORD);
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(FAKE_PASSWORD);
});

test("the password field is a password field and asks for the right autofill", async () => {
  const fake = new FakeApi({ signedIn: false });
  renderScreen(fake, () => <SignIn />);

  const password = await screen.findByLabelText("Password");
  expect(password).toHaveAttribute("type", "password");
  expect(password).toHaveAttribute("autocomplete", "current-password");
  expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "username");
});

test("a wrong password is shown by its own message, not as a generic failure", async () => {
  const fake = new FakeApi({ signedIn: false });
  const { session } = await signIn(fake, "not the password");

  expect(await screen.findByRole("alert")).toHaveTextContent("The email or password is wrong.");
  expect(session.state).toBe("signed_out");
  // The form is still there to try again, with the password cleared and the email kept.
  expect(screen.getByLabelText("Email")).toHaveValue(fake.me.email);
  expect(screen.getByLabelText("Password")).toHaveValue("");
});

test("after a refused sign-in the focus is in the password field, which is empty and ready to retype (oaf-ui#166)", async () => {
  const fake = new FakeApi({ signedIn: false });
  await signIn(fake, "not the password");

  expect(await screen.findByRole("alert")).toHaveTextContent("The email or password is wrong.");
  const password = screen.getByLabelText("Password");
  expect(password).toHaveValue("");
  await waitFor(() => expect(password).toHaveFocus());
  // The keyboard goes on from there: what is typed lands in the password, and Enter sends it.
  const user = userEvent.setup();
  await user.keyboard(`${FAKE_PASSWORD}{Enter}`);
  await waitFor(() => expect(fake.requestsTo("/v1/auth/login/password")).toHaveLength(2));
});

test("a person who went to another field while the password was checked is not taken back from it (oaf-ui#166)", async () => {
  const fake = new FakeApi({ signedIn: false });
  let answer: (r: Response) => void = () => {};
  let held: Parameters<typeof fake.answerUnheld>[0] | undefined;
  fake.on("POST", "/v1/auth/login/password", (req) => {
    held = req;
    return new Promise<Response>((resolve) => (answer = resolve));
  });
  renderScreen(fake, () => <SignIn />);
  await signInAs(fake.me.email);
  await screen.findByRole("button", { name: /Checking/ });
  // Fixing the address while the old one is being checked.
  const email = screen.getByLabelText("Email");
  email.focus();
  fake.accounts.delete(fake.me.email);
  answer(await fake.answerUnheld(held!));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByLabelText("Password")).toHaveValue("");
  expect(email).toHaveFocus();
});

test("an account that needs a second factor is taken to the challenge, not left on the form", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.secondFactorEmails.add(fake.me.email);
  const { session } = await signIn(fake);

  const field = await screen.findByLabelText("Verification code");
  // The form it replaces is gone: the password is accepted, and re-typing it would start again.
  expect(screen.queryByLabelText("Password")).toBeNull();
  expect(session.state).toBe("signed_out");
  expect(session.token).toBeNull();

  const user = userEvent.setup();
  await user.type(field, FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Continue" }));

  await waitFor(() => expect(session.state).toBe("signed_in"));
  expect(fake.requestsTo("/v1/auth/login/second-factor")).toHaveLength(1);
  expect(window.location.pathname).toBe("/");
});

test("the code typed into the challenge goes to one call and is left in no field", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.secondFactorEmails.add(fake.me.email);
  const { session } = await signIn(fake);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Verification code"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await waitFor(() => expect(session.state).toBe("signed_in"));

  const carrying = fake.requests.filter((r) => JSON.stringify(r.body ?? "").includes(FAKE_STEP_UP_CODE));
  expect(carrying.map((r) => r.path)).toEqual(["/v1/auth/login/second-factor"]);
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(FAKE_STEP_UP_CODE);
});

test("abandoning the challenge comes back to the form rather than to nothing", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.secondFactorEmails.add(fake.me.email);
  await signIn(fake);
  await screen.findByLabelText("Verification code");

  await userEvent.setup().click(screen.getByRole("button", { name: "Start again" }));

  // On this screen "start again" cannot be a link to /sign-in: that is the address already.
  expect(await screen.findByLabelText("Password")).toBeVisible();
  expect(screen.queryByLabelText("Verification code")).toBeNull();
});

test("a button per configured provider, in one order, and none for a method with no button", async () => {
  const fake = new FakeApi({ signedIn: false });
  // `oidc` before `google` in the answer, and a method this screen has no button for.
  fake.signInOptions = { methods: ["oidc", "password", "saml", "google"], sign_up: "open" };
  renderScreen(fake, () => <SignIn />);

  await screen.findByRole("button", { name: "Continue with Google" });
  const buttons = screen.getAllByRole("button").map((b) => b.textContent);
  expect(buttons).toEqual(["Continue with Google", "Continue with single sign-on", "Sign in"]);
  // The password form is offered whatever the answer says: it is the one door on every install.
  expect(screen.getByLabelText("Password")).toBeVisible();
});

test("no provider buttons on an installation that has configured none", async () => {
  // The control is the configured install, under the same waiting: an absence assertion on its own
  // would pass before the answer had arrived, whatever the answer was.
  const configured = new FakeApi({ signedIn: false });
  configured.signInOptions = { methods: ["password", "microsoft"], sign_up: "open" };
  const first = renderScreen(configured, () => <SignIn />);
  expect(await screen.findByRole("button", { name: "Continue with Microsoft" })).toBeVisible();
  first.unmount();

  const bare = new FakeApi({ signedIn: false });
  renderScreen(bare, () => <SignIn />);
  await waitFor(() => expect(bare.requestsTo("/v1/auth/sign-in-options")).toHaveLength(1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeVisible());
  expect(screen.queryByRole("button", { name: /^Continue with/ })).toBeNull();
});

test("a provider button starts the login and sends the person to the address the service answered", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.signInOptions = { methods: ["password", "google"], sign_up: "open" };
  renderScreen(fake, () => <SignIn />);

  await userEvent.setup().click(await screen.findByRole("button", { name: "Continue with Google" }));

  await waitFor(() => expect(vi.mocked(leaveOrigin)).toHaveBeenCalledWith("https://idp.example.test/authorize"));
  const [start] = fake.requestsTo("/v1/auth/login/start");
  expect((start.body as { provider: string }).provider).toBe("google");
  // Only the hash goes out, and the verifier it was made from stays in this browser for the
  // callback to spend (M16 section 1).
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  expect(verifier).toBeTruthy();
  expect(JSON.stringify(start.body)).not.toContain(verifier);
});

test("a refused start says so and leaves the form usable rather than sending anybody anywhere", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.signInOptions = { methods: ["password", "google"], sign_up: "open" };
  fake.failNext("POST", "/v1/auth/login/start", 500, "platform.internal");
  renderScreen(fake, () => <SignIn />);

  await userEvent.setup().click(await screen.findByRole("button", { name: "Continue with Google" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong on our side. Try again shortly.");
  expect(vi.mocked(leaveOrigin)).not.toHaveBeenCalled();
  // Settled first, so "still usable" is read from what the failure finally left on screen rather
  // than from a frame that has not caught up. **What makes this assertion stable is not the flush**
  // — it is that a refused start no longer clears the query cache (`ApiProvider`). While it did,
  // this test's outcome was a race between that clear and the refetch after it: green here, red in
  // CI, on a defect the words of the test did describe and the timing decided whether it saw.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
  // The sign-up link is read from the same answer as the buttons, so it is the other half of the
  // same question: did a failed attempt cost this page what it had read before it?
  expect(screen.getByRole("link", { name: "Create an account" })).toBeVisible();
  // The attempt ended, so nothing is left in storage for a callback to try to finish.
  expect(sessionStorage.getItem(VERIFIER_KEY)).toBeNull();
});

test("offers to create an account where sign-up is open", async () => {
  const fake = new FakeApi({ signedIn: false });
  renderScreen(fake, () => <SignIn />);
  expect(await screen.findByRole("link", { name: "Create an account" })).toBeVisible();
});

test("and does not offer it on an invitation-only server", async () => {
  // **The open install is the control, in the same test and under the same waiting.** The link is
  // absent before the answer arrives, so an absence assertion on its own passes whatever the
  // server said — and waiting for the request to be *recorded* only proves it was sent. Proving
  // the open install's link appears under this discipline is what makes the absence below mean
  // something: the same pipeline, given the other answer, renders the other outcome.
  const open = new FakeApi({ signedIn: false });
  const first = renderScreen(open, () => <SignIn />);
  expect(await screen.findByRole("link", { name: "Create an account" })).toBeVisible();
  expect(screen.queryByText(/Sign-up is by invitation only/)).toBeNull();
  first.unmount();

  const invite = new FakeApi({ signedIn: false });
  invite.signInOptions = { methods: ["password"], sign_up: "invite_only" };
  renderScreen(invite, () => <SignIn />);
  await waitFor(() => expect(invite.requestsTo("/v1/auth/sign-in-options")).toHaveLength(1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeVisible());
  expect(screen.queryByRole("link", { name: "Create an account" })).toBeNull();
  // In its place, the page says why there is no link.
  expect(screen.getByText("Sign-up is by invitation only. Ask an admin for an invite.")).toBeVisible();
});

test("a sign-in-options failure hides the link without being stored as the answer", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.failNext("GET", "/v1/auth/sign-in-options", 503, "platform.unavailable");
  const { unmount } = renderScreen(fake, () => <SignIn />);

  await waitFor(() => expect(fake.requestsTo("/v1/auth/sign-in-options")).toHaveLength(1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeVisible());
  // Not knowing looks like invitation-only, and signing in still works. What must not happen is
  // the failure being kept as configuration: the next mount asks again.
  expect(screen.queryByRole("link", { name: "Create an account" })).toBeNull();
  expect(screen.queryByText(/Sign-up is by invitation only/)).toBeNull();
  unmount();

  renderScreen(fake, () => <SignIn />);
  expect(await screen.findByRole("link", { name: "Create an account" })).toBeVisible();
});

test("says so when the service cannot be reached at all", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.setNetworkDown(true);
  await signIn(fake);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "The service cannot be reached. Check your connection and try again.",
  );
});

test("a superseded attempt does not send the person home from wherever they went", async () => {
  const fake = new FakeApi({ signedIn: false });
  window.history.replaceState(null, "", "/sign-in");
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", "/v1/auth/login/password", async () => {
    await held;
    return new Response(JSON.stringify({ access_token: "tok_late", expires_at: "2026-01-01T00:00:00Z" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  const { session } = renderScreen(fake, () => <SignIn />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Email"), fake.me.email);
  await user.type(screen.getByLabelText("Password"), FAKE_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Sign in" }));

  // A second attempt takes over while the first is still open, and the person walks off to the
  // reset form in the meantime.
  await session.signInWithPassword(fake.me.email, FAKE_PASSWORD);
  window.history.replaceState(null, "", "/reset-password");
  release();

  await waitFor(() => expect(session.state).toBe("signed_in"));
  expect(window.location.pathname).toBe("/reset-password");
});

// ---- Feedback states (F-066, F-077, saving A) ----

test("a session that ended is said in the info tone, as a polite status, not a red alert", async () => {
  const fake = new FakeApi({ signedIn: false });
  renderScreen(fake, () => <SignIn notice={{ error: { code: "ui.session_expired", message: "", message_key: "ui.session_expired", details: {}, request_id: "" } }} />);
  const notice = await screen.findByTestId("sign-in-notice");
  expect(notice).toHaveAttribute("data-tone", "info");
  expect(notice).toHaveAttribute("role", "status");
  expect(notice).toHaveTextContent("Your session has ended. Sign in again to continue.");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("Sign in is busy while the password is checked, and keeps its focus", async () => {
  const fake = new FakeApi({ signedIn: false });
  let answer: (r: Response) => void = () => {};
  let held: Parameters<typeof fake.answerUnheld>[0] | undefined;
  fake.on("POST", "/v1/auth/login/password", (req) => {
    held = req;
    return new Promise<Response>((resolve) => (answer = resolve));
  });
  renderScreen(fake, () => <SignIn />);
  await signInAs("someone@example.com");
  const button = await screen.findByRole("button", { name: /Checking/ });
  expect(button).toHaveAttribute("aria-busy", "true");
  expect(button).not.toBeDisabled();
  answer(await fake.answerUnheld(held!));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByRole("button", { name: "Sign in" })).not.toHaveAttribute("aria-busy");
});
