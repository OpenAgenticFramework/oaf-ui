// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A run on a long workflow brings the step that needs attention into view: on the workflow page with a run
 * drawn (`?run=`) and on the run page. `?long_run` plants "Long run" (six steps in a row, wider than the
 * canvas at 1440) with a run that failed at its last step and a live one that `advance()`s a step at a time.
 *
 * - Opening on the failed run shows the failed step at the reading size, however far along the flow it is.
 * - A live run follows its step as it changes, gliding (and jumping under reduced motion).
 * - Once the person pans, the canvas leaves the view alone, for that run: a pan made while editing, before
 *   any run is shown, does not count for the run on the Run tab.
 * - Keyboard focus is never moved.
 */
import { expect, test, type Page } from "@playwright/test";

const FIRST_PAINT_MS = 15_000;
const HARNESS = "/ds-gallery.html";
type LongRun = { workflowId: string; failed: string; live: string; waiting: string };

async function planted(page: Page): Promise<LongRun> {
  await page.goto(`${HARNESS}?screens&workflows&long_run&theme=light&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.waitForFunction(() => "__oafLongRun" in window);
  return page.evaluate(() => (window as unknown as { __oafLongRun: LongRun }).__oafLongRun);
}

async function openAt(page: Page, path: string, ready: string) {
  await page.goto(`${HARNESS}?screens&workflows&long_run&theme=light&at=${encodeURIComponent(path)}`);
  await expect(page.locator(`.react-flow__node[data-id="${ready}"]`)).toBeVisible({ timeout: FIRST_PAINT_MS });
}

async function zoom(page: Page): Promise<number> {
  const transform = await page.locator(".react-flow__viewport").evaluate((el) => getComputedStyle(el).transform);
  const m = /matrix\(([^,]+),/.exec(transform);
  return m ? Number(m[1]) : 1;
}

/** The steps whose box is wholly inside the canvas. */
async function stepsInView(page: Page): Promise<string[]> {
  return page.locator(".react-flow").evaluate((flow) => {
    const view = flow.getBoundingClientRect();
    return [...flow.querySelectorAll<HTMLElement>(".react-flow__node")]
      .filter((n) => {
        const r = n.getBoundingClientRect();
        return r.left >= view.left && r.right <= view.right && r.top >= view.top && r.bottom <= view.bottom;
      })
      .map((n) => n.dataset.id ?? "");
  });
}

const state = (page: Page, node: string) => page.locator(`.react-flow__node[data-id="${node}"] [data-node][data-state]`).getAttribute("data-state");
const advanceStarted = (page: Page) => page.evaluate(() => (window as unknown as { __oafLongRun: { advanceStarted(): void } }).__oafLongRun.advanceStarted());
const advance = (page: Page) => page.evaluate(() => (window as unknown as { __oafLongRun: { advance(): void } }).__oafLongRun.advance());

/** The canvas's pan, from its viewport's transform. */
async function pan(page: Page): Promise<string> {
  return page.locator(".react-flow__viewport").evaluate((el) => getComputedStyle(el).transform);
}

test.describe("at 1440", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a run waiting on a person opens with the step that waits in view", async ({ page }) => {
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}?run=${long.waiting}`, "start");
    await expect.poll(() => state(page, "notify"), { timeout: FIRST_PAINT_MS }).toBe("waiting_for_person");
    await expect.poll(() => stepsInView(page)).toContain("notify");
    // The view may still be moving to the step: wait for it to reach the reading size.
    await expect.poll(() => zoom(page)).toBeGreaterThanOrEqual(0.9);
    expect(await zoom(page)).toBeLessThanOrEqual(1);
  });

  test("a failed run opens on the workflow page with its failed step in view, at the reading size", async ({ page }) => {
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}?run=${long.failed}`, "start");
    await expect.poll(() => state(page, "notify")).toBe("failed");
    await expect.poll(() => stepsInView(page)).toContain("notify");
    expect(await zoom(page)).toBeGreaterThanOrEqual(0.9);
    expect(await zoom(page)).toBeLessThanOrEqual(1);
    // The flow still animates from each step to the next.
    await expect(page.locator(".react-flow__edge.oaf-edge-flow")).toHaveCount(5);
    await page.screenshot({ path: test.info().outputPath("failed-1440.png") });
  });

  test("the run page's canvas shows the failed step too", async ({ page }) => {
    const long = await planted(page);
    await page.goto(`${HARNESS}?screens&workflows&long_run&theme=light&at=${encodeURIComponent(`/runs/${long.failed}`)}`);
    await expect(page.getByTestId("run-canvas").locator('.react-flow__node[data-id="notify"]')).toBeAttached({ timeout: FIRST_PAINT_MS });
    await expect.poll(() => stepsInView(page)).toContain("notify");
    await page.screenshot({ path: test.info().outputPath("run-page-1440.png") });
  });

  test("a live run is followed to its next step, and keyboard focus stays where it was", async ({ page }) => {
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}?run=${long.live}`, "start");
    await expect.poll(() => state(page, "start")).toBe("running");
    expect(await stepsInView(page)).toContain("start");

    const picker = page.getByRole("combobox", { name: /^Run on the canvas/ });
    await picker.focus();
    for (let i = 0; i < 5; i += 1) {
      await advance(page);
      await expect.poll(() => state(page, ["clean", "enrich", "score", "route", "notify"][i]), { timeout: FIRST_PAINT_MS }).not.toBe("waiting");
    }
    await expect.poll(() => state(page, "notify")).toBe("failed");
    await expect.poll(() => stepsInView(page), { timeout: FIRST_PAINT_MS }).toContain("notify");
    await expect(picker).toBeFocused();
  });

  test("under reduced motion the view jumps to the step at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}?run=${long.live}`, "start");
    await expect.poll(() => state(page, "start")).toBe("running");
    const before = await pan(page);
    for (let i = 0; i < 5; i += 1) await advance(page);
    await expect.poll(() => state(page, "notify"), { timeout: FIRST_PAINT_MS }).toBe("failed");
    await expect.poll(() => pan(page)).not.toBe(before);
    // Frames, not time: with a glide the view would still be on its way a moment after the move began.
    const settled = await pan(page);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await pan(page)).toBe(settled);
    await expect.poll(() => stepsInView(page)).toContain("notify");
  });

  test("once the person pans, the canvas leaves the view alone", async ({ page }) => {
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}?run=${long.live}`, "start");
    await expect.poll(() => state(page, "start")).toBe("running");
    // Drag the canvas a little: the person's move.
    const view = (await page.locator(".react-flow__pane").boundingBox())!;
    await page.mouse.move(view.x + view.width / 2, view.y + view.height - 40);
    await page.mouse.down();
    await page.mouse.move(view.x + view.width / 2 + 30, view.y + view.height - 40, { steps: 5 });
    await page.mouse.up();
    const before = await pan(page);
    for (let i = 0; i < 5; i += 1) await advance(page);
    await expect.poll(() => state(page, "notify"), { timeout: FIRST_PAINT_MS }).toBe("failed");
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 900)));
    expect(await pan(page)).toBe(before);
    expect(await stepsInView(page)).not.toContain("notify");
  });

  test("a pan made while editing does not stop the Run tab from following its run", async ({ page }) => {
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}`, "start");
    await page.getByRole("tab", { name: "Edit", exact: true }).click();
    await expect(page.getByRole("tab", { name: "Edit", exact: true })).toHaveAttribute("aria-selected", "true");
    // Pan while editing: no run is drawn, so this is no run's.
    const view = (await page.locator(".react-flow__pane").boundingBox())!;
    await page.mouse.move(view.x + view.width / 2, view.y + view.height - 40);
    await page.mouse.down();
    await page.mouse.move(view.x + view.width / 2 + 30, view.y + view.height - 40, { steps: 5 });
    await page.mouse.up();
    await page.getByRole("tab", { name: "Run", exact: true }).click();
    // A run started from the Run tab is drawn on this same canvas.
    await page.getByTestId("run-form").getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.getByTestId("live-run")).toBeVisible();
    await expect.poll(() => state(page, "start"), { timeout: FIRST_PAINT_MS }).toBe("running");
    for (let i = 0; i < 5; i += 1) await advanceStarted(page);
    await expect.poll(() => state(page, "notify"), { timeout: FIRST_PAINT_MS }).toBe("failed");
    await expect.poll(() => stepsInView(page), { timeout: FIRST_PAINT_MS }).toContain("notify");
  });
});

test.describe("at a tablet's width", () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test("a failed run opens with its failed step in view", async ({ page }) => {
    const long = await planted(page);
    await openAt(page, `/workflows/${long.workflowId}?run=${long.failed}`, "start");
    await expect.poll(() => state(page, "notify")).toBe("failed");
    await expect.poll(() => stepsInView(page)).toContain("notify");
    await page.screenshot({ path: test.info().outputPath("failed-768.png") });
  });
});
