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

/** Pairs of actions whose hit regions (the drawn box, grown to the `::after` of `hit-target`) overlap. */
async function overlaps(scope: Locator): Promise<string[]> {
  return scope.evaluate((root) => {
    const regions = [...root.querySelectorAll<HTMLElement>('button, a[href], [role="tab"], .react-flow__controls-button')]
      .filter((el) => el.getBoundingClientRect().width > 2 && getComputedStyle(el).visibility !== "hidden")
      .map((el) => {
        const r = el.getBoundingClientRect();
        const after = getComputedStyle(el, "::after");
        const grows = after.position === "absolute" && el.matches(".hit-target, .react-flow__controls-button");
        const w = Math.max(r.width, grows ? parseFloat(after.width) : 0);
        const h = Math.max(r.height, grows ? parseFloat(after.height) : 0);
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        return { el, l: cx - w / 2, r: cx + w / 2, t: cy - h / 2, b: cy + h / 2 };
      });
    const found: string[] = [];
    for (let i = 0; i < regions.length; i++)
      for (let j = i + 1; j < regions.length; j++) {
        const a = regions[i];
        const b = regions[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const x = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const y = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (x > 0.5 && y > 0.5) found.push(`${a.el.getAttribute("aria-label") ?? a.el.textContent} / ${b.el.getAttribute("aria-label") ?? b.el.textContent}`);
      }
    return found;
  });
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

  test("the outline's buttons and the right panel's header keep their hit regions apart", async ({ page }) => {
    await page.goto("/ds-gallery.html?canvas=");
    await expect(page.locator(".react-flow__node").first()).toBeVisible();
    await page.getByRole("button", { name: "Show steps as a list" }).click();
    const outline = page.getByRole("region", { name: /^Outline of / });
    await expect(outline).toBeVisible();
    expect(await overlaps(outline)).toEqual([]);

    await page.goto("/ds-gallery.html?screens&workflow_run&at=%2Fworkflows");
    await page.locator("#main").getByRole("link", { name: "Support intake", exact: true }).click();
    await page.locator('.react-flow__node[data-id="triage"]').first().click();
    const head = page.locator(".oaf-panel-head__actions").first();
    await expect(head).toBeVisible();
    expect(await overlaps(head)).toEqual([]);
  });
});
