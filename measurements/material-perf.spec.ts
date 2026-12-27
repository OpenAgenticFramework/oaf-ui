// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The cost of the floating layer's material (`--oaf-material-*`, src/ds/TOKENS.md "Shape, depth, layers"):
 * frame times while a long page scrolls under the floating Menu button, and while the workflow canvas pans and
 * zooms under the ribbons, the tools island and the bottom sheet's peek. Each run is measured twice, with the
 * material and with `backdrop-filter` turned off by a style override (the translucent tint stays), in turns, so
 * drift on the host falls on both alike. It records numbers rather than passing or failing on a machine's speed.
 *
 *   pnpm exec playwright test --config measurements/material.config.ts --project=webkit
 *
 * MEASURE_RUNS (5) runs per case, MEASURE_SECONDS (5) seconds each; MEASURE_OUT names the JSON file to write.
 * This is browser emulation on whatever host runs it: it says nothing exact about a phone's own GPU.
 */
import { writeFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";

const RUNS = Number(process.env.MEASURE_RUNS ?? 5);
const SECONDS = Number(process.env.MEASURE_SECONDS ?? 5);
const HARNESS = "/ds-gallery.html";
/** A frame that took two display intervals or more at 60 Hz: one at least was dropped. */
const LONG_FRAME_MS = 33.4;

const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
} as const;

const OFF = "*, *::before, *::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }";

type Sample = { frames: number[]; moves: number; material: number };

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

/** Starts a requestAnimationFrame loop that records every frame's time; `stop()` returns them. */
async function startFrames(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __framesOn: boolean; __moves: number };
    w.__frames = [];
    w.__framesOn = true;
    w.__moves = 0;
    // What moved: the canvas's transform or the scroller's offset, read once a frame, so a case that moved nothing shows.
    const viewport = document.querySelector<HTMLElement>(".react-flow__viewport");
    const scrollers = [document.scrollingElement as HTMLElement, ...document.querySelectorAll<HTMLElement>("main, [data-page], .oaf-shell-main")].filter(Boolean);
    const where = () => (viewport ? viewport.style.transform : String(scrollers.reduce((sum, el) => sum + el.scrollTop, 0)));
    let seen = where();
    let last = performance.now();
    const tick = (now: number) => {
      w.__frames.push(now - last);
      last = now;
      const at = where();
      if (at !== seen) w.__moves++;
      seen = at;
      if (w.__framesOn) requestAnimationFrame(tick);
    };
    requestAnimationFrame((now) => {
      last = now;
      requestAnimationFrame(tick);
    });
  });
}

async function stopFrames(page: Page): Promise<{ frames: number[]; moves: number }> {
  return page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __framesOn: boolean; __moves: number };
    w.__framesOn = false;
    return { frames: w.__frames, moves: w.__moves };
  });
}

/** How many visible elements draw a backdrop filter right now (0 with the override or the solid fallback). */
async function materialCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    let n = 0;
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const s = getComputedStyle(el) as CSSStyleDeclaration & { webkitBackdropFilter?: string };
      const filter = s.backdropFilter || s.webkitBackdropFilter || "none";
      if (filter !== "none" && s.visibility !== "hidden" && el.getClientRects().length > 0) n++;
    }
    return n;
  });
}

/** Scrolls the page's scroller down and back, a few pixels each frame, for `seconds`. */
async function scrollCase(page: Page, seconds: number): Promise<void> {
  await page.evaluate((ms) => {
    const candidates = [document.scrollingElement as HTMLElement, ...document.querySelectorAll<HTMLElement>("main, [data-page], .oaf-shell-main")];
    const scroller = candidates.filter(Boolean).sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight))[0];
    let dir = 1;
    const end = performance.now() + ms;
    return new Promise<void>((resolve) => {
      const step = () => {
        const max = scroller.scrollHeight - scroller.clientHeight;
        if (scroller.scrollTop >= max - 1) dir = -1;
        else if (scroller.scrollTop <= 0) dir = 1;
        scroller.scrollTop += dir * 12;
        if (performance.now() < end) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }, seconds * 1000);
}

/** Drags the canvas around in a loop and zooms it in and out with Ctrl + wheel, for `seconds`. */
async function canvasCase(page: Page, seconds: number): Promise<void> {
  const box = (await page.locator(".react-flow__pane").boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const r = Math.min(box.width, box.height) / 4;
  const end = Date.now() + seconds * 1000;
  let turn = 0;
  while (Date.now() < end) {
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 24; i++) {
      const a = (i / 24) * 2 * Math.PI;
      await page.mouse.move(cx + r * Math.sin(a), cy + r * (1 - Math.cos(a)) * 0.5);
    }
    await page.mouse.up();
    // Ctrl + wheel zooms the canvas. Mobile WebKit has no wheel in Playwright, so the event is dispatched, alike in
    // every browser and size.
    for (let i = 0; i < 6; i++) {
      await page.locator(".react-flow__pane").dispatchEvent("wheel", { deltaY: turn % 2 ? 60 : -60, ctrlKey: true, clientX: cx, clientY: cy, bubbles: true, cancelable: true });
      await page.waitForTimeout(16);
    }
    turn++;
  }
}

async function openScroll(page: Page) {
  await page.goto(`${HARNESS}?screens&workflow_trios=25&theme=light&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#main a[href*='/workflows/']").nth(20)).toBeVisible({ timeout: 30_000 });
}

async function openCanvas(page: Page) {
  await page.goto(`${HARNESS}?screens&workflows&long_run&theme=light&at=${encodeURIComponent("/workflows")}`);
  // The harness moves to `at` once it has loaded: wait for that page, so the next navigation does not race it.
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: 30_000 });
  await page.waitForFunction(() => "__oafLongRun" in window, undefined, { timeout: 30_000 });
  const { workflowId } = await page.evaluate(() => (window as unknown as { __oafLongRun: { workflowId: string } }).__oafLongRun);
  await page.goto(`${HARNESS}?screens&workflows&long_run&theme=light&at=${encodeURIComponent(`/workflows/${workflowId}`)}`);
  await expect(page.getByRole("heading", { level: 1, name: "Long run" })).toBeVisible({ timeout: 30_000 });
  // A phone opens the steps as a list: the canvas is one switch away.
  const asList = page.getByRole("switch", { name: "View as list" });
  if (await asList.isChecked()) await asList.setChecked(false);
  await expect(page.locator('.react-flow__node[data-id="start"]')).toBeVisible({ timeout: 30_000 });
}

async function measure(browser: Browser, size: keyof typeof SIZES, kind: "scroll" | "canvas", off: boolean): Promise<Sample> {
  const context = await browser.newContext({ ...SIZES[size], colorScheme: "light" });
  const page = await context.newPage();
  try {
    await (kind === "scroll" ? openScroll(page) : openCanvas(page));
    if (off) await page.addStyleTag({ content: OFF });
    await page.waitForTimeout(500);
    const material = await materialCount(page);
    await startFrames(page);
    await (kind === "scroll" ? scrollCase(page, SECONDS) : canvasCase(page, SECONDS));
    const { frames, moves } = await stopFrames(page);
    return { frames: frames.slice(5), moves, material };
  } finally {
    await context.close();
  }
}

test("material_frame_time", async ({ browser, browserName }) => {
  test.setTimeout(RUNS * 8 * (SECONDS + 20) * 1000);
  const out: Record<string, unknown>[] = [];
  for (const size of ["phone", "desktop"] as const)
    for (const kind of ["scroll", "canvas"] as const)
      for (let run = 1; run <= RUNS; run++)
        // In turns: on, then off, so a slow moment on the host falls on both.
        for (const off of [false, true]) {
          const s = await measure(browser, size, kind, off);
          const row = { browser: browserName, size, kind, material: off ? "off" : "on", run, elements_with_filter: s.material, frames_with_movement: s.moves, ...summarise(s.frames) };
          out.push(row);
          console.log(JSON.stringify(row));
        }
  writeFileSync(process.env.MEASURE_OUT ?? new URL(`../node_modules/.material-perf.${browserName}.json`, import.meta.url), JSON.stringify(out, null, 2) + "\n");
});
