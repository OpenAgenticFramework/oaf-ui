// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `/auth/callback` — where oaf-api sends a provider sign-in back, with a one-time handoff code in
 * the fragment (M01 section 3, amended in OpenAgenticFramework#221).
 *
 * **Every test here is two pages, and that is the point.** `beginRedirectLogin` runs on one session
 * holder and the callback is read by another, because the browser left this origin for the
 * provider's and came back to a new document. What crosses that gap is the verifier in
 * `sessionStorage` and nothing else — a test that reused one holder, or called
 * `completeLoginFromFragment` by hand, would prove the half that was never in doubt.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test } from "vitest";
import { Routes } from "../../App";
import { FAKE_STEP_UP_CODE, FakeApi } from "../../api/fake";
import { newSession, renderScreen } from "../harness";
import { RETURN_KEY } from "./returnTo";

const CODE = "hc_from_the_provider";

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

/** The page before the redirect: it starts the login, so this browser holds the verifier. */
async function startedOnTheSignInPage(fake: FakeApi): Promise<void> {
  await newSession(fake).beginRedirectLogin("google");
}

/** The document the provider's callback lands on. */
function landOn(fragment: string): void {
  window.history.replaceState(null, "", `/auth/callback${fragment}`);
}

function renderRoot(fake: FakeApi) {
  return renderScreen(fake, (session) => <Routes session={session} apiBaseUrl={fake.baseUrl} />);
}

test("a handoff code in the fragment finishes the sign-in and lands on the home page", async () => {
  const fake = new FakeApi({ signedIn: false });
  await startedOnTheSignInPage(fake);
  fake.issueHandoffCode(CODE);
  landOn(`#code=${CODE}`);

  const { session } = renderRoot(fake);

  await waitFor(() => expect(session.state).toBe("signed_in"));
  expect(session.token).toBe(fake.lastToken);
  // The exchange happened once, carrying the code from the fragment and the verifier this browser
  // kept — never the verifier's hash, which is `login/start`'s half.
  const complete = fake.requestsTo("/v1/auth/login/complete");
  expect(complete).toHaveLength(1);
  expect((complete[0].body as { code: string }).code).toBe(CODE);
  // And the address is the home, not a callback whose code has been spent.
  await waitFor(() => expect(window.location.pathname).toBe("/"));
});

test("the code is taken out of the address bar and is not left in history to come back", async () => {
  const fake = new FakeApi({ signedIn: false });
  await startedOnTheSignInPage(fake);
  fake.issueHandoffCode(CODE);
  landOn(`#code=${CODE}`);

  const { session } = renderRoot(fake);

  // Cleared before the exchange is even answered, not once a screen has drawn (rule 2).
  expect(window.location.hash).toBe("");
  expect(window.location.href).not.toContain(CODE);
  await waitFor(() => expect(session.state).toBe("signed_in"));
  expect(window.location.href).not.toContain(CODE);
  // Nor in either storage: only the verifier may sit there, and only until the attempt ends.
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(CODE);
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(fake.lastToken);
});

test("an expired or already-spent code shows the sign-in screen with the service's own message", async () => {
  const fake = new FakeApi({ signedIn: false });
  await startedOnTheSignInPage(fake);
  // Never issued, which is what an expired or re-used code looks like: `auth.handoff_invalid`.
  landOn("#code=hc_never_issued");

  const { session } = renderRoot(fake);

  expect(await screen.findByRole("alert")).toHaveTextContent("That sign-in link has expired. Start again.");
  // The screen behind the message is the one that can do something about it.
  expect(await screen.findByLabelText("Password")).toBeVisible();
  expect(session.state).toBe("signed_out");
  await waitFor(() => expect(window.location.pathname).toBe("/sign-in"));
  expect(window.location.hash).toBe("");
});

test("a code opened in a browser that never started the login is not spent at all", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueHandoffCode(CODE);
  // No `beginRedirectLogin` here: a forwarded link, a cleared tab, or the other browser.
  landOn(`#code=${CODE}`);

  renderRoot(fake);

  expect(await screen.findByRole("alert")).toHaveTextContent("That sign-in could not be completed in this browser.");
  // **Not sent.** A code this browser cannot prove is not spent, so the one the browser that
  // started the attempt holds still works.
  expect(fake.requestsTo("/v1/auth/login/complete")).toHaveLength(0);
  expect(window.location.hash).toBe("");
});

test("coming back with no code at all shows the sign-in screen rather than an empty page", async () => {
  const fake = new FakeApi({ signedIn: false });
  await startedOnTheSignInPage(fake);
  // What a refusal or a cancellation at the provider looks like on the way back.
  landOn("#error=access_denied");

  renderRoot(fake);

  expect(await screen.findByLabelText("Password")).toBeVisible();
  await waitFor(() => expect(window.location.pathname).toBe("/sign-in"));
  expect(window.location.hash).toBe("");
  expect(fake.requestsTo("/v1/auth/login/complete")).toHaveLength(0);
});

test("a login that stops for a second factor goes to the challenge screen and finishes there", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.secondFactorEmails.add(fake.me.email);
  await startedOnTheSignInPage(fake);
  fake.issueHandoffCode(CODE);
  landOn(`#code=${CODE}`);

  const { session } = renderRoot(fake);

  const field = await screen.findByLabelText("Verification code");
  // An attempt is not a session: the exchange answered an `attempt_id` and no token, and a screen
  // that treated it as a sign-in would draw a shell with no credential behind it.
  expect(session.state).not.toBe("signed_in");
  expect(session.token).toBeNull();

  const user = userEvent.setup();
  await user.type(field, FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Continue" }));

  await waitFor(() => expect(session.state).toBe("signed_in"));
  expect(fake.requestsTo("/v1/auth/login/second-factor")).toHaveLength(1);
  await waitFor(() => expect(window.location.pathname).toBe("/"));
});

test("a wrong verification code is refused and the attempt is still there to try again", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.secondFactorEmails.add(fake.me.email);
  await startedOnTheSignInPage(fake);
  fake.issueHandoffCode(CODE);
  landOn(`#code=${CODE}`);

  const { session } = renderRoot(fake);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Verification code"), "000000");
  await user.click(screen.getByRole("button", { name: "Continue" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("That code is not valid. Try again.");
  expect(session.state).not.toBe("signed_in");
  // The attempt survives a wrong code: the person gets another go at the code they already have,
  // rather than being sent back to the provider for a new one.
  expect(session.pendingSecondFactor).not.toBeNull();
  await user.clear(screen.getByLabelText("Verification code"));
  await user.type(screen.getByLabelText("Verification code"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Continue" }));

  await waitFor(() => expect(session.state).toBe("signed_in"));
  expect(fake.requestsTo("/v1/auth/login/second-factor")).toHaveLength(2);
});

test("the challenge screen offers a way back to the form, and nothing is signed in on the way", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.secondFactorEmails.add(fake.me.email);
  await startedOnTheSignInPage(fake);
  fake.issueHandoffCode(CODE);
  landOn(`#code=${CODE}`);

  const { session } = renderRoot(fake);
  await screen.findByLabelText("Verification code");
  await userEvent.setup().click(screen.getByRole("button", { name: "Start again" }));

  expect(await screen.findByLabelText("Password")).toBeVisible();
  await waitFor(() => expect(window.location.pathname).toBe("/sign-in"));
  expect(session.state).toBe("signed_out");
});

test("back from the provider, the person lands on the page they asked for before leaving (oaf-ui#143)", async () => {
  const fake = new FakeApi({ signedIn: false });
  await startedOnTheSignInPage(fake);
  sessionStorage.setItem(RETURN_KEY, "/agents");
  fake.issueHandoffCode(CODE);
  landOn(`#code=${CODE}`);

  const { session } = renderRoot(fake);

  await waitFor(() => expect(session.state).toBe("signed_in"));
  await waitFor(() => expect(window.location.pathname).toBe("/agents"));
  // Spent with the trip: a later callback does not come back here again.
  expect(sessionStorage.getItem(RETURN_KEY)).toBeNull();
});

test("after a second factor on the way back, the page asked for is still where the person lands", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.secondFactorEmails.add(fake.me.email);
  await startedOnTheSignInPage(fake);
  sessionStorage.setItem(RETURN_KEY, "/runs");
  fake.issueHandoffCode(CODE);
  landOn(`#code=${CODE}`);

  const { session } = renderRoot(fake);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Verification code"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Continue" }));

  await waitFor(() => expect(session.state).toBe("signed_in"));
  await waitFor(() => expect(window.location.pathname).toBe("/runs"));
  expect(sessionStorage.getItem(RETURN_KEY)).toBeNull();
});
