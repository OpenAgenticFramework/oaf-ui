// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi, type FakeMember } from "../../api/fake";
import { renderSignedIn } from "../harness";
import People from "./People";

const NINA: FakeMember = { user_id: "usr_nina", membership_id: "mem_nina", name: "Nina", email: "nina@example.test", role: "builder", language: "en" };
const OLGA: FakeMember = { user_id: "usr_olga", membership_id: "mem_olga", name: "Olga", email: "olga@example.test", role: "admin", language: "en" };

function admin(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "admin" };
  fake.members.push(NINA, OLGA);
  return fake;
}

test("on a server with no email the admin gets a reset link to hand over", async () => {
  const fake = admin();
  fake.verificationDelivery = "not_configured";
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Reset password for nina@example.test" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Create reset link" }));

  const link = await within(dialog).findByRole("textbox", { name: "Reset link" });
  expect(link).toHaveValue(`${window.location.origin}/auth/reset-password#token=rst_mem_nina`);
  expect(fake.requestsTo("/v1/members/mem_nina/password-reset-link", "POST")).toHaveLength(1);
});

test("on a server that sends email the admin is told it went", async () => {
  const fake = admin();
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Reset password for nina@example.test" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Create reset link" }));

  expect(await within(dialog).findByRole("status")).toHaveTextContent("We emailed nina@example.test a link");
  expect(within(dialog).queryByRole("textbox", { name: "Reset link" })).toBeNull();
});

test("only members ranked below the admin can be reset", async () => {
  const fake = admin();
  await renderSignedIn(fake, () => <People />);

  const members = await screen.findByRole("region", { name: "Members" });
  expect(await within(members).findByRole("cell", { name: "olga@example.test" })).toBeVisible();
  expect(within(members).queryByRole("button", { name: "Reset password for olga@example.test" })).toBeNull();
  expect(within(members).getByRole("button", { name: "Reset password for nina@example.test" })).toBeVisible();
  // The admin is not listed against themselves.
  expect(within(members).queryByRole("cell", { name: fake.me.email })).toBeNull();
});

test("a refusal is shown as the service words it", async () => {
  const fake = admin();
  fake.resetRefused.add("mem_nina");
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Reset password for nina@example.test" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Create reset link" }));

  expect(await within(dialog).findByRole("alert")).toHaveTextContent("You cannot reset the password of this member.");
});
