// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the API now tells Connections (oaf-ui#138), in a real browser against `FakeApi` through the
 * development harness:
 *
 * - each AI provider's row says how many models it offers (`?providers`);
 * - a connection's page says which agents and workflows use it, with links, and Remove asks with that
 *   impact (`?assignments`: two workflows name "Weather API").
 *
 * The fake's answers are held to oaf-api's in `src/api/fake.readModels.test.ts`; the hidden count and a
 * failed read are covered in `src/screens/m05/ConnectionUsedBy.test.tsx`.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function weatherPage(page: Page, theme: "light" | "dark") {
  await page.goto(`${HARNESS}?screens&assignments&theme=${theme}&at=${encodeURIComponent("/connections/services")}`);
  // On a phone the main navigation is folded away: the list's own link is what says the page is up.
  await page.getByRole("link", { name: "Weather API", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Weather API" })).toBeVisible();
}

for (const theme of ["light", "dark"] as const) {
  test(`a provider row says how many models it offers (${theme})`, async ({ page }) => {
    await page.goto(`${HARNESS}?screens&path=%2Fconnections&providers&theme=${theme}`);
    await inTheme(page, theme);
    const anthropic = page.getByRole("listitem").filter({ hasText: /Anthropic prod/ });
    await expect(anthropic).toContainText("· 3 models");
    // A refused key offers no models, and its row already says so.
    await expect(page.getByRole("listitem").filter({ hasText: /OpenAI spare/ }).getByTestId("provider-model-count")).toHaveCount(0);
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });

  test(`a connection's page says what uses it, and Remove asks with that (${theme})`, async ({ page }) => {
    await weatherPage(page, theme);
    await inTheme(page, theme);
    const usedBy = page.getByRole("region", { name: "What uses it" });
    await expect(usedBy.getByRole("link", { name: "Morning report" })).toHaveAttribute("href", /^\/workflows\//);
    await expect(usedBy.getByRole("link", { name: "Weekly digest" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);

    await page.getByRole("button", { name: "Remove this connection" }).click();
    const confirm = page.getByRole("dialog", { name: "Remove Weather API?" });
    await expect(confirm.getByTestId("connection-remove-impact")).toContainText("These 2 use it");
    await expect(confirm.getByRole("listitem")).toHaveText(["Morning report · workflow", "Weekly digest · workflow"]);
    expect(await axe(page)).toEqual([]);
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(confirm).toBeHidden();
  });
}

test("on a phone, what uses a connection stays inside the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await weatherPage(page, "light");
  const usedBy = page.getByRole("region", { name: "What uses it" });
  await expect(usedBy).toBeVisible();
  const box = await usedBy.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
