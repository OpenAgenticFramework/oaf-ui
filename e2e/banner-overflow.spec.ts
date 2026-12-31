// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Long words on a failed run's page (oaf-ui#140), in a real browser at 1440 and 390, light and dark:
 * the run id ran past the failure banner's right edge, in its title. `?run_overflow` plants a failed run
 * with a real id's length, a failure code this build has no words for and a tool with a long id
 * (`window.__oafOverflowRun`). The banner's title says what went wrong in words, the reference is in its
 * technical layer, nothing in the banner, the steps or the page overflows sideways, and the meta line
 * starts no line with a separator.
 */
import { expect, test, type Locator, type Page } from "./fixtures";
import { openSteps } from "./run-page-helpers";
import { inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

/** The planted run's id: a real one's length (the harness plants it under this id). */
const RUN_ID = "run_01a27b880c457a408c988246caa36843";

async function openOverflowRun(page: Page, theme: "light" | "dark"): Promise<void> {
  await page.goto(`${HARNESS}?screens&run_overflow&theme=${theme}&at=${encodeURIComponent(`/runs/${RUN_ID}`)}`);
  expect(await page.evaluate(() => (window as unknown as { __oafOverflowRun: string }).__oafOverflowRun)).toBe(RUN_ID);
  await inTheme(page, theme);
  await expect(page.getByTestId("run-failure")).toBeVisible({ timeout: 60_000 });
}

/** How far `locator`'s content runs past its own box, in CSS pixels (0 when it fits). */
async function overflow(locator: Locator): Promise<number> {
  return locator.evaluate((el) => el.scrollWidth - el.clientWidth);
}

/**
 * How far any descendant of `locator` reaches past its right edge, in whole CSS pixels (0 when none does). A
 * hundredth of a pixel is the browser's rounding, not a reach: Firefox puts an edge that fits 0.00003 px past.
 */
async function reachPast(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    const right = el.getBoundingClientRect().right;
    return Math.max(0, ...[...el.querySelectorAll("*")].map((child) => Math.ceil(child.getBoundingClientRect().right - right - 0.01)));
  });
}

for (const viewport of VIEWPORTS) {
  for (const theme of ["light", "dark"] as const) {
    test(`failed_run_with_a_long_reference_overflows_nothing_${viewport.width}_${theme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openOverflowRun(page, theme);
      const banner = page.getByTestId("run-failure");

      // The title says what went wrong in words; the reference is in the technical layer.
      const title = banner.locator("p.font-semibold");
      // This fixture's run names no step, so the title is the short one.
      await expect(title).toHaveText("This run failed.");
      const technical = banner.getByTestId("banner-technical");
      // The run page's failure is the compact banner: its technical layer opens with "Details" (wave 2).
      if (await technical.isHidden()) await banner.getByTestId("banner-technical-toggle").click();
      await expect(technical).toContainText(RUN_ID);

      // The steps, with the long tool id, opened as a person would.
      await openSteps(page);
      await settled(page);

      expect(await overflow(banner), "banner scrollWidth - clientWidth").toBeLessThanOrEqual(0);
      expect(await reachPast(banner), "banner content past its right edge").toBeLessThanOrEqual(0);
      const steps = page.getByTestId("run-steps");
      expect(await overflow(steps), "steps scrollWidth - clientWidth").toBeLessThanOrEqual(0);
      expect(await reachPast(steps), "steps content past their right edge").toBeLessThanOrEqual(0);
      expect(await overflow(page.locator("#main")), "main scrollWidth - clientWidth").toBeLessThanOrEqual(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "page").toBeLessThanOrEqual(0);

      // The meta line: its text starts where the heading starts (the leading separator is clipped), and
      // every line it wraps to starts at that same place, so no line starts with a "·".
      const meta = page.getByTestId("run-meta");
      const starts = await meta.evaluate((el) => {
        const line = el.getBoundingClientRect();
        const sep = parseFloat(getComputedStyle(el.firstElementChild!, "::before").width);
        const heading = document.querySelector('[data-testid="run-heading"]')!.getBoundingClientRect().left;
        const items = [...el.children].map((child) => child.getBoundingClientRect());
        const lineStarts = items.filter((item, n) => n === 0 || item.top > items[n - 1].top + 1);
        return { heading, text: line.left + sep, lineStarts: lineStarts.map((item) => item.left - line.left), sep };
      });
      expect(Math.abs(starts.text - starts.heading)).toBeLessThanOrEqual(1);
      for (const at of starts.lineStarts) expect(Math.abs(at)).toBeLessThanOrEqual(1);
    });
  }
}

/** The gallery's edit lock with a long unbroken name (oaf-ui#140): the name wraps inside the banner, and nothing reaches past it. */
const LONG_EDITOR = "Ximenabartolomeoconstantinopoulosmaximilianonaranjocastellanos";

test("the edit lock wraps a long unbroken name inside its banner, at 390 and 1440, light and dark", async ({ page }) => {
  await page.goto(HARNESS);
  await expect(page.getByRole("heading", { level: 1, name: "Design system" })).toBeVisible();
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    for (const theme of ["light", "dark"] as const) {
      await inTheme(page, theme);
      const banner = page.locator('[data-tone="blocked"]').filter({ hasText: `${LONG_EDITOR} is editing` });
      await banner.scrollIntoViewIfNeeded();
      await expect(banner).toBeVisible();
      expect(await overflow(banner), `${viewport.width} ${theme} banner scrollWidth - clientWidth`).toBeLessThanOrEqual(0);
      expect(await reachPast(banner), `${viewport.width} ${theme} banner content past its right edge`).toBeLessThanOrEqual(0);
    }
  }
});
