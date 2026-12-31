// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * After a route change the focus is on the new page's h1 (oaf-ui#95, WCAG 2.4.3): a keyboard user who follows a
 * drawer link starts the new page from its top, with the focus ring on the heading, and a screen reader announces
 * its title. A pointer click moves the focus there too, without drawing the ring.
 */
import { expect, test } from "./fixtures";

const HARNESS = "/ds-gallery.html";

test("route_focus_follows_a_drawer_link_to_the_h1_with_the_keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&workflows&at=${encodeURIComponent("/runs")}`);
  const drawer = page.getByRole("complementary", { name: "Main navigation" });
  await expect(drawer.getByRole("link", { name: "Agents" })).toBeVisible();

  await drawer.getByRole("link", { name: "Agents" }).focus();
  await page.keyboard.press("Enter");
  const heading = page.locator("#main h1");
  await expect(heading).toHaveText("Agents");
  await expect(heading).toBeFocused();
  // The one focus ring of the app, drawn because the person is on the keyboard.
  await expect(heading).toHaveCSS("outline-style", "solid");
  await expect(heading).toHaveCSS("outline-width", "2px");
  await expect(page).toHaveTitle(/^Agents - /);

  // Not a stop in the tab order: Shift+Tab goes back to the drawer, Tab on into the page.
  await page.keyboard.press("Shift+Tab");
  await expect(drawer.locator(":focus")).toHaveCount(1);
});

test("route_focus_follows_a_click_without_drawing_the_ring", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&workflows&at=${encodeURIComponent("/runs")}`);
  const drawer = page.getByRole("complementary", { name: "Main navigation" });
  await drawer.getByRole("link", { name: "Workflows" }).click();
  const heading = page.locator("#main h1");
  await expect(heading).toHaveText("Workflows");
  await expect(heading).toBeFocused();
  await expect(heading).toHaveCSS("outline-style", "none");
});

test("route_focus_holds_on_a_phone_after_the_overlay_drawer_closes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${HARNESS}?screens&workflows&at=${encodeURIComponent("/runs")}`);
  await page.getByRole("button", { name: "Open menu" }).click();
  const drawer = page.getByRole("dialog", { name: "Main navigation" });
  await drawer.getByRole("link", { name: "Agents" }).click();
  const heading = page.locator("#main h1");
  await expect(heading).toHaveText("Agents");
  await expect(drawer).toHaveCount(0);
  // The drawer is gone and the focus did not go back to its menu button.
  await expect(heading).toBeFocused();
});
