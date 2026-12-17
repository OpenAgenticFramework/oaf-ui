// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Two-factor verification in a real browser (oaf-ui#56), against `FakeApi` through the development
 * harness: the account screen, the workspace setting, and the gate a member meets.
 *
 * The gate is the one that needs a browser rather than a render test. It turns on the shell's own
 * first read being refused, so it is drawn by the whole root over a fake that refuses — with no
 * screen told in advance which one to be.
 */
import { expect, test, type Page } from "@playwright/test";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, inThemeBeforeSignIn, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const CODE = "123456";

async function screen(page: Page, path: string, query = "") {
  await page.goto(`${HARNESS}?screens&path=${encodeURIComponent(path)}${query}`);
}

test("a person sets two-factor up from their account and the page says it is on", async ({ page }) => {
  await screen(page, "/account/two-factor", "&not_enrolled");

  await expect(page.getByText("Two-factor verification is off for your account.")).toBeVisible();
  // Visiting starts nothing: the secret appears only once the person asks for it.
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toHaveCount(0);
  await page.getByRole("button", { name: "Set up" }).click();
  // The QR code and the typed key both: a picture of squares is no use on a screen reader.
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  await expect(page.getByText("JBSWY3DPEHPK3PXP")).toBeVisible();

  await page.getByLabel("Code from the app").fill(CODE);
  await page.getByRole("button", { name: "Confirm and continue" }).click();

  await expect(page.getByText("Two-factor verification is on for your account from now on.")).toBeVisible();
});

test("Set up hands focus to the step, so the key is read before the code field", async ({ page }) => {
  await screen(page, "/account/two-factor", "&not_enrolled");

  await page.getByRole("button", { name: "Set up" }).click();
  await expect(page.getByText("JBSWY3DPEHPK3PXP")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Add two-factor verification" })).toBeFocused();
  await expect(page.getByLabel("Code from the app")).not.toBeFocused();
});

test("a setup already in progress is said on arrival and replaced only by Start over", async ({ page }) => {
  // Started by an earlier load of the page: this one holds nothing of it, as after a reload.
  await screen(page, "/account/two-factor", "&not_enrolled&two_factor_pending");

  await expect(page.getByText(/A setup is already in progress for your account/)).toBeVisible();
  await expect(page.getByText(/that entry keeps working until you start over/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Set up" })).toHaveCount(0);
  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toHaveCount(0);

  await page.getByRole("button", { name: "Start over" }).click();
  // A new key, not the one the earlier load was given.
  await expect(page.getByText("JBSWY3DPEHPK3PXQ")).toBeVisible();
  await page.getByLabel("Code from the app").fill(CODE);
  await page.getByRole("button", { name: "Confirm and continue" }).click();

  await expect(page.getByText("Two-factor verification is on for your account from now on.")).toBeVisible();
});

test("a person removes two-factor with a current code", async ({ page }) => {
  await screen(page, "/account/two-factor");

  await expect(page.getByText("Two-factor verification is on for your account.")).toBeVisible();
  await page.getByLabel("Code from the app").fill(CODE);
  await page.getByRole("button", { name: "Remove two-factor verification" }).click();

  await expect(page.getByText("Two-factor verification is removed from your account.")).toBeVisible();
});

test("a workspace that requires it says so instead of offering a removal that is refused", async ({ page }) => {
  await screen(page, "/account/two-factor", "&require_two_factor");

  await expect(page.getByText(/This workspace asks every member to use two-factor verification/)).toBeVisible();
  await expect(page.getByLabel("Code from the app")).toHaveCount(0);
});

test("an owner turns the workspace setting on, and an admin sees it without a switch", async ({ page }) => {
  await screen(page, "/settings/security", "&role=owner");
  const toggle = page.getByTestId("require-two-factor");
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText(/Nobody is signed out when you turn this on/)).toBeVisible();
  // Clicked rather than `check`ed: the switch follows the server's answer, so its state changes a
  // tick after the click rather than with it.
  await toggle.click();
  await expect(toggle).toBeChecked();

  await screen(page, "/settings/security", "&role=admin&require_two_factor");
  await expect(page.getByText("Only an owner can change this.")).toBeVisible();
  await expect(page.getByText("Required")).toBeVisible();
  await expect(page.getByTestId("require-two-factor")).toHaveCount(0);
});

test("a member who must enrol is walked through setup and lands in the workspace", async ({ page }) => {
  await page.goto(`${HARNESS}?enrolment_required&at=%2Fagents`);

  await expect(page.getByRole("heading", { name: "Set up two-factor verification" })).toBeVisible();
  // The shell is not on screen: every read behind it is refused, so a refusal is all it could show.
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await expect(page.getByText(/signed out on your other devices/)).toBeVisible();
  // There is nowhere else to go from here, so there is a way out.
  await expect(page.getByRole("button", { name: "Log out instead" })).toBeVisible();

  await expect(page.getByText("JBSWY3DPEHPK3PXP")).toBeVisible();
  await page.getByLabel("Code from the app").fill(CODE);
  await page.getByRole("button", { name: "Confirm and continue" }).click();

  // The same session carries on: no sign-in form, and the shell draws what it was refused.
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Workspace" })).toBeVisible();
});

test("the way out of the enrolment screen signs the person out", async ({ page }) => {
  await page.goto(`${HARNESS}?enrolment_required`);

  await expect(page.getByRole("heading", { name: "Set up two-factor verification" })).toBeVisible();
  await page.getByRole("button", { name: "Log out instead" }).click();

  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (two-factor, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);

    await screen(page, "/account/two-factor", `&theme=${theme}&not_enrolled`);
    await expect(page.getByRole("button", { name: "Set up" })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /account/two-factor (before Set up)`).toEqual([]);

    await page.getByRole("button", { name: "Set up" }).click();
    await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} /account/two-factor (enrolling)`).toEqual([]);

    await screen(page, "/account/two-factor", `&theme=${theme}&not_enrolled&two_factor_pending`);
    await expect(page.getByRole("button", { name: "Start over" })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /account/two-factor (setup in progress)`).toEqual([]);

    await screen(page, "/account/two-factor", `&theme=${theme}`);
    await expect(page.getByLabel("Code from the app")).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /account/two-factor (removing)`).toEqual([]);

    await page.goto(`${HARNESS}?enrolment_required&theme=${theme}`);
    await expect(page.getByRole("heading", { name: "Set up two-factor verification" })).toBeVisible();
    await inThemeBeforeSignIn(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} the enrolment a workspace requires`).toEqual([]);
  });
}
