// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderScreen } from "../harness";
import VerifyEmail from "./VerifyEmail";

test("confirms the address from the token in the link and clears the link", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueVerificationToken("vt_ok");
  window.history.replaceState(null, "", "/verify-email#token=vt_ok");

  renderScreen(fake, () => <VerifyEmail />);

  expect(await screen.findByText("Your email is confirmed")).toBeVisible();
  await waitFor(() => expect(fake.requestsTo("/v1/auth/email-verification")).toHaveLength(1));
  expect(fake.requestsTo("/v1/auth/email-verification")[0].body).toEqual({ token: "vt_ok" });
  // A one-time credential must not be left in the address bar, the history or the referrer.
  expect(window.location.hash).toBe("");
});

test("the token is sent once, not once per render", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueVerificationToken("vt_once");
  window.history.replaceState(null, "", "/verify-email#token=vt_once");

  renderScreen(fake, () => <VerifyEmail />);

  expect(await screen.findByText("Your email is confirmed")).toBeVisible();
  // The token is one-time: a second call answers `auth.token_invalid` and would replace a success
  // with a failure. Removing the screen's `sent` ref makes this **2**, because the harness puts
  // StrictMode at the root of the render and React then invokes the effect twice — which is also
  // what the browser harness does, where the same mutation fails `sign_up_then_verify_from_the_link`.
  expect(fake.requestsTo("/v1/auth/email-verification")).toHaveLength(1);
});

test("an invited person is told there is no workspace of their own", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueVerificationToken("vt_invited");
  fake.on("POST", "/v1/auth/email-verification", () => new Response(JSON.stringify({ workspace: null }), { status: 200, headers: { "content-type": "application/json" } }));
  window.history.replaceState(null, "", "/verify-email#token=vt_invited");

  renderScreen(fake, () => <VerifyEmail />);

  expect(await screen.findByText("You have joined the workspace that invited you. Sign in to open it.")).toBeVisible();
});

test("a used or expired link says so by the API's message, with nothing to retry", async () => {
  const fake = new FakeApi({ signedIn: false });
  window.history.replaceState(null, "", "/verify-email#token=vt_gone");

  renderScreen(fake, () => <VerifyEmail />);

  expect(await screen.findByRole("alert")).toHaveTextContent("This link is not valid.");
  expect(screen.queryByText("Your email is confirmed")).toBeNull();
});

test("no token at all asks for the link rather than calling the API", async () => {
  const fake = new FakeApi({ signedIn: false });
  window.history.replaceState(null, "", "/verify-email");

  renderScreen(fake, () => <VerifyEmail />);

  expect(await screen.findByText("Open the link we emailed you")).toBeVisible();
  expect(fake.requestsTo("/v1/auth/email-verification")).toHaveLength(0);
});

test("the confirm in flight is the activity spinner as a polite status, then the success look", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueVerificationToken("vt_look");
  window.history.replaceState(null, "", "/verify-email#token=vt_look");
  renderScreen(fake, () => <VerifyEmail />);
  const working = screen.getByTestId("verify-working");
  expect(working).toHaveAttribute("role", "status");
  expect(working).toHaveClass("text-activity");
  const done = await screen.findByTestId("verify-done");
  expect(done).toHaveAttribute("role", "status");
  expect(done.querySelector("[data-draw-icon]")).toHaveClass("text-success");
});
