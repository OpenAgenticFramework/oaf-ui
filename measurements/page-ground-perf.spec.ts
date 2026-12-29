// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The cost of the page ground (the dot grid on the root's background, src/ds/TOKENS.md "Page ground"): frame times
 * while a long page scrolls, with the grid and with it removed by a style override, in turns, so drift on the host
 * falls on both alike. The method is material-perf.spec.ts's: the page scrolls 12 px a frame down and back for
 * MEASURE_SECONDS (5) after a 1 s warm-up, MEASURE_RUNS (5) runs per case, frame times from requestAnimationFrame
 * with the first 5 dropped, a long frame is 33.4 ms or more. It records numbers rather than passing or failing on a
 * machine's speed.
 *
 *   pnpm exec playwright test --config measurements/page-ground.config.ts --project=webkit
 *
 * MEASURE_OUT names the JSON file to write. Browser emulation on whatever host runs it: it says nothing exact about
 * a phone's own GPU.
 */
import { writeFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";

const RUNS = Number(process.env.MEASURE_RUNS ?? 5);
const SECONDS = Number(process.env.MEASURE_SECONDS ?? 5);
const WARM_UP_MS = 1000;
const HARNESS = "/ds-gallery.html";
/** A frame that took two display intervals or more at 60 Hz: one at least was dropped. */
const LONG_FRAME_MS = 33.4;

const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;

/** The cases: the long workflows list (25 cards) in both themes on a phone, and in light on a desktop. */
const CASES = [
  { size: "phone", theme: "light" },
  { size: "phone", theme: "dark" },
  { size: "desktop", theme: "light" },
] as const;

const OFF = "html { background-image: none !important; }";

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

function summarise(frames: number[]) {
  const sorted = [...frames].sort((a, b) => a - b);
  return {
    frames: sorted.length,
    p50: +percentile(sorted, 50).toFixed(2),
    p90: +percentile(sorted, 90).toFixed(2),
    p99: +percentile(sorted, 99).toFixed(2),
    long: sorted.filter((f) => f >= LONG_FRAME_MS).length,
  };
}

/** Scrolls the document down and back 12 px a frame for `ms`, recording every frame's time and how many moved it. */
async function scrollAndRecord(page: Page, ms: number): Promise<{ frames: number[]; moves: number }> {
  return page.evaluate((duration) => {
    const scroller = document.scrollingElement as HTMLElement;
    const frames: number[] = [];
    let moves = 0;
    let dir = 1;
    let seen = scroller.scrollTop;
    return new Promise<{ frames: number[]; moves: number }>((resolve) => {
      let last = 0;
      let end = 0;
      const step = (now: number) => {
        if (last) frames.push(now - last);
        else end = now + duration;
        last = now;
        if (scroller.scrollTop !== seen) moves++;
        seen = scroller.scrollTop;
        const max = scroller.scrollHeight - scroller.clientHeight;
        if (scroller.scrollTop >= max - 1) dir = -1;
        else if (scroller.scrollTop <= 0) dir = 1;
        scroller.scrollTop += dir * 12;
        if (now < end) requestAnimationFrame(step);
        else resolve({ frames, moves });
      };
      requestAnimationFrame(step);
    });
  }, ms);
}

async function open(page: Page, theme: string) {
  await page.goto(`${HARNESS}?screens&workflow_trios=25&theme=${theme}&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#main a[href*='/workflows/']").nth(20)).toBeVisible({ timeout: 30_000 });
}

async function measure(browser: Browser, size: keyof typeof SIZES, theme: "light" | "dark", off: boolean) {
  const context = await browser.newContext({ ...SIZES[size], colorScheme: theme });
  const page = await context.newPage();
  try {
    await open(page, theme);
    if (off) await page.addStyleTag({ content: OFF });
    const grid = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundImage !== "none");
    await scrollAndRecord(page, WARM_UP_MS);
    await page.evaluate(() => (document.scrollingElement as HTMLElement).scrollTo(0, 0));
    const { frames, moves } = await scrollAndRecord(page, SECONDS * 1000);
    return { grid, moves, stats: summarise(frames.slice(5)) };
  } finally {
    await context.close();
  }
}

test("page_ground_frame_time", async ({ browser, browserName }) => {
  test.setTimeout(RUNS * CASES.length * 2 * (SECONDS + 25) * 1000);
  const out: Record<string, unknown>[] = [];
  for (const { size, theme } of CASES)
    for (let run = 1; run <= RUNS; run++)
      // In turns: on, then off, so a slow moment on the host falls on both.
      for (const off of [false, true]) {
        const s = await measure(browser, size, theme, off);
        const row = { browser: browserName, size, theme, page: "workflows", dots: off ? "off" : "on", run, grid_drawn: s.grid, frames_with_movement: s.moves, ...s.stats };
        out.push(row);
        console.log(JSON.stringify(row));
      }
  writeFileSync(process.env.MEASURE_OUT ?? new URL(`../node_modules/.page-ground-perf.${browserName}.json`, import.meta.url), JSON.stringify(out, null, 2) + "\n");
});
