// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Home at an enlarged text size (oaf-ui#403, WCAG 1.4.4 and 1.4.10): with the root text at 200%, a returning person
 * (away for weeks, so the link names a date, the longest wording) sees Home no wider than the window at 320, 390 and
 * 1280 px, in English and in Spanish, and "See runs since ..." wraps instead of pushing the page sideways.
 */
import { expect, test, type Page } from "./fixtures";

const AWAY_MS = 20 * 86_400_000;

async function openHome(page: Page, width: number, lang: "en" | "es", text = "200%") {
  await page.addInitScript((away) => {
    // A visit stored weeks ago: the link then carries a date, not a time of day.
    const real = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      if (key.startsWith("oaf.home.last-visit.")) return new Date(Date.now() - away).toISOString();
      return real.call(this, key);
    };
  }, AWAY_MS);
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/ds-gallery.html?screens&assistant=ready&onboarded&home_since=long&theme=light&lang=${lang}&at=${encodeURIComponent("/")}`);
  await expect(page.locator("#main")).toBeVisible();
  await expect(page.getByTestId("home-see-all")).toBeVisible({ timeout: 15_000 });
  await page.evaluate((size) => (document.documentElement.style.fontSize = size), text === "100%" ? "" : text);
  // Two frames: the container queries settle after the text grows.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

for (const lang of ["en", "es"] as const) {
  for (const width of [320, 390, 1280]) {
    test(`Home at 200% text, ${lang} and ${width} px: no sideways scroll, and "See runs since" wraps`, async ({ page }) => {
      await openHome(page, width, lang);
      const report = await page.evaluate(() => {
        const root = document.documentElement;
        const link = document.querySelector<HTMLElement>('[data-testid="home-see-all"]')!;
        const since = document.querySelector<HTMLElement>('[data-testid="home-since"]')!;
        const box = (e: HTMLElement) => e.getBoundingClientRect();
        // Whatever reaches past the window's right edge (the page's own scroll comes from the widest of these).
        const past = [...document.querySelectorAll<HTMLElement>("#main *")]
          .filter((e) => box(e).width > 0 && box(e).right > root.clientWidth + 1)
          .slice(0, 5)
          .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)}`);
        return {
          scroll: [root.scrollWidth, root.clientWidth],
          past,
          link: { text: link.textContent, right: box(link).right, whiteSpace: getComputedStyle(link).whiteSpace },
          sinceWidth: box(since).width,
        };
      });
      expect(report.scroll[0], `the page does not scroll sideways (past the edge: ${report.past.join(", ")})`).toBeLessThanOrEqual(report.scroll[1]);
      expect(report.link.right, `"${report.link.text}" stays inside the window`).toBeLessThanOrEqual(report.scroll[1] + 1);
      expect(report.link.whiteSpace, "the link may wrap").not.toBe("nowrap");
      // The block keeps most of the window (the shell's gutter is the rest), not the 150 px sliver it had.
      expect(report.sinceWidth, "the block keeps room").toBeGreaterThan(Math.min(report.scroll[1] * 0.6, 500));
    });
  }
}

test("Home's two columns stay at the default text size from 1200 px, and fold to one at 200% text", async ({ page }) => {
  const place = () =>
    page.evaluate(() => {
      const box = (s: string) => document.querySelector<HTMLElement>(s)!.getBoundingClientRect();
      const start = box(".home-start");
      const since = box('[data-testid="home-since"]');
      return { beside: since.left >= start.right - 1, below: since.top >= start.bottom - 1, width: since.width };
    });
  for (const width of [1200, 1280, 1440]) {
    await openHome(page, width, "en", "100%");
    expect(await place(), `${width} px, default text: columns side by side`).toMatchObject({ beside: true });
  }
  await openHome(page, 1280, "en");
  const folded = await place();
  expect(folded, "200% text at 1280 px: one column").toMatchObject({ beside: false, below: true });
  expect(folded.width, "the list has the page's width, not a sliver").toBeGreaterThan(500);
});
