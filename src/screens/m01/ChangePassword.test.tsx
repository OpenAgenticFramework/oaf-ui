// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FAKE_PASSWORD, FAKE_STEP_UP_CODE, FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import ChangePassword from "./ChangePassword";

const NEW = "a brand new long password";

async function fill(user: ReturnType<typeof userEvent.setup>, current: string, next: string, again = next) {
  await user.type(await screen.findByLabelText("Current password"), current);
  await user.type(screen.getByLabelText("New password"), next);
  await user.type(screen.getByLabelText("Confirm password"), again);
}

test("the password is changed with the current one and the screen says other devices are signed out", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, two_factor_enrolled: false };
  await renderSignedIn(fake, () => <ChangePassword />);
  const user = userEvent.setup();

  await fill(user, FAKE_PASSWORD, NEW);
  expect(screen.queryByLabelText("Two-factor code")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Change password" }));

  expect(await screen.findByRole("status")).toHaveTextContent("You are signed out on your other devices.");
  expect(fake.passwordChanges).toEqual([{ current_password: FAKE_PASSWORD, new_password: NEW, code: undefined }]);
  expect(fake.password).toBe(NEW);
});

test("a person with two-factor gives a code too", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <ChangePassword />);
  const user = userEvent.setup();

  await fill(user, FAKE_PASSWORD, NEW);
  const submit = screen.getByRole("button", { name: "Change password" });
  expect(submit).toBeDisabled();
  await user.type(screen.getByLabelText("Two-factor code"), FAKE_STEP_UP_CODE);
  await user.click(submit);

  expect(await screen.findByRole("status")).toBeVisible();
  expect(fake.passwordChanges[0].code).toBe(FAKE_STEP_UP_CODE);
});

test("a wrong current password is refused and nothing is kept on screen", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, two_factor_enrolled: false };
  await renderSignedIn(fake, () => <ChangePassword />);
  const user = userEvent.setup();

  await fill(user, "not my password at all", NEW);
  await user.click(screen.getByRole("button", { name: "Change password" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Your current password is not right.");
  expect(screen.getByLabelText("Current password")).toHaveValue("");
  expect(fake.password).toBe(FAKE_PASSWORD);
});

test("new passwords that differ are said on submit, and nothing is sent", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, two_factor_enrolled: false };
  await renderSignedIn(fake, () => <ChangePassword />);
  const user = userEvent.setup();

  await fill(user, FAKE_PASSWORD, NEW, `${NEW}x`);
  // Not while typing (validation B): only once the person submits.
  expect(screen.queryByText("The passwords do not match.")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Change password" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("The passwords do not match.");
  expect(fake.passwordChanges).toHaveLength(0);
});

test("Change password is busy while the change is sent, then done in the success look", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, two_factor_enrolled: false };
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("POST", "/v1/me/password", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <ChangePassword />);
  const user = userEvent.setup();
  await fill(user, FAKE_PASSWORD, NEW);
  await user.click(screen.getByRole("button", { name: "Change password" }));
  expect(await screen.findByRole("button", { name: /Saving/ })).toHaveAttribute("aria-busy", "true");
  release();
  const done = await screen.findByTestId("password-changed");
  expect(done.querySelector("[data-draw-icon]")).toHaveClass("text-success");
});
