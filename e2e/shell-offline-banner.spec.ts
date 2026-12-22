// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The shell's offline banner in a real browser (gallery screens over FakeApi): a row of its own above the
 * page, a stack-md (16 px) above the page's first row, and in the overlay shell (below 1024 px) clear of
 * the floating Menu button. Its wrapper takes no room (`display: contents`), so the spacing lives on the
 * banner itself.
 */
import { expect, test, type Page } from "@playwright/test";

async function screenAt(page: Page, path: string) {
  await page.goto(`/ds-gallery.html?screens&path=${encodeURIComponent(path)}`);
  await expect(page.locator("#main h1")).toBeVisible();
}

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const { shell, width } of [
  { shell: "overlay", width: 800 },
  { shell: "expanded", width: 1280 },
]) {
  test(`offline, the banner is a row of its own, 16 px above the page and clear of the menu button (${shell})`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 900 });
    await screenAt(page, "/agents");
    await expect(page.locator(".oaf-shell")).toHaveAttribute("data-shell", shell);
    await context.setOffline(true);
    const banner = page.getByTestId("offline-banner").locator('[data-tone="offline"]');
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute("data-state", "open");
    // Settled: the banner's arrival is done before anything is measured.
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || (a.effect as KeyframeEffect | null)?.getComputedTiming().iterations === Infinity));
    const bannerBox = (await banner.boundingBox())!;
    const pageBox = (await page.locator("#main > [data-page]").first().boundingBox())!;
    expect(Math.round(pageBox.y - (bannerBox.y + bannerBox.height))).toBe(16);
    const button = page.locator(".oaf-shell-float");
    if (shell === "overlay") {
      await expect(button).toBeVisible();
      expect(overlaps(bannerBox, (await button.boundingBox())!)).toBe(false);
    }
    await context.setOffline(false);
  });
}
