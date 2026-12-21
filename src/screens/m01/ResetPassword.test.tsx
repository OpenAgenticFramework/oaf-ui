// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FAKE_PASSWORD, FakeApi } from "../../api/fake";
import { renderScreen } from "../harness";
import ResetPassword from "./ResetPassword";

const NEW_PASSWORD = "a brand new password";

test("a new password typed differently the second time is not sent", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueResetToken("rt_mismatch");
  window.history.replaceState(null, "", "/reset-password#token=rt_mismatch");
  renderScreen(fake, () => <ResetPassword />);
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText("New password"), NEW_PASSWORD);
  await user.type(screen.getByLabelText("Confirm password"), "a brand new passwort{Enter}");
  // Said on submit as an alert (validation B); the button stays usable, the call is not made.
  expect(await screen.findByRole("alert")).toHaveTextContent("The passwords do not match.");
  expect(screen.getByRole("button", { name: "Change password" })).not.toBeDisabled();
  expect(screen.queryByText("Your password is changed")).toBeNull();
  expect(fake.requests.filter((r) => r.path === "/v1/auth/password-reset/confirm")).toHaveLength(0);
});

test("asks for the address and then says the same thing whether or not it exists", async () => {
  const fake = new FakeApi({ signedIn: false });
  window.history.replaceState(null, "", "/reset-password");
  renderScreen(fake, () => <ResetPassword />);
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText("Email"), "nobody@example.test");
  await user.click(screen.getByRole("button", { name: "Email me a link" }));

  // The API answers 202 for every address on purpose; a screen that said "no such account" would
  // hand an attacker the account list the API refuses to give.
  expect(await screen.findByText("Check your email")).toBeVisible();
  await waitFor(() => expect(fake.resetRequests).toEqual(["nobody@example.test"]));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("sets the new password from the token in the link, and the new one then works", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueResetToken("rt_ok");
  window.history.replaceState(null, "", "/reset-password#token=rt_ok");
  const { session } = renderScreen(fake, () => <ResetPassword />);
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText("New password"), NEW_PASSWORD);
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste(NEW_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Change password" }));

  expect(await screen.findByText("Your password is changed")).toBeVisible();
  // Proven by using it, not by trusting the 204.
  expect(await session.signInWithPassword(fake.me.email, NEW_PASSWORD)).toBe("signed_in");
  expect(window.location.hash).toBe("");
});

test("the old password stops working, which is the half a 204 does not prove", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueResetToken("rt_ok2");
  window.history.replaceState(null, "", "/reset-password#token=rt_ok2");
  const { session } = renderScreen(fake, () => <ResetPassword />);
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText("New password"), NEW_PASSWORD);
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste(NEW_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Change password" }));
  expect(await screen.findByText("Your password is changed")).toBeVisible();

  await expect(session.signInWithPassword(fake.me.email, FAKE_PASSWORD)).rejects.toMatchObject({
    error: { code: "auth.invalid_credentials" },
  });
});

test("a spent link says so and does not offer the form again", async () => {
  const fake = new FakeApi({ signedIn: false });
  window.history.replaceState(null, "", "/reset-password#token=rt_gone");
  renderScreen(fake, () => <ResetPassword />);
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText("New password"), NEW_PASSWORD);
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste(NEW_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Change password" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("This link is not valid.");
  // **The form itself, not merely the absence of a success message.** Asserting only that the
  // success text is missing passes while the form still stands, which is the state that invites
  // submitting a dead token again.
  expect(screen.queryByLabelText("New password")).toBeNull();
  expect(screen.queryByRole("button", { name: "Change password" })).toBeNull();
  expect(screen.queryByText("Your password is changed")).toBeNull();

  // **And the way out is taken, not merely present.** It was a link to this same path at first,
  // which navigates nowhere — the address is already `/reset-password` once the token has been
  // scrubbed out of it — so the offer looked fine and did nothing. Clicking is the only assertion
  // that can tell those apart.
  await user.click(screen.getByRole("button", { name: "Email me a link" }));
  expect(await screen.findByLabelText("Email")).toBeVisible();
  expect(screen.getByRole("button", { name: "Email me a link" })).toBeVisible();
  expect(screen.queryByText("This link cannot be used again. Ask for a new one.")).toBeNull();
});

test("a refusal about the password, not the link, leaves the form to try again", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueResetToken("rt_weak");
  window.history.replaceState(null, "", "/reset-password#token=rt_weak");
  renderScreen(fake, () => <ResetPassword />);
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText("New password"), "short");
  await user.type(screen.getByLabelText("Confirm password"), "short");
  await user.click(screen.getByRole("button", { name: "Change password" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a longer password.");
  // The link is still good, so taking the form away would strand somebody whose only mistake was
  // a short password.
  expect(screen.getByLabelText("New password")).toBeVisible();
});

test("the confirmation names the address that was sent, not the one in the field now", async () => {
  const fake = new FakeApi({ signedIn: false });
  window.history.replaceState(null, "", "/reset-password");
  // Hold the answer, so the field can be edited while the request is in flight.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", "/v1/auth/password-reset", async () => {
    await held;
    return new Response(null, { status: 202 });
  });
  renderScreen(fake, () => <ResetPassword />);
  const user = userEvent.setup();

  const field = await screen.findByLabelText("Email");
  await user.type(field, "sent@example.test");
  await user.click(screen.getByRole("button", { name: "Email me a link" }));
  await user.clear(field);
  await user.type(field, "typed.after@example.test");
  release();

  expect(await screen.findByText(/sent@example\.test/)).toBeVisible();
  expect(screen.queryByText(/typed\.after@example\.test/)).toBeNull();
  // Read from the recorded request rather than from `resetRequests`, which the held override
  // above never reaches: asserting the list would be asserting the override, not the screen.
  expect(fake.requestsTo("/v1/auth/password-reset").map((r) => r.body)).toEqual([
    { email: "sent@example.test" },
  ]);
});

test("the new password is in the confirm body and in nothing else", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueResetToken("rt_body");
  window.history.replaceState(null, "", "/reset-password#token=rt_body");
  renderScreen(fake, () => <ResetPassword />);
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText("New password"), NEW_PASSWORD);
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste(NEW_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Change password" }));
  expect(await screen.findByText("Your password is changed")).toBeVisible();

  const carrying = fake.requests.filter((r) => JSON.stringify(r.body ?? "").includes(NEW_PASSWORD));
  expect(carrying.map((r) => r.path)).toEqual(["/v1/auth/password-reset/confirm"]);
  expect(document.body.innerHTML).not.toContain(NEW_PASSWORD);
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(NEW_PASSWORD);
});

test("a changed password is said in the success look, and the request in the info tone", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueResetToken("rt_look");
  window.history.replaceState(null, "", "/reset-password#token=rt_look");
  renderScreen(fake, () => <ResetPassword />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("New password"), NEW_PASSWORD);
  await user.type(screen.getByLabelText("Confirm password"), `${NEW_PASSWORD}{Enter}`);
  const done = await screen.findByTestId("reset-done");
  expect(done).toHaveAttribute("role", "status");
  expect(done.querySelector("[data-draw-icon]")).toHaveClass("text-success");
});

test("asking for a link shows Sending while the call is out, then the info notice", async () => {
  const fake = new FakeApi({ signedIn: false });
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("POST", "/v1/auth/password-reset", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  window.history.replaceState(null, "", "/reset-password");
  renderScreen(fake, () => <ResetPassword />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Email"), "ana@example.test{Enter}");
  expect(await screen.findByRole("button", { name: /Sending/ })).toHaveAttribute("aria-busy", "true");
  release();
  expect(await screen.findByTestId("reset-sent")).toHaveAttribute("data-tone", "info");
});
