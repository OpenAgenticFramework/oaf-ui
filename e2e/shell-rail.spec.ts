// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The drawer and the rail hold no New agent or New workflow entry (user request 2026-12-16): the
 * Agents and Workflows pages' own primary button creates them. Expanded, collapsed to the rail and as
 * the phone overlay the navigation holds links only, and the toggle still collapses and expands it,
 * with axe in both themes.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, theme: "light" | "dark") {
  await page.goto(`${HARNESS}?screens&workflows&theme=${theme}&at=${encodeURIComponent("/runs")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await inTheme(page, theme);
}

const createEntries = (scope: ReturnType<Page["locator"]> | Page) => scope.getByRole("button", { name: /^New (agent|workflow)/ });

for (const theme of ["light", "dark"] as const) {
  test(`drawer_and_rail_have_no_new_agent_or_workflow_entry_${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await visit(page, theme);
    const drawer = page.getByRole("complementary", { name: "Main navigation" });
    // Expanded: links only, and the pages' own buttons are the way to create.
    await expect(drawer.getByRole("link", { name: "Agents" })).toBeVisible();
    await expect(createEntries(drawer)).toHaveCount(0);
    await settled(page);
    expect(await axe(page), `${theme} drawer`).toEqual([]);

    await page.getByRole("button", { name: "Collapse navigation" }).click();
    await expect(page.getByRole("button", { name: "Expand navigation" })).toBeVisible();
    await expect(createEntries(drawer)).toHaveCount(0);
    await settled(page);
    expect(await axe(page), `${theme} rail`).toEqual([]);

    // The pages' primary buttons are still there.
    await drawer.getByRole("link", { name: "Agents" }).click();
    await expect(page.locator("#main").getByRole("button", { name: "New agent" })).toBeVisible();
    await drawer.getByRole("link", { name: "Workflows" }).click();
    await expect(page.locator("#main").getByRole("button", { name: "New workflow" })).toBeVisible();
  });
}

test("the phone drawer has no New agent or New workflow entry", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${HARNESS}?screens&workflows&theme=light&at=${encodeURIComponent("/runs")}`);
  await page.getByRole("button", { name: "Open menu" }).click();
  const dialog = page.getByRole("dialog", { name: "Main navigation" });
  await expect(dialog.getByRole("link", { name: "Agents" })).toBeVisible();
  await expect(createEntries(dialog)).toHaveCount(0);
});
