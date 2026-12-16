// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The drawer collapsed to the rail (oaf-ui#128, team decision 2026-12-15): ONE "+" that opens a small
 * menu, New agent / New workflow, instead of two identical "+" told apart only by their tooltips. The
 * expanded drawer keeps its two rows. Keyboard, focus and axe in both themes.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, theme: "light" | "dark") {
  await page.goto(`${HARNESS}?screens&workflows&theme=${theme}&at=${encodeURIComponent("/runs")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await inTheme(page, theme);
}

for (const theme of ["light", "dark"] as const) {
  test(`rail_one_plus_opens_new_agent_or_workflow_by_keyboard_${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await visit(page, theme);
    const drawer = page.getByRole("complementary", { name: "Main navigation" });
    // Expanded: the two rows.
    await expect(drawer.getByRole("button", { name: "New agent", exact: true })).toBeVisible();
    await expect(drawer.getByRole("button", { name: "New workflow", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Collapse navigation" }).click();
    await expect(drawer.getByRole("button", { name: "New agent or workflow" })).toBeVisible();
    // By its attributes: while the menu is open the rest of the page is hidden from assistive tech (Radix).
    const plus = page.locator('aside button[aria-label="New agent or workflow"]');
    await expect(drawer.getByRole("button", { name: "New agent", exact: true })).toHaveCount(0);
    await expect(drawer.getByRole("button", { name: "New workflow", exact: true })).toHaveCount(0);
    await expect(plus).toHaveAttribute("aria-haspopup", "menu");

    // Enter opens the menu, to the right of the rail, on its first item.
    await plus.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(plus).toHaveAttribute("aria-expanded", "true");
    await expect(menu.getByRole("menuitem")).toHaveText(["New agent", "New workflow"]);
    await expect(menu.getByRole("menuitem", { name: "New agent" })).toBeFocused();
    const plusBox = (await plus.boundingBox())!;
    const menuBox = (await menu.boundingBox())!;
    expect(menuBox.x).toBeGreaterThanOrEqual(plusBox.x + plusBox.width);
    await settled(page);
    // The menu is modal: the rest of the page is hidden on purpose while it is open, so the layer is scanned
    // (as `axe` does for a dialog); the page itself is scanned with the rail and the menu closed below.
    expect(await axe(page, "[role=menu]"), `${theme} rail menu`).toEqual([]);

    // Esc closes it and gives focus back to the "+".
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(plus).toBeFocused();
    await settled(page);
    expect(await axe(page), `${theme} rail`).toEqual([]);

    // A choice opens its modal over the page; closing it gives focus back to the "+".
    await page.keyboard.press("Enter");
    await expect(menu.getByRole("menuitem", { name: "New agent" })).toBeFocused();
    // The menu has just opened: let it finish before the keys move inside it, so ArrowDown is not lost.
    await settled(page);
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "New workflow" })).toBeFocused();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "New workflow" });
    await expect(dialog).toBeVisible();
    expect(new URL(page.url()).searchParams.get("at") ?? "/runs").toBe("/runs");
    await settled(page);
    expect(await axe(page, "[role=dialog]"), `${theme} new workflow dialog from the rail`).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(plus).toBeFocused();
  });
}
