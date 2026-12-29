// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Settings → People and Operator → Sign-up (oaf-ui#28) in a real browser, against `FakeApi` through
 * the development harness: the invite link an admin passes on, and the sign-up policy, plus axe in
 * both themes.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const CODE = "123456";

async function visitPeople(page: Page, query = "") {
  await page.goto(`${HARNESS}?screens&role=admin&no_email&at=${encodeURIComponent("/settings/people")}${query}`);
  await expect(page.getByRole("heading", { name: "People", level: 1 })).toBeVisible();
}

async function visitSignUp(page: Page, query = "") {
  await page.goto(`${HARNESS}?screens&operator&at=${encodeURIComponent("/operator/sign-up")}${query}`);
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Code").fill(CODE);
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Server sections" }).getByRole("link", { name: "Sign-up" })).toHaveAttribute("aria-current", "page");
}

test("an admin invites someone and gets a link that opens this UI's invite page", async ({ page }) => {
  await visitPeople(page, "&theme=light");
  await page.getByLabel("Email").fill("nina@example.test");
  await page.getByRole("button", { name: "Send invite" }).click();
  const link = page.getByRole("textbox", { name: "Invite link" });
  await expect(link).toHaveValue(/\/auth\/invitation#token=/);
  expect(new URL(await link.inputValue()).origin).toBe(new URL(page.url()).origin);
  await expect(page.getByRole("textbox", { name: "Invite code" })).toHaveValue(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  await expect(page.getByRole("region", { name: "Waiting to join" }).getByRole("cell", { name: "nina@example.test", exact: true })).toBeVisible();
});

test("the operator switches sign-up to open and saves", async ({ page }) => {
  await visitSignUp(page, "&theme=light");
  await page.getByRole("radio", { name: "Anyone", exact: true }).check();
  await page.getByLabel("Allowed email domains").fill("example.com");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Saved.");
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (invites, ${theme})`, async ({ page }) => {
    await visitPeople(page, `&theme=${theme}`);
    await page.getByLabel("Email").fill("nina@example.test");
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(page.getByRole("textbox", { name: "Invite code" })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /settings/people`).toEqual([]);

    await page.getByRole("button", { name: "Take back the invite for nina@example.test" }).click();
    await expect(page.getByRole("dialog", { name: "Take back this invite?" })).toBeVisible();
    await settled(page);
    expect(await axe(page, "[role=dialog]"), `${theme} take back dialog`).toEqual([]);

    await visitSignUp(page, `&theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /operator/sign-up`).toEqual([]);
  });
}

test("the operator copies an invite's link and code on a server that sends email", async ({ page }) => {
  // What the app hands to the clipboard, noted on the way: only Chromium lets a test read the clipboard back.
  await page.addInitScript(() => {
    const copied: string[] = [];
    Object.assign(window, { __copied: copied });
    navigator.clipboard.writeText = async (text) => void copied.push(text);
  });
  const lastCopied = () => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied.at(-1));
  await page.goto(`${HARNESS}?screens&operator&at=${encodeURIComponent("/settings/people")}&theme=light`);
  await page.getByLabel("Email").fill("nina@example.test");
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByText(/^Invite sent to nina@example\.test\./)).toBeVisible();
  const link = await page.getByRole("textbox", { name: "Invite link" }).inputValue();
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect.poll(lastCopied).toBe(link);
  await page.getByRole("button", { name: "Copy code" }).click();
  await expect.poll(lastCopied).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  await settled(page);
  expect(await axe(page), "/settings/people as the operator").toEqual([]);
  await expect(page.getByRole("region", { name: "What each role can do" }).getByRole("rowheader")).toHaveCount(15);

  await page.getByRole("button", { name: "Send new link to nina@example.test" }).click();
  const pending = page.getByRole("region", { name: "Waiting to join" });
  await expect(pending.getByRole("textbox", { name: "Invite link" })).toBeVisible();
  await expect(pending.getByRole("textbox", { name: "Invite link" })).not.toHaveValue(link);
});
