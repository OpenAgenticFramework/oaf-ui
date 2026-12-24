// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run header's Input and Result rows in a real browser (runs step 2b; the user's answers of 2026-12-24):
 * two rows below 1600 px of viewport and one line from 1600 px; the links compact (24 px) for a fine pointer and
 * 44 px tall for a coarse one, at any width; a link chooses its step in place.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { axe, failOnShapeRefusals, settled } from "./helpers";

// The harness fake refuses rows and events the API never sends; a test that met one fails (review #284 P2-B).
failOnShapeRefusals(test);

const HARNESS = "/ds-gallery.html";
type Ids = { live: string; past: string; summary: string; waiting: string; waitingAction: string; stepWait: string };

async function pastRun(page: Page): Promise<string> {
  await page.goto(`${HARNESS}?screens&workflow_run&at=${encodeURIComponent("/runs")}`);
  const ids = await page.waitForFunction(() => (window as unknown as { __oafWorkflowRuns?: Ids }).__oafWorkflowRuns);
  return ((await ids.jsonValue()) as Ids).past;
}

async function openRun(page: Page, runId: string) {
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent(`/runs/${runId}`)}`);
  await expect(page.getByTestId("run-io-result-link")).toBeVisible({ timeout: 15_000 });
}

const box = async (page: Page, id: string) => (await page.getByTestId(id).boundingBox())!;

for (const [width, oneLine] of [
  [1280, false],
  [1599, false],
  [1600, true],
  [1920, true],
] as const) {
  test(`at ${width} px the Input and Result are ${oneLine ? "on one line" : "two rows"}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openRun(page, await pastRun(page));
    const [input, result] = [await box(page, "run-io-input"), await box(page, "run-io-result")];
    if (oneLine) {
      expect(Math.abs(input.y - result.y)).toBeLessThanOrEqual(2);
      expect(result.x).toBeGreaterThanOrEqual(input.x + input.width);
    } else {
      expect(result.y).toBeGreaterThanOrEqual(input.y + input.height - 1);
      expect(Math.abs(input.x - result.x)).toBeLessThanOrEqual(1);
    }
    // Nothing spills out of the header.
    const header = (await page.locator("[data-page-header]").boundingBox())!;
    expect(result.x + result.width).toBeLessThanOrEqual(header.x + header.width + 1);
  });
}

async function linkHeights(browser: Browser, opts: { hasTouch: boolean; width: number }) {
  // A new context does not take the project's options: the harness address is given again.
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, hasTouch: opts.hasTouch, viewport: { width: opts.width, height: 900 } });
  const page = await context.newPage();
  await openRun(page, await pastRun(page));
  const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  const heights = [(await box(page, "run-io-input-link")).height, (await box(page, "run-io-result-link")).height];
  await context.close();
  return { coarse, heights };
}

test("the header links are 24 px for a fine pointer and 44 px for a coarse one, at any width", async ({ browser }) => {
  for (const width of [390, 1280]) {
    const fine = await linkHeights(browser, { hasTouch: false, width });
    expect(fine.coarse).toBe(false);
    for (const h of fine.heights) expect(Math.round(h), `fine at ${width}`).toBe(24);
    const touch = await linkHeights(browser, { hasTouch: true, width });
    expect(touch.coarse).toBe(true);
    for (const h of touch.heights) expect(Math.round(h), `coarse at ${width}`).toBeGreaterThanOrEqual(44);
  }
});

test("a header link chooses its step in place, on its Output, with focus on the step's heading; Back clears it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openRun(page, await pastRun(page));
  const link = page.getByRole("link", { name: "Input: open the step intake" });
  await expect(link).toHaveText("intake");
  await link.click();
  const panel = page.locator('[data-testid=node-run-panel][data-node="intake"]');
  await expect(panel.getByRole("heading", { level: 2, name: "intake" })).toBeFocused();
  await expect(panel.getByRole("tab", { name: "Output" })).toHaveAttribute("aria-selected", "true");
  await expect(link).toHaveAttribute("aria-current", "true");
  expect(new URL(page.url()).searchParams.get("step")).toBe("intake");
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId("run-side").getByRole("heading", { level: 2, name: "Run summary" })).toBeVisible();
  await settled(page);
  expect(await axe(page)).toEqual([]);
});

test("on a phone, the Answer link from a chosen step goes back to the run and on to the answer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${HARNESS}?screens&providers&agent_trace&at=${encodeURIComponent("/runs")}`);
  const ids = (await (await page.waitForFunction(() => (window as unknown as { __oafTraceRuns?: { parent: string } }).__oafTraceRuns)).jsonValue()) as { parent: string };
  await page.goto(`${HARNESS}?screens&providers&agent_trace&theme=light&at=${encodeURIComponent(`/runs/${ids.parent}`)}`);
  const answer = page.getByTestId("run-io-result-link");
  await expect(answer).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("run-io-input-link").click();
  await expect(page.getByTestId("agent-step-panel")).toBeVisible();
  // The chosen step is pushed in place of the main pane: the answer is out of sight.
  await expect(page.locator("#run-answer-heading")).toBeHidden();
  await answer.click();
  await expect(page.locator("#run-answer-heading")).toBeFocused();
  await expect(page.getByTestId("agent-step-panel")).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("step")).toBeNull();
});
