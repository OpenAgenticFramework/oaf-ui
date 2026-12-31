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

test("route_focus_follows_back_and_forward_to_the_page_that_is_drawn", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&workflows&at=${encodeURIComponent("/runs")}`);
  const drawer = page.getByRole("complementary", { name: "Main navigation" });
  const heading = page.locator("#main h1");
  await drawer.getByRole("link", { name: "Agents" }).click();
  await expect(heading).toHaveText("Agents");
  await expect(heading).toBeFocused();

  await page.goBack();
  await expect(heading).toHaveText("Runs");
  await expect(heading).toBeFocused();
  // Still there once the old page has gone: not lost to the body.
  await page.waitForTimeout(500);
  await expect(heading).toBeFocused();
  await expect(page).toHaveTitle(/^Runs - /);

  await page.goForward();
  await expect(heading).toHaveText("Agents");
  await expect(heading).toBeFocused();
  await page.waitForTimeout(500);
  await expect(heading).toBeFocused();
});

test("route_focus_follows_back_with_the_phone_drawer_open", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${HARNESS}?screens&workflows&at=${encodeURIComponent("/runs")}`);
  const heading = page.locator("#main h1");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("dialog", { name: "Main navigation" }).getByRole("link", { name: "Agents" }).click();
  await expect(heading).toHaveText("Agents");
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("dialog", { name: "Main navigation" })).toBeVisible();
  await page.goBack();
  await expect(heading).toHaveText("Runs");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(heading).toBeFocused();
});

test("route_focus_follows_the_account_menu_to_the_account_page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&workflows&at=${encodeURIComponent("/runs")}`);
  const drawer = page.getByRole("complementary", { name: "Main navigation" });
  await drawer.getByRole("button", { name: /your account/i }).click();
  await page.getByRole("menuitem", { name: "Your account" }).click();
  const heading = page.locator("#main h1");
  await expect(heading).toHaveText("Your account");
  await page.waitForTimeout(500);
  await expect(heading).toBeFocused();
});

test("route_focus_stays_on_the_section_link_inside_one_page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&workflows&at=${encodeURIComponent("/settings")}`);
  const sections = page.getByRole("navigation", { name: "Sections" });
  const models = sections.getByRole("link", { name: "Models" });
  await models.focus();
  await page.keyboard.press("Enter");
  await expect(models).toHaveAttribute("aria-current", "page");
  await page.waitForTimeout(500);
  await expect(models).toBeFocused();
});
