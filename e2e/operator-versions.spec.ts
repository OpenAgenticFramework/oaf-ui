// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Platform health → Versions in a real browser, against `FakeApi` through the development harness
 * (`?versions`): a report reads like a pin, and a piece that does not report says so once.
 */
import { expect, test } from "@playwright/test";

test("versions read like the pins, and Not reported is said once", async ({ page }) => {
  await page.goto(`/ds-gallery.html?screens&operator&versions&at=${encodeURIComponent("/operator/health")}`);
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await dialog.getByLabel("Code").fill("123456");
  await dialog.getByRole("button", { name: "Confirm" }).click();
  const table = page.getByRole("table", { name: "Versions" });
  await expect(table).toBeVisible();

  const api = table.locator('[data-piece="api"] td');
  await expect(api.nth(2)).toHaveText("0.8.7+1da1f52");
  await expect(api.nth(3)).toHaveText("Differs from the release");

  const runner = table.locator('[data-piece="runner"] td');
  await expect(runner.nth(1)).toContainText("0.0.1+2599981");
  await expect(runner.nth(2)).toHaveText("—");
  await expect(runner.nth(3)).toHaveText("Not reported");
  await expect(table.getByText("Not reported")).toHaveCount(1);

  await table.screenshot({ path: test.info().outputPath("versions.png") });
});
