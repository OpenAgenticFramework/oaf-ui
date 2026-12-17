// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow canvas opens at the reading size (WF-5): never fitted below 0.9, a graph wider than the
 * view opens at its start and is panned, a wider screen shows more of it at the same size, "Fit the
 * workflow on screen" shows all of it, and the control next to it goes back to the reading size.
 */
import { expect, test, type Page } from "@playwright/test";

const FIRST_PAINT_MS = 15_000;

async function openLong(page: Page) {
  await page.goto(`/ds-gallery.html?screens&workflows&long_workflow&theme=light&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.locator("#main").getByRole("link", { name: "Long pipeline", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Long pipeline" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(page.locator('.react-flow__node[data-id="start"]')).toBeVisible();
}

/** The canvas's zoom, from its viewport's transform. */
async function zoom(page: Page): Promise<number> {
  const transform = await page.locator(".react-flow__viewport").evaluate((el) => getComputedStyle(el).transform);
  const m = /matrix\(([^,]+),/.exec(transform);
  return m ? Number(m[1]) : 1;
}

/** The steps whose box is wholly inside the canvas. */
async function stepsInView(page: Page): Promise<string[]> {
  return page.locator(".react-flow").evaluate((flow) => {
    const view = flow.getBoundingClientRect();
    return [...flow.querySelectorAll<HTMLElement>(".react-flow__node")]
      .filter((n) => {
        const r = n.getBoundingClientRect();
        return r.left >= view.left && r.right <= view.right && r.top >= view.top && r.bottom <= view.bottom;
      })
      .map((n) => n.dataset.id ?? "");
  });
}

async function readableAt(page: Page) {
  await expect.poll(() => zoom(page)).toBeGreaterThanOrEqual(0.9);
  expect(await zoom(page)).toBeLessThanOrEqual(1);
}

test.describe("at 1440", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("opens at the reading size at the start of the flow; Fit shows all, and the control goes back", async ({ page }) => {
    await openLong(page);
    await readableAt(page);
    const shown = await stepsInView(page);
    expect(shown).toContain("start");
    expect(shown).not.toContain("notify");
    // Each edge still animates from its source to its target.
    await expect(page.locator(".react-flow__edge.oaf-edge-flow")).toHaveCount(5);
    await page.screenshot({ path: test.info().outputPath("readable-1440.png") });

    await page.getByRole("button", { name: "Fit the workflow on screen" }).click();
    await expect.poll(() => zoom(page)).toBeLessThan(0.9);
    await expect.poll(() => stepsInView(page)).toEqual(expect.arrayContaining(["start", "notify"]));
    await page.screenshot({ path: test.info().outputPath("fit-1440.png") });

    await page.getByRole("button", { name: "Back to the reading size" }).click();
    await readableAt(page);
    await expect.poll(() => stepsInView(page)).toContain("start");
  });
});

test.describe("on wide screens", () => {
  for (const width of [1920, 2560]) {
    test(`at ${width} the reading size shows more of the graph, not a smaller one`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await openLong(page);
      await readableAt(page);
      const narrow = (await stepsInView(page)).length;

      await page.setViewportSize({ width, height: 1080 });
      await openLong(page);
      await readableAt(page);
      expect((await stepsInView(page)).length).toBeGreaterThan(narrow);
      await page.screenshot({ path: test.info().outputPath(`readable-${width}.png`) });
    });
  }
});
