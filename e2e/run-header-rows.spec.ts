// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run header's Input and Result rows in a real browser (runs step 2b; the user's answers of 2026-12-24):
 * two rows below 960 px of viewport and one line from 960 px (wave 2 M1; it was 1600); a link chooses its step in
 * place. HIG first
 * (TOKENS.md "Sizes") replaced the 24 px links for a fine pointer: each link has a 44 px hit region at every
 * pointer, drawn compact (28) with a fine pointer from 600 px and 44 tall on touch or under 600 px.
 */
import { expect, test, type BrowserContext, type BrowserContextOptions, type Page } from "./fixtures";
import { axe, settled } from "./helpers";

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
  [800, false],
  [959, false],
  [960, true],
  [1280, true],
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

async function linkHeights(newContext: (options?: BrowserContextOptions) => Promise<BrowserContext>, opts: { hasTouch: boolean; width: number }) {
  // A new context does not take the project's options: the harness address is given again.
  const context = await newContext({ baseURL: test.info().project.use.baseURL, hasTouch: opts.hasTouch, viewport: { width: opts.width, height: 900 } });
  const page = await context.newPage();
  await openRun(page, await pastRun(page));
  const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  const heights = [(await box(page, "run-io-input-link")).height, (await box(page, "run-io-result-link")).height];
  const regions = await Promise.all(["run-io-input-link", "run-io-result-link"].map((id) => hitRegion(page, id)));
  await context.close();
  return { coarse, heights, regions };
}

/**
 * The link's hit region: the drawn box grown to the `hit-target` `::after`, and whether the pointer lands on the
 * link at its four corners (2 px inside).
 */
async function hitRegion(page: Page, id: string) {
  const link = page.getByTestId(id);
  await link.evaluate((el) => el.scrollIntoView({ block: "center" }));
  return link.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const after = getComputedStyle(el, "::after");
    const w = Math.max(r.width, parseFloat(after.width) || 0);
    const h = Math.max(r.height, parseFloat(after.height) || 0);
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const corners = [
      [cx - w / 2 + 2, cy - h / 2 + 2],
      [cx + w / 2 - 2, cy - h / 2 + 2],
      [cx - w / 2 + 2, cy + h / 2 - 2],
      [cx + w / 2 - 2, cy + h / 2 - 2],
    ].map(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return !!hit && (hit === el || el.contains(hit));
    });
    return { top: cy - h / 2 + window.scrollY, bottom: cy + h / 2 + window.scrollY, left: cx - w / 2, right: cx + w / 2, w, h, corners };
  });
}

test("the header links have a 44 px hit region at every pointer, drawn compact only for a fine pointer from 600 px", async ({ newContext }) => {
  // Four fresh contexts, each loading the run page: about 30 s on a slower CI runner, so the default is too tight.
  test.setTimeout(90_000);
  for (const width of [390, 1280]) {
    const fine = await linkHeights(newContext, { hasTouch: false, width });
    expect(fine.coarse).toBe(false);
    // 28 drawn from 600 px; under 600 px the compact size is drawn 44, as every compact control's.
    for (const h of fine.heights) expect(Math.round(h), `fine at ${width}`).toBe(width < 600 ? 44 : 28);
    const touch = await linkHeights(newContext, { hasTouch: true, width });
    expect(touch.coarse).toBe(true);
    for (const h of touch.heights) expect(Math.round(h), `coarse at ${width}`).toBeGreaterThanOrEqual(44);
    for (const { regions } of [fine, touch]) {
      for (const region of regions) {
        expect(Math.round(region.h)).toBeGreaterThanOrEqual(44);
        expect(Math.round(region.w)).toBeGreaterThanOrEqual(44);
        expect(region.corners, `corners at ${width}`).toEqual([true, true, true, true]);
      }
      // The rows sit `hit-gap-sm` apart: the Result link's region starts where the Input link's ends, or lower.
      const [input, result] = regions;
      const sideBySide = input.right <= result.left || result.right <= input.left;
      if (!sideBySide) expect(result.top, `rows at ${width}`).toBeGreaterThanOrEqual(input.bottom - 0.5);
    }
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
  await expect(page.getByTestId("run-side").getByRole("heading", { level: 2, name: "This run" })).toBeVisible();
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
