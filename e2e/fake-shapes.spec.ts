// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The harness fake's shape guard reaches the e2e (review #284 P2-B): a row the API never sends is refused, the page
 * shows the steps' error, and the refusal is recorded for the spec to fail on (`failOnShapeRefusals`).
 */
import { expect, test } from "@playwright/test";

const HARNESS = "/ds-gallery.html";

test("a row in a shape the API never sends is recorded for the spec, not only shown as an error on the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&shape_refusal&theme=light&at=${encodeURIComponent("/runs")}`);
  const runId = await (await page.waitForFunction(() => (window as unknown as { __oafShapeRun?: string }).__oafShapeRun)).jsonValue();
  await page.goto(`${HARNESS}?screens&shape_refusal&theme=light&at=${encodeURIComponent(`/runs/${runId}`)}`);
  const refused = () => page.evaluate(() => (window as unknown as { __oafShapeFailures?: () => string[] }).__oafShapeFailures?.() ?? []);
  await expect.poll(async () => (await refused()).length, { timeout: 15_000 }).toBeGreaterThan(0);
  expect((await refused())[0]).toMatch(/this row is not a Step/);
});
