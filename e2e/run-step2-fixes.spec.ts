// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #279's open P2s that need a real browser (runs step 2c): what a pane holds stays inside the pane, and the
 * page never grows past the viewport on a wide screen.
 */
import { expect, test } from "@playwright/test";

const HARNESS = "/ds-gallery.html";
const open = `${HARNESS}?screens&planted_run&theme=light&at=${encodeURIComponent("/runs/run_1")}`;

test("a long agent answer scrolls inside the main pane; the page stays the viewport's height", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 824 });
  await page.goto(open);
  await expect(page.getByTestId("run-status")).toBeVisible();
  const answer = page.getByTestId("run-answer");
  await expect(answer).toBeVisible();
  // A long answer, with what Markdown and the page put in it: screen-reader-only words placed absolutely.
  await answer.evaluate((el) => {
    for (let i = 0; i < 60; i++) {
      const p = document.createElement("p");
      p.textContent = `Paragraph ${i} of a long answer.`;
      const hidden = document.createElement("span");
      hidden.className = "sr-only";
      hidden.textContent = "(opens in a new tab)";
      p.append(hidden);
      el.append(p);
    }
  });
  const sizes = await page.evaluate(() => ({ doc: document.documentElement.scrollHeight, view: window.innerHeight }));
  expect(sizes.doc).toBeLessThanOrEqual(sizes.view + 24);
  // The answer's end is reached by scrolling the main pane, not the page.
  const scroller = page.locator("[data-pane=main] .oaf-bench-scroll");
  expect(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
});
