// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Workspace settings → Require two-factor for all members (oaf-ui#56). Rendered through the settings
 * page, because which roles reach the section at all is that page's decision.
 */
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { expectSharedSwitchRow } from "../../testing/switchRow";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { queryClientOf, renderSignedIn } from "../harness";
import { AUTH_POLICY_KEY } from "./authPolicy";
import Settings from "./Settings";

function asRole(role: FakeApi["me"]["role"], required = false): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role };
  if (required) fake.requireTwoFactor.add(fake.me.membership_id);
  return fake;
}

test("an owner turns it on and off, and the server has it", async () => {
  const fake = asRole("owner");
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);
  const user = userEvent.setup();

  const toggle = await screen.findByTestId("require-two-factor");
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).not.toBeChecked();
  expect(screen.getByText(/Nobody is signed out when you turn this on/)).toBeVisible();

  await user.click(toggle);
  await waitFor(() => expect(screen.getByTestId("require-two-factor")).toBeChecked());
  expect(fake.requireTwoFactor.has("mem_1")).toBe(true);

  await user.click(screen.getByTestId("require-two-factor"));
  await waitFor(() => expect(screen.getByTestId("require-two-factor")).not.toBeChecked());
  expect(fake.requireTwoFactor.has("mem_1")).toBe(false);
  expect(fake.requestsTo("/v1/tenant/auth-policy", "PUT").map((r) => r.body)).toEqual([
    { require_two_factor: true },
    { require_two_factor: false },
  ]);
});

test("an owner's switch starts from what the server holds", async () => {
  const fake = asRole("owner", true);
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);

  const toggle = await screen.findByTestId("require-two-factor");
  await waitFor(() => expect(toggle).toBeChecked());
});

test("an admin is shown the setting and told only an owner can change it", async () => {
  const fake = asRole("admin", true);
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);

  expect(await screen.findByRole("heading", { name: "Two-factor verification" })).toBeVisible();
  expect(await screen.findByText("Required")).toBeVisible();
  expect(screen.getByText("Only an owner can change this.")).toBeVisible();
  // Read-only means no control at all, not a control the server refuses.
  expect(screen.queryByTestId("require-two-factor")).toBeNull();
  await waitFor(() => expect(fake.requestsTo("/v1/tenant/auth-policy", "GET").length).toBeGreaterThan(0));
  expect(fake.requestsTo("/v1/tenant/auth-policy", "PUT")).toHaveLength(0);
});

test("a role below admin is not shown the setting at all", async () => {
  const fake = asRole("builder", true);
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);

  await screen.findByRole("heading", { name: "Workspace settings" });
  await waitFor(() => expect(screen.queryByText("Require two-factor for all members")).toBeNull());
  expect(screen.queryByTestId("require-two-factor")).toBeNull();
  // Positive control: the same render as an owner does show it.
  await renderSignedIn(asRole("owner", true), () => <Settings path="/settings/security" />);
  expect(await screen.findByTestId("require-two-factor")).toBeVisible();
});

test("a refused change is shown and the switch follows the server", async () => {
  const fake = asRole("owner");
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);
  const user = userEvent.setup();
  const toggle = await screen.findByTestId("require-two-factor");
  await waitFor(() => expect(toggle).toBeEnabled());
  fake.failNext("PUT", "/v1/tenant/auth-policy", 403, "auth.forbidden");

  await user.click(toggle);

  expect(await screen.findByText("You do not have permission to do this.")).toBeVisible();
  await waitFor(() => expect(screen.getByTestId("require-two-factor")).not.toBeChecked());
  expect(fake.requireTwoFactor.has("mem_1")).toBe(false);
});

test("the section reads in Spanish too", async () => {
  const fake = asRole("owner");
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);
  await screen.findByTestId("require-two-factor");
  try {
    await i18n.changeLanguage("es");
    expect(await screen.findByText("Exigir la verificación en dos pasos a todos los miembros")).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});

test.each(["owner", "admin"] as const)("a value that could not be read is not shown as off (%s)", async (role) => {
  const fake = asRole(role, true);
  // Every read: a section that remounts reads again.
  for (let i = 0; i < 5; i++) fake.failNext("GET", "/v1/tenant/auth-policy", 403, "auth.forbidden");
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);

  expect(await screen.findByText("You do not have permission to do this.")).toBeVisible();
  expect(screen.getByText("Require two-factor for all members")).toBeVisible();
  expect(screen.queryByText("Not required")).toBeNull();
  expect(screen.queryByTestId("require-two-factor")).toBeNull();
});

test("a value read earlier is not shown as current when the next read fails", async () => {
  const fake = asRole("admin");
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);
  expect(await screen.findByText("Not required")).toBeVisible();

  fake.failNext("GET", "/v1/tenant/auth-policy", 403, "auth.forbidden");
  await act(() => queryClientOf(fake).refetchQueries({ queryKey: AUTH_POLICY_KEY }));

  expect(await screen.findByText("You do not have permission to do this.")).toBeVisible();
  expect(screen.queryByText("Not required")).toBeNull();
});

test("an owner's toggle is the shared switch row (oaf-ui#466)", async () => {
  await renderSignedIn(asRole("owner"), () => <Settings path="/settings/security" />);
  const toggle = await screen.findByTestId("require-two-factor");
  expectSharedSwitchRow(toggle, "Require two-factor for all members");
});
