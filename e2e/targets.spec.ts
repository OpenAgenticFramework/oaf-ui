// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * 44 px targets at every pointer (TOKENS.md "Sizes"). With a fine pointer a compact control keeps its drawn size and
 * its hit region reaches 44x44 (`hit-target`); in a bar the regions touch and never overlap; rows that stack are
 * drawn 44 tall.
 */
import { expect, test, type Locator, type Page } from "./fixtures";

const REACH = 21; // a point just inside a 44 px region centred on the control

/** The control the pointer lands on at each point around the centre, at the edge of a 44 px region. */
async function landsOn(page: Page, control: Locator): Promise<boolean[]> {
  return control.evaluate((el, reach) => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const points = [
      [cx - reach, cy],
      [cx + reach, cy],
      [cx, cy - reach],
      [cx, cy + reach],
    ];
    return points.map(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return !!hit && (hit === el || el.contains(hit));
    });
  }, REACH);
}

test.describe("with a fine pointer", () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false });

  test("the canvas zoom and fit buttons are drawn 28 with a 44 px hit region, and their regions touch without overlapping", async ({ page }) => {
    await page.goto("/ds-gallery.html?canvas=");
    await expect(page.locator(".react-flow__node").first()).toBeVisible();
    const buttons = page.locator(".react-flow__controls-button");
    const count = await buttons.count();
    expect(count).toBeGreaterThanOrEqual(3);
    const boxes = [];
    for (let i = 0; i < count; i++) {
      const button = buttons.nth(i);
      const box = (await button.boundingBox())!;
      expect(Math.round(box.width)).toBe(28);
      expect(Math.round(box.height)).toBe(28);
      expect(await landsOn(page, button)).toEqual([true, true, true, true]);
      boxes.push(box);
    }
    // One column: each region (centre ± 22) ends where the next begins.
    for (let i = 1; i < boxes.length; i++) {
      const above = boxes[i - 1].y + boxes[i - 1].height / 2 + 22;
      const below = boxes[i].y + boxes[i].height / 2 - 22;
      expect(Math.abs(below - above)).toBeLessThanOrEqual(1);
    }
  });

  test("a compact button keeps its drawn height and takes the pointer 8 px beyond it", async ({ page }) => {
    await page.goto("/ds-gallery.html?canvas=");
    await expect(page.locator(".react-flow__node").first()).toBeVisible();
    const show = page.getByRole("button", { name: "Show steps as a list" });
    const box = (await show.boundingBox())!;
    expect(box.height).toBeLessThan(44);
    const [, , up, down] = await landsOn(page, show);
    expect([up, down]).toEqual([true, true]);
  });

  test("menu items and tabs are drawn 44 tall", async ({ page }) => {
    await page.goto("/ds-gallery.html");
    await page.getByRole("button", { name: "Open actions" }).click();
    const items = page.getByRole("menu").getByRole("menuitem");
    await expect(items.first()).toBeVisible();
    for (const h of await items.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Escape");
    const tabs = page.getByRole("tab");
    if ((await tabs.count()) > 0)
      for (const h of await tabs.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
  });
});
