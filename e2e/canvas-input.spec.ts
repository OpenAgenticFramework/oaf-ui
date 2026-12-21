// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * How the person moves the canvas, on the workflow page (`?long_run`: "Long run", six steps in a row, with a
 * live run that `advance()`s a step at a time):
 *
 * - The mouse wheel pans: the view's translation changes and its scale does not.
 * - Ctrl + wheel, Cmd + wheel and a trackpad pinch (a wheel with `ctrlKey`, no key held) zoom.
 * - A wheel pan, a pinch zoom and a click on a step are the person's moves: the canvas stops following the run.
 */
import { expect, test, type Page } from "@playwright/test";

const FIRST_PAINT_MS = 15_000;
const HARNESS = "/ds-gallery.html";
type LongRun = { workflowId: string; live: string };

async function planted(page: Page): Promise<LongRun> {
  await page.goto(`${HARNESS}?screens&workflows&long_run&theme=light&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.waitForFunction(() => "__oafLongRun" in window);
  return page.evaluate(() => (window as unknown as { __oafLongRun: LongRun }).__oafLongRun);
}

async function openAt(page: Page, path: string) {
  await page.goto(`${HARNESS}?screens&workflows&long_run&theme=light&at=${encodeURIComponent(path)}`);
  await expect(page.locator('.react-flow__node[data-id="start"]')).toBeVisible({ timeout: FIRST_PAINT_MS });
}

/** The view's scale and translation, from its transform. */
async function view(page: Page): Promise<{ k: number; x: number; y: number }> {
  const transform = await page.locator(".react-flow__viewport").evaluate((el) => getComputedStyle(el).transform);
  const m = /matrix\(([^,]+), [^,]+, [^,]+, [^,]+, ([^,]+), ([^)]+)\)/.exec(transform);
  return m ? { k: Number(m[1]), x: Number(m[2]), y: Number(m[3]) } : { k: 1, x: 0, y: 0 };
}

/** Waits until the view stops moving (two frames alike), then returns it. */
async function settled(page: Page) {
  let last = await view(page);
  await expect
    .poll(async () => {
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const now = await view(page);
      const same = now.k === last.k && now.x === last.x && now.y === last.y;
      last = now;
      return same;
    })
    .toBe(true);
  return last;
}

/** Puts the pointer over an empty part of the canvas, near its bottom. */
async function overPane(page: Page) {
  const box = (await page.locator(".react-flow__pane").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 40);
}

/** The steps whose box is wholly inside the canvas. */
async function stepsInView(page: Page): Promise<string[]> {
  return page.locator(".react-flow").evaluate((flow) => {
    const bounds = flow.getBoundingClientRect();
    return [...flow.querySelectorAll<HTMLElement>(".react-flow__node")]
      .filter((n) => {
        const r = n.getBoundingClientRect();
        return r.left >= bounds.left && r.right <= bounds.right && r.top >= bounds.top && r.bottom <= bounds.bottom;
      })
      .map((n) => n.dataset.id ?? "");
  });
}

const state = (page: Page, node: string) => page.locator(`.react-flow__node[data-id="${node}"] [data-node][data-state]`).getAttribute("data-state");
const advance = (page: Page) => page.evaluate(() => (window as unknown as { __oafLongRun: { advance(): void } }).__oafLongRun.advance());

/** Runs the live run to its end (its last step fails) and checks the view did not follow it there. */
async function runEndsWhereThePersonLeftIt(page: Page) {
  const before = await settled(page);
  for (let i = 0; i < 5; i += 1) await advance(page);
  await expect.poll(() => state(page, "notify"), { timeout: FIRST_PAINT_MS }).toBe("failed");
  // Longer than the glide (0.4 s): a view that follows would have moved by now.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 900)));
  expect(await view(page)).toEqual(before);
  expect(await stepsInView(page)).not.toContain("notify");
}

test.describe("at 1440", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the mouse wheel pans the canvas and keeps its zoom", async ({ page }) => {
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}`);
    const before = await settled(page);
    await overPane(page);
    await page.mouse.wheel(0, 200);
    await expect.poll(async () => (await view(page)).y).not.toBe(before.y);
    const down = await settled(page);
    expect(down.k).toBe(before.k);
    expect(down.y).toBeLessThan(before.y);
    // A sideways wheel pans sideways.
    await page.mouse.wheel(200, 0);
    await expect.poll(async () => (await view(page)).x).toBeLessThan(down.x);
    expect((await settled(page)).k).toBe(before.k);
  });

  test("Ctrl + wheel and Cmd + wheel zoom", async ({ page }) => {
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}`);
    const before = await settled(page);
    await overPane(page);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, 300);
    await page.keyboard.up("Control");
    await expect.poll(async () => (await view(page)).k).toBeLessThan(before.k);
    const out = await settled(page);
    await page.keyboard.down("Meta");
    await page.mouse.wheel(0, -300);
    await page.keyboard.up("Meta");
    await expect.poll(async () => (await view(page)).k).toBeGreaterThan(out.k);
  });

  test("a trackpad pinch (a wheel with ctrlKey, no key held) zooms", async ({ page }) => {
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}`);
    const before = await settled(page);
    await page.locator(".react-flow__pane").evaluate((pane) => {
      const r = pane.getBoundingClientRect();
      pane.dispatchEvent(new WheelEvent("wheel", { deltaY: 40, ctrlKey: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, cancelable: true }));
    });
    await expect.poll(async () => (await view(page)).k).toBeLessThan(before.k);
  });

  test("the zoom controls still zoom", async ({ page }) => {
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}`);
    const before = await settled(page);
    await page.getByRole("button", { name: "Zoom out" }).click();
    await expect.poll(async () => (await view(page)).k).toBeLessThan(before.k);
  });

  test("a wheel pan during a followed run stops following it", async ({ page }) => {
    // Two page loads and a live run to its end: more than the default 30 s on a busy CI runner.
    test.setTimeout(60_000);
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}?run=${long.live}`);
    await expect.poll(() => state(page, "start")).toBe("running");
    await settled(page);
    await overPane(page);
    await page.mouse.wheel(0, 60);
    await runEndsWhereThePersonLeftIt(page);
  });

  test("a pinch zoom during a followed run stops following it", async ({ page }) => {
    // Two page loads and a live run to its end: more than the default 30 s on a busy CI runner.
    test.setTimeout(60_000);
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}?run=${long.live}`);
    await expect.poll(() => state(page, "start")).toBe("running");
    const before = await settled(page);
    await page.locator(".react-flow__pane").evaluate((pane) => {
      const r = pane.getBoundingClientRect();
      pane.dispatchEvent(new WheelEvent("wheel", { deltaY: 40, ctrlKey: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, cancelable: true }));
    });
    await expect.poll(async () => (await view(page)).k).toBeLessThan(before.k);
    await runEndsWhereThePersonLeftIt(page);
  });

  test("a click on a step during a followed run stops following it", async ({ page }) => {
    // Two page loads and a live run to its end: more than the default 30 s on a busy CI runner.
    test.setTimeout(60_000);
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}?run=${long.live}`);
    await expect.poll(() => state(page, "start")).toBe("running");
    await settled(page);
    await page.locator('.react-flow__node[data-id="start"]').getByText("start", { exact: true }).click();
    await runEndsWhereThePersonLeftIt(page);
    await page.screenshot({ path: test.info().outputPath("click-stops-following-1440.png") });
  });
});
