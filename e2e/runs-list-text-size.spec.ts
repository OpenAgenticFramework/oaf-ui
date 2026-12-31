// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The runs list at an enlarged text size (oaf-ui#402, WCAG 1.4.10 Reflow): with the root text at 200% on a
 * 320 px phone, in English and Spanish, the page is no wider than the screen, the Needs you action stays
 * inside it and no run card's start date is cut.
 */
import { expect, test, type Page } from "./fixtures";

const SEED = "&workflow_run&pending";

async function open(page: Page, lang: "en" | "es", theme: "light" | "dark", width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/ds-gallery.html?screens${SEED}&lang=${lang}&theme=${theme}&at=${encodeURIComponent("/runs")}`);
  await expect(page.locator("#main h1")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#main [data-testid='needs-you-link']:visible")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#main tbody tr").first()).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  // Two frames: the container queries settle after the text grows.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

for (const lang of ["en", "es"] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`Runs at 200% text and 320 px (${lang}, ${theme}): no sideways scroll, Needs you inside, no date cut`, async ({ page }) => {
      await open(page, lang, theme, 320);
      const report = await page.evaluate(() => {
        const root = document.documentElement;
        const view = root.clientWidth;
        const needs = [...document.querySelectorAll<HTMLElement>("#main [data-testid='needs-you-link']")].filter((e) => e.getClientRects().length > 0);
        const rows = [...document.querySelectorAll<HTMLElement>("#main tbody tr")];
        // Anything in the page that ends past the screen's right edge or starts before its left edge.
        const outside = [...document.querySelectorAll<HTMLElement>("#main *")]
          // The column headers of a card list are clipped to a pixel for assistive tech: nothing to see.
          .filter((e) => e.getClientRects().length > 0 && !e.closest("thead"))
          .filter((e) => {
            const box = e.getBoundingClientRect();
            return box.width > 0 && (box.right > view + 0.5 || box.left < -0.5);
          })
          .map((e) => `${e.tagName.toLowerCase()}${e.dataset.testid ? `[${e.dataset.testid}]` : ""} "${(e.textContent ?? "").trim().slice(0, 30)}"`);
        // Text that its own box cuts: wider than the box it is in (ellipsis or clip) or taller than it.
        const cut = rows.flatMap((row) =>
          [...row.querySelectorAll<HTMLElement>("*")]
            .filter((e) => e.children.length === 0 && (e.textContent ?? "").trim() !== "" && e.getClientRects().length > 0)
            // (Text for assistive tech only is a pixel wide on purpose: not text to read.)
            .filter((e) => e.clientWidth > 2 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline")
            .map((e) => (e.textContent ?? "").trim()),
        );
        return { scroll: [root.scrollWidth, view], needs: needs.length, rows: rows.length, outside, cut };
      });
      expect(report.rows).toBeGreaterThan(0);
      expect(report.needs, "one Needs you action is on screen").toBe(1);
      expect(report.scroll[0], "the page does not scroll sideways").toBeLessThanOrEqual(report.scroll[1]);
      expect(report.outside, "nothing runs past the screen's edges").toEqual([]);
      expect(report.cut, "no run card text is cut").toEqual([]);
    });
  }
}
