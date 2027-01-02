// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Connections → APIs (oaf-ui#62): an added API's ⋯ menu, its operations dialog and the admins' catalogue
 * switches pass axe in both themes, and at 200 % text on a 390-px phone nothing spills sideways.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, role: "builder" | "admin") {
  await page.goto(`${HARNESS}?screens&apis&role=${role}&at=${encodeURIComponent("/connections/apis")}`);
  await expect(page.getByRole("button", { name: "Actions for Billing" })).toBeVisible();
  await settled(page);
}

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (added APIs with the catalogue switches, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await visit(page, "admin");
    await inTheme(page, theme);
    await expect(page.getByRole("switch", { name: "Offer Slack Web API in this workspace" })).not.toBeChecked();
    expect(await axe(page), theme).toEqual([]);
  });

  test(`test_every_screen_passes_axe (choose an added API's operations, ${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await visit(page, "builder");
    await inTheme(page, theme);
    await page.getByRole("button", { name: "Actions for Billing" }).click();
    await page.getByRole("menuitem", { name: "Choose operations…" }).click();
    const dialog = page.getByRole("dialog", { name: "Operations of Billing" });
    await dialog.getByRole("checkbox", { name: /^GET \/payments/ }).check();
    await expect(dialog.getByText("1 to add")).toBeVisible();
    expect(await axe(page), theme).toEqual([]);
  });
}

test("at 200% text on a 390-px phone the rows, the menu and the operations dialog do not spill sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "admin");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await wide()).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Actions for Billing" }).click();
  await page.getByRole("menuitem", { name: "Choose operations…" }).click();
  await expect(page.getByRole("dialog", { name: "Operations of Billing" }).getByRole("checkbox").first()).toBeVisible();
  expect(await wide()).toBeLessThanOrEqual(0);
});

test("in forced colours the catalogue switches still show which are on (review 462 P1-1)", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await visit(page, "admin");
  const knob = (name: string) =>
    page.getByRole("switch", { name }).evaluate((input) => {
      const knobEl = input.nextElementSibling!.firstElementChild!;
      return { track: getComputedStyle(input.nextElementSibling!).backgroundColor, knob: getComputedStyle(knobEl).backgroundColor, left: knobEl.getBoundingClientRect().left };
    });
  const on = await knob("Offer GitHub in this workspace");
  const off = await knob("Offer Slack Web API in this workspace");
  // The track fill and the knob colour differ between on and off, and the knob sits at the other end.
  expect(on.track).not.toEqual(off.track);
  expect(on.knob).not.toEqual(off.knob);
  expect(on.knob).not.toEqual(on.track);
  expect(off.knob).not.toEqual(off.track);
  expect(on.left - (await page.getByRole("switch", { name: "Offer GitHub in this workspace" }).boundingBox())!.x).toBeGreaterThan(off.left - (await page.getByRole("switch", { name: "Offer Slack Web API in this workspace" }).boundingBox())!.x);
});
