// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #280's items that need a real browser (runs step 2d): the header leaves no empty row on a phone when a
 * run has no actions.
 */
import { expect, test } from "@playwright/test";

const HARNESS = "/ds-gallery.html";
const open = `${HARNESS}?screens&planted_run&theme=light&at=${encodeURIComponent("/runs/run_1")}`;

test("on a phone a run with no actions and no progress keeps no empty row under its title (review #280 P3-4)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(open);
  await page.locator('[data-testid=run-status][data-run-status="succeeded"]').waitFor({ timeout: 30_000 });
  // As a run with nothing to offer would draw it: no actions, no progress.
  const box = await page.getByTestId("run-actions").evaluate((actions) => {
    actions.replaceChildren();
    return getComputedStyle(actions.parentElement!).display;
  });
  expect(box).toBe("none");
});
