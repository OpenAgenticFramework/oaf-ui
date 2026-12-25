// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #279's open P2s that need a real browser (runs step 2c): what a pane holds stays inside the pane, and the
 * page never grows past the viewport on a wide screen.
 */
import { expect, test } from "@playwright/test";
import { failOnShapeRefusals } from "./helpers";

// The harness fake refuses rows and events the API never sends; a test that met one fails (review #284 P2-B).
failOnShapeRefusals(test);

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

// At 1280x800 the main pane is 630x280 under its head: a five-step chain ("Website to CSV", the review's run) fits it
// whole at 0.62 (runLayout.test.ts); this harness's six steps in three rows need 0.54, under the readable floor, so
// there they stay readable and scroll. At 1280x900 they fit, which this test holds in a browser. From 1440 px wide
// the drawing is never fitted (A10, m09-workflow-run.spec.ts:198): the next test holds that side of the boundary.
for (const motion of ["no-preference", "reduce"] as const) {
  test(`when the drawing fits its pane at a readable zoom it is shown whole: every step and the zoom controls in view (motion ${motion})`, async ({ page }) => {
    // The pane settles after the drawing first opens (the header's rows, the bottom panel): the fit follows it.
    await page.emulateMedia({ reducedMotion: motion });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent("/runs")}`);
    const ids = await page.waitForFunction(() => (window as unknown as { __oafWorkflowRuns?: { past: string } }).__oafWorkflowRuns);
    const { past } = (await ids.jsonValue()) as { past: string };
    await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent(`/runs/${past}`)}`);
    const nodes = page.getByTestId("run-canvas").locator(".react-flow__node");
    await expect(nodes).toHaveCount(6);
    // How far anything of the drawing reaches past the pane's bottom (0 when all of it is in view), once laid out.
    const overflow = () =>
      page.evaluate(() => {
        const pane = document.querySelector("[data-pane=main] .oaf-bench-scroll")!;
        const bottom = pane.getBoundingClientRect().bottom;
        const parts = [...document.querySelectorAll("[data-testid=run-canvas] .react-flow__node, .react-flow__controls")];
        const nodes = [...document.querySelectorAll("[data-testid=run-canvas] .react-flow__node")];
        return {
          past: Math.max(0, ...parts.map((el) => el.getBoundingClientRect().bottom - bottom)),
          scrolls: pane.scrollHeight > pane.clientHeight + 1,
          // Never under the 0.6 floor: a 224 px step is drawn 134 px wide or more (review #282 P3).
          floor: nodes.every((n) => n.getBoundingClientRect().width >= 0.6 * 224 - 1),
        };
      });
    await expect.poll(async () => JSON.stringify(await overflow()), { timeout: 5000 }).toMatch(/^\{"past":[0-2](\.\d+)?,"scrolls":false,"floor":true\}$/);
  });
}

test("from 1440 px wide the drawing is not fitted to its pane: its steps stay at 0.9 or more (A10) and it scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent("/runs")}`);
  const ids = await page.waitForFunction(() => (window as unknown as { __oafWorkflowRuns?: { past: string } }).__oafWorkflowRuns);
  const { past } = (await ids.jsonValue()) as { past: string };
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent(`/runs/${past}`)}`);
  const nodes = page.getByTestId("run-canvas").locator(".react-flow__node");
  await expect(nodes).toHaveCount(6);
  await expect
    .poll(async () => Math.min(...(await Promise.all((await nodes.all()).map(async (n) => (await n.boundingBox())!.width)))), { timeout: 5000 })
    .toBeGreaterThanOrEqual(0.9 * 224 - 1);
  expect(await page.locator("[data-pane=main] .oaf-bench-scroll").first().evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
});

test("at 1280x800, where the drawing no longer fits once its pane settles, it opens readable from its first step", async ({ page }) => {
  // The pane is 342 px tall for a moment (fitted), then 280 (not fitted): the drawing must not keep the old fit.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent("/runs")}`);
  const ids = await page.waitForFunction(() => (window as unknown as { __oafWorkflowRuns?: { past: string } }).__oafWorkflowRuns);
  const { past } = (await ids.jsonValue()) as { past: string };
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent(`/runs/${past}`)}`);
  await expect(page.getByTestId("run-canvas").locator(".react-flow__node")).toHaveCount(6);
  const first = () =>
    page.evaluate(() => {
      const pane = document.querySelector("[data-pane=main] .oaf-bench-scroll")!;
      const top = pane.getBoundingClientRect().top;
      const node = document.querySelector('[data-testid=run-canvas] .react-flow__node[data-id="intake"]')!.getBoundingClientRect();
      return JSON.stringify({ scrolled: pane.scrollTop > 0, inView: node.top >= top - 1 && node.bottom <= pane.getBoundingClientRect().bottom, readable: node.width >= 0.6 * 224 - 1 });
    });
  await page.waitForTimeout(1500);
  await expect.poll(first, { timeout: 5000 }).toBe(JSON.stringify({ scrolled: false, inView: true, readable: true }));
});

// Under 960 px a chosen step is pushed in place of the main pane, so the drawing is hidden while it is open and comes
// back (laid out again) after Back: focus waits for the node to be shown, then stays on it (review #282).
for (const width of [800, 390] as const) {
  test(`at ${width} px wide, after the browser's Back and the step's Back, focus lands on the step's node and stays`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent("/runs")}`);
    const ids = await page.waitForFunction(() => (window as unknown as { __oafWorkflowRuns?: { past: string } }).__oafWorkflowRuns);
    const { past } = (await ids.jsonValue()) as { past: string };
    await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent(`/runs/${past}`)}`);
    // A phone opens on the List: the person switches to the Drawing.
    if (width < 600) await page.getByRole("button", { name: "Drawing", exact: true }).click();
    const node = page.getByTestId("run-canvas").locator(".react-flow__node").first();
    await expect(node).toBeVisible();
    const id = await node.getAttribute("data-id");
    const focusedNode = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.closest(".react-flow__node")?.getAttribute("data-id") ?? null);
    for (const how of ["browser", "page"] as const) {
      await page.getByTestId("run-canvas").locator(`.react-flow__node[data-id="${id}"]`).click();
      await expect(page).toHaveURL(/step=/);
      if (how === "browser") await page.goBack();
      else await page.getByTestId("step-back").click();
      await expect(page).not.toHaveURL(/step=/);
      await expect.poll(focusedNode, { timeout: 3000 }).toBe(id);
      // Still there once the drawing has settled.
      await page.waitForTimeout(600);
      expect(await focusedNode()).toBe(id);
    }
  });
}

/** The harness's ended six-step run, opened at `width` x `height`. */
async function openSixSteps(page: import("@playwright/test").Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent("/runs")}`);
  const ids = await page.waitForFunction(() => (window as unknown as { __oafWorkflowRuns?: { past: string } }).__oafWorkflowRuns);
  const { past } = (await ids.jsonValue()) as { past: string };
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent(`/runs/${past}`)}`);
  await expect(page.getByTestId("run-canvas").locator(".react-flow__node")).toHaveCount(6);
}

for (const [width, height] of [[1280, 800], [1366, 768]] as const) {
  test(`at ${width}x${height}, a drawing that cannot fit at 0.6 keeps its zoom controls inside the visible pane (review #282 P2-1)`, async ({ page }) => {
    await openSixSteps(page, width, height);
    const inside = () =>
      page.evaluate(() => {
        const pane = document.querySelector("[data-pane=main] .oaf-bench-scroll")!.getBoundingClientRect();
        const controls = document.querySelector("[data-testid=run-canvas] .react-flow__controls")!.getBoundingClientRect();
        return controls.top >= pane.top - 1 && controls.bottom <= pane.bottom + 1 && controls.left >= pane.left - 1 && controls.right <= pane.right + 1;
      });
    const pane = page.locator("[data-pane=main] .oaf-bench-scroll").first();
    // The drawing does not fit at 0.6, so the pane scrolls: what the controls must stay inside (review #283 P3).
    await page.waitForTimeout(1500);
    expect(await pane.evaluate((el) => el.scrollHeight > el.clientHeight + 1)).toBe(true);
    await expect.poll(inside, { timeout: 5000 }).toBe(true);
    // Scrolled to its end, they are still in view.
    await pane.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect.poll(inside, { timeout: 5000 }).toBe(true);
  });
}

test("at 1439 px wide the drawing is still fitted whole (the boundary's other side from 1440, review #282 P3)", async ({ page }) => {
  await openSixSteps(page, 1439, 900);
  const fitted = () =>
    page.evaluate(() => {
      const pane = document.querySelector("[data-pane=main] .oaf-bench-scroll")!;
      const box = pane.getBoundingClientRect();
      const nodes = [...document.querySelectorAll("[data-testid=run-canvas] .react-flow__node")].map((n) => n.getBoundingClientRect());
      return JSON.stringify({
        scrolls: pane.scrollHeight > pane.clientHeight + 1,
        inside: nodes.every((n) => n.top >= box.top - 1 && n.bottom <= box.bottom + 2),
        floor: nodes.every((n) => n.width >= 0.6 * 224 - 1),
      });
    });
  await page.waitForTimeout(1500);
  await expect.poll(fitted, { timeout: 5000 }).toBe(JSON.stringify({ scrolls: false, inside: true, floor: true }));
});
