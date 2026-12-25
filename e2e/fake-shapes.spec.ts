// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The harness fake's shape guard reaches the e2e (reviews #284 P2-B and #285 P3): a row the API never sends is refused,
 * the page shows the steps' error, and the refusal is sent to the test as it happens (`fixtures.ts`), so it is not lost
 * when the page it happened on is reloaded or closed before the test ends, nor when it was in a context the test made
 * itself (`newContext`, review #286).
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";

test.use({ expectShapeRefusals: true });

/** Opens the run page of the harness's run with an old-shape row, and waits until the page refused it. */
async function refuseOnPage(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&shape_refusal&theme=light&at=${encodeURIComponent("/runs")}`);
  const runId = await (await page.waitForFunction(() => (window as unknown as { __oafShapeRun?: string }).__oafShapeRun)).jsonValue();
  await page.goto(`${HARNESS}?screens&shape_refusal&theme=light&at=${encodeURIComponent(`/runs/${runId}`)}`);
  const refused = () => page.evaluate(() => (window as unknown as { __oafShapeFailures?: () => string[] }).__oafShapeFailures?.() ?? []);
  await expect.poll(async () => (await refused()).length, { timeout: 15_000 }).toBeGreaterThan(0);
  expect((await refused())[0]).toMatch(/this row is not a Step/);
}

test("a row in a shape the API never sends reaches the test, not only an error on the page", async ({ page, shapeRefusals }) => {
  await refuseOnPage(page);
  await expect.poll(() => shapeRefusals.length).toBeGreaterThan(0);
  expect(shapeRefusals[0]).toMatch(/this row is not a Step/);
});

test("a refusal on a page the test then reloads is still the test's", async ({ page, shapeRefusals }) => {
  await refuseOnPage(page);
  await page.goto(`${HARNESS}?screens&theme=light&at=${encodeURIComponent("/runs")}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => (window as unknown as { __oafShapeFailures?: () => string[] }).__oafShapeFailures?.() ?? [])).toEqual([]);
  expect(shapeRefusals.length).toBeGreaterThan(0);
});

test("a refusal on a page the test then closes is still the test's", async ({ page, shapeRefusals }) => {
  await refuseOnPage(page);
  await page.close();
  expect(shapeRefusals.length).toBeGreaterThan(0);
});

test("a refusal on a page of a context the test made itself (newContext) is still the test's", async ({ newContext, shapeRefusals }) => {
  const context = await newContext({ baseURL: test.info().project.use.baseURL });
  await refuseOnPage(await context.newPage());
  await context.close();
  expect(shapeRefusals.length).toBeGreaterThan(0);
  expect(shapeRefusals[0]).toMatch(/this row is not a Step/);
});

test.describe("by default, as every other spec runs", () => {
  test.use({ expectShapeRefusals: false });

  // The page part passes in the tests above; what fails here is the fixture, after the test, on the refusal it got.
  test("a refusal fails a test that did not expect one", async ({ page }) => {
    test.fail();
    await refuseOnPage(page);
  });
});
