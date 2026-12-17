// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Account → Two-factor verification (oaf-ui#56): setting it up, and removing it.
 */
import { useState } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FAKE_STEP_UP_CODE, FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import TwoFactor from "./TwoFactor";

function notEnrolled(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, two_factor_enrolled: false };
  return fake;
}

test("visiting the page shows the state and a Set up button, and starts no enrolment", async () => {
  const fake = notEnrolled();
  await renderSignedIn(fake, () => <TwoFactor />);

  expect(await screen.findByText("Two-factor verification is off for your account.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Set up" })).toBeVisible();
  // Each start replaces the pending secret, so a visit that started one would cancel the secret in
  // somebody's authenticator. Give a stray effect time to fire before counting.
  await new Promise((done) => setTimeout(done, 50));
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(0);
  expect(screen.queryByRole("img", { name: "QR code for your authenticator app" })).toBeNull();
  expect(screen.queryByText("JBSWY3DPEHPK3PXP")).toBeNull();
  expect(screen.queryByLabelText("Code from the app")).toBeNull();
});

test("pressing Set up starts one enrolment and offers the QR code, the key and a first code", async () => {
  const fake = notEnrolled();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Set up" }));

  // One enrolment however many times the effect runs: a second hands out a second secret.
  await waitFor(() => expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1));
  expect(await screen.findByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  expect(screen.getByText("JBSWY3DPEHPK3PXP")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Set up" })).toBeNull();

  await user.type(screen.getByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Confirm and continue" }));

  expect(await screen.findByText("Two-factor verification is on for your account from now on.")).toBeVisible();
  expect(fake.me.two_factor_enrolled).toBe(true);
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);
});

test("leaving and coming back creates no second enrolment, and Set up again shows the same secret", async () => {
  const fake = notEnrolled();
  function Away() {
    const [here, setHere] = useState(true);
    return (
      <>
        <button onClick={() => setHere((h) => !h)}>toggle</button>
        {here && <TwoFactor />}
      </>
    );
  }
  await renderSignedIn(fake, () => <Away />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Set up" }));
  await screen.findByText("JBSWY3DPEHPK3PXP");
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);

  await user.click(screen.getByRole("button", { name: "toggle" }));
  await user.click(screen.getByRole("button", { name: "toggle" }));

  // Back on the page: the state and the button, no new secret.
  expect(await screen.findByText("Two-factor verification is off for your account.")).toBeVisible();
  expect(screen.queryByText("JBSWY3DPEHPK3PXP")).toBeNull();
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);

  // The browser still holds the pending secret, so asking again is answered with it, not a new one.
  await user.click(screen.getByRole("button", { name: "Set up" }));
  expect(await screen.findByText("JBSWY3DPEHPK3PXP")).toBeVisible();
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);
});

test("the account screen does not say the operator's step cannot be skipped", async () => {
  // That sentence is about the installation operator (design 6.1). Here enrolment is a choice, and
  // a screen that told an ordinary member they could not skip it would be stating something false.
  const fake = notEnrolled();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Set up" }));
  await screen.findByText("JBSWY3DPEHPK3PXP");
  expect(screen.queryByText(/cannot be skipped/)).toBeNull();
});

test("a wrong first code is refused and nothing is enrolled", async () => {
  const fake = notEnrolled();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Set up" }));
  await screen.findByText("JBSWY3DPEHPK3PXP");

  await user.type(screen.getByLabelText("Code from the app"), "000000");
  await user.click(screen.getByRole("button", { name: "Confirm and continue" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("That code is not valid.");
  expect(fake.me.two_factor_enrolled).toBe(false);
});

test("somebody enrolled can remove it with a current code", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  expect(await screen.findByText("Two-factor verification is on for your account.")).toBeVisible();
  // Nothing is sent until a code is typed, so the button cannot remove by itself.
  const submit = screen.getByRole("button", { name: "Remove two-factor verification" });
  expect(submit).toBeDisabled();

  await user.type(screen.getByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(submit);

  expect(await screen.findByText("Two-factor verification is removed from your account.")).toBeVisible();
  expect(fake.me.two_factor_enrolled).toBe(false);
  expect(fake.requestsTo("/v1/me/two-factor", "DELETE").map((r) => r.body)).toEqual([{ code: FAKE_STEP_UP_CODE }]);
});

test("a wrong code is refused and the enrolment stays", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();
  await screen.findByText("Two-factor verification is on for your account.");

  await user.type(screen.getByLabelText("Code from the app"), "000000");
  await user.click(screen.getByRole("button", { name: "Remove two-factor verification" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("That code is not valid.");
  expect(fake.me.two_factor_enrolled).toBe(true);
  // A code is good for half a minute; a refused one is never the one to send again.
  expect(screen.getByLabelText("Code from the app")).toHaveValue("");
});

test("a workspace that requires it says so instead of offering a removal that is refused", async () => {
  const fake = new FakeApi();
  fake.requireTwoFactor.add(fake.me.membership_id);
  await renderSignedIn(fake, () => <TwoFactor />);

  expect(await screen.findByText(/This workspace asks every member to use two-factor verification/)).toBeVisible();
  // Not a form somebody fills in and is then refused.
  expect(screen.queryByLabelText("Code from the app")).toBeNull();
  await waitFor(() => expect(fake.requestsTo("/v1/tenant/auth-policy", "GET").length).toBeGreaterThan(0));
  expect(fake.requestsTo("/v1/me/two-factor", "DELETE")).toHaveLength(0);
});

test("the operator is told their own enrolment is the installation's, without reading the policy", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  await renderSignedIn(fake, () => <TwoFactor />);

  expect(await screen.findByText(/The operator of this server must always use two-factor verification/)).toBeVisible();
  expect(screen.queryByLabelText("Code from the app")).toBeNull();
});

test("a refusal that arrives anyway is shown as the reason, not as a bare refusal", async () => {
  // The case the read cannot cover: an owner turned the setting on while this screen was open, or
  // the policy is not readable by this role at all.
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();
  await screen.findByText("Two-factor verification is on for your account.");
  fake.requireTwoFactor.add(fake.me.membership_id);

  await user.type(screen.getByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Remove two-factor verification" }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/This workspace asks every member to use two-factor verification/);
  // Not the catalogue's one-line version of the code, which names a role and not the workspace.
  expect(alert).not.toHaveTextContent("Your role requires two-factor verification");
  expect(fake.me.two_factor_enrolled).toBe(true);
});

test("a policy read that is refused still leaves the removal reachable", async () => {
  // The document does not say who may read the policy. A screen that read a refusal as "nothing
  // requires it" would be guessing; one that hid the removal would take away a thing the person
  // may well be allowed to do. So the form stands and the server decides.
  const fake = new FakeApi();
  fake.failNext("GET", "/v1/tenant/auth-policy", 403, "auth.forbidden");
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  await screen.findByText("Two-factor verification is on for your account.");
  await user.type(await screen.findByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Remove two-factor verification" }));

  expect(await screen.findByText("Two-factor verification is removed from your account.")).toBeVisible();
  expect(fake.me.two_factor_enrolled).toBe(false);
});

test("the Set up button reads in Spanish too", async () => {
  const fake = notEnrolled();
  await renderSignedIn(fake, () => <TwoFactor />);
  await screen.findByText("Two-factor verification is off for your account.");
  try {
    await i18n.changeLanguage("es");
    expect(await screen.findByRole("button", { name: "Configurar" })).toBeVisible();
    expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(0);
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("the screen reads in Spanish too", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <TwoFactor />);
  await screen.findByText("Two-factor verification is on for your account.");
  try {
    await i18n.changeLanguage("es");
    expect(await screen.findByText("Tu cuenta tiene activada la verificación en dos pasos.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Quitar la verificación en dos pasos" })).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("a refusal the workspace did not cause does not blame the workspace", async () => {
  // Owning a workspace that publishes is refused the same way, and its own policy may be off.
  const fake = new FakeApi();
  fake.failNext("DELETE", "/v1/me/two-factor", 409, "auth.two_factor_required_for_role");
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Remove two-factor verification" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Your role requires two-factor verification");
  expect(screen.queryByText(/This workspace asks every member/)).toBeNull();
});
