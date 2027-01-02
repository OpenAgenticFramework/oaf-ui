// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** Operator recovery from a setup link opened after setup is finished, against `FakeApi`. */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test } from "vitest";
import { Routes } from "../../App";
import { FAKE_RECOVERY_TOKEN, FAKE_STEP_UP_CODE, FakeApi } from "../../api/fake";
import en from "../../i18n/en.json";
import setupScreenWords from "../../i18n/lazy/setupScreen.json";
import { renderScreen } from "../harness";
import SetupWizard from "./SetupWizard";
import { forgetSetupToken } from "./setup";

const NEW_PASSWORD = "a brand new operator password";

beforeEach(() => {
  forgetSetupToken();
  window.history.replaceState(null, "", "/setup");
});

function atRecoveryLink(token = FAKE_RECOVERY_TOKEN) {
  window.history.replaceState(null, "", `/setup#${token}`);
}

async function fillForm(email: string, password: string, confirm = password) {
  const user = userEvent.setup();
  const fill = async (label: string, text: string) => {
    await user.click(screen.getByLabelText(label));
    await user.paste(text);
  };
  await fill("Operator's email", email);
  await fill("New password", password);
  await fill("Confirm password", confirm);
  return user;
}

test("a recovery link resets the password, signs in, and enrolment comes before Home", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.printRecoveryLink();
  atRecoveryLink();
  const { session } = renderScreen(fake, (s) => <Routes session={s} apiBaseUrl={fake.baseUrl} />);

  expect(await screen.findByRole("heading", { name: "Recover operator access" })).toBeVisible();
  expect(window.location.href).not.toContain(FAKE_RECOVERY_TOKEN);
  const user = await fillForm(fake.me.email, NEW_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Reset password and continue" }));

  // Signed in through the handoff, and held at enrolment.
  expect(await screen.findByRole("heading", { name: "Add two-factor verification" })).toBeVisible();
  expect(session.state).toBe("signed_in");
  const recovery = fake.requestsTo("/v1/setup/recovery", "POST");
  expect(recovery).toHaveLength(1);
  expect(recovery[0].headers.get("authorization")).toBe(`Setup ${FAKE_RECOVERY_TOKEN}`);
  expect(Object.keys(recovery[0].body as object).sort()).toEqual(["email", "password", "verifier_hash"]);
  expect(fake.requestsTo("/v1/auth/login/complete", "POST")).toHaveLength(1);
  expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();

  await user.type(await screen.findByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Confirm and continue" }));

  // Enrolled, and on Home; no setup step was recorded, setup being long finished.
  await waitFor(() => expect(window.location.pathname).toBe("/"));
  expect(fake.me.two_factor_enrolled).toBe(true);
  expect(await screen.findByRole("navigation", { name: "Main" })).toBeVisible();
  expect(fake.requests.filter((r) => r.path.startsWith("/v1/setup/steps"))).toHaveLength(0);
});

test("a refused recovery link says so and gives the command for a new one", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.printRecoveryLink();
  atRecoveryLink("stp_a_spent_link");
  renderScreen(fake, () => <SetupWizard />);

  await screen.findByRole("heading", { name: "Recover operator access" });
  const user = await fillForm(fake.me.email, NEW_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Reset password and continue" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(en.errors.setup.token_invalid);
  expect(screen.getByText("oaf-admin setup-link")).toBeVisible();
  expect(screen.queryByLabelText("New password")).toBeNull();
  expect(screen.getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("the email field says whose email to use, and a wrong one says the link is used up", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.printRecoveryLink();
  atRecoveryLink();
  renderScreen(fake, () => <SetupWizard />);

  await screen.findByRole("heading", { name: "Recover operator access" });
  expect(screen.getByText(setupScreenWords.en.setup.recovery.email_hint)).toBeVisible();
  const user = await fillForm("someone-else@example.com", NEW_PASSWORD);
  await user.click(screen.getByRole("button", { name: "Reset password and continue" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(setupScreenWords.en.setup.recovery.wrong_email);
  expect(screen.getByText("oaf-admin setup-link")).toBeVisible();
  // A long command scrolls sideways in a narrow pane: a keyboard reaches it, and it has a name.
  const command = screen.getByRole("group", { name: setupScreenWords.en.setup.link_missing.command_label });
  expect(command.tagName).toBe("PRE");
  expect(command).toHaveAttribute("tabindex", "0");
  expect(screen.queryByLabelText("New password")).toBeNull();
});

test("the password is not reset while the two passwords differ", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.printRecoveryLink();
  atRecoveryLink();
  renderScreen(fake, () => <SetupWizard />);

  await screen.findByRole("heading", { name: "Recover operator access" });
  const user = await fillForm(fake.me.email, NEW_PASSWORD, `${NEW_PASSWORD}!`);

  const submit = screen.getByRole("button", { name: "Reset password and continue" });
  await user.click(submit);
  // Said on submit (validation B), as an alert; nothing is sent.
  expect(await screen.findByRole("alert")).toHaveTextContent(en.auth.sign_up.password_mismatch);
  expect(fake.requestsTo("/v1/setup/recovery", "POST")).toHaveLength(0);
  expect(fake.recoveryToken).toBe(FAKE_RECOVERY_TOKEN);
});

test("a finished install opened without a link still says it is set up", async () => {
  const fake = new FakeApi({ signedIn: false });
  renderScreen(fake, () => <SetupWizard />);
  expect(await screen.findByRole("heading", { name: "This server is already set up" })).toBeVisible();
});
