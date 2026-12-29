// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Feedback states, wave C of the design system in a real browser (gallery over FakeApi):
 *
 * - a run on the canvas: the running step's activity sweep ring in its own shape, the step that waits for a
 *   person with the Needs you ring and "Needs you" on one line, the live edge in the activity tone;
 * - the same under reduced motion: nothing runs, the ring is a still dotted track, every edge keeps its
 *   still dashes with a chevron at its middle pointing the way;
 * - the toast's anatomy (no stripe on its start edge: TOKENS.md "No coloured borders");
 * - the loading label's spinner and its still twin of another shape;
 * - axe on each, in both themes, after the theme's colour transitions have finished (`finishTransitions`).
 *
 * `FEEDBACK_SHOTS` (a folder) saves the screenshots the report links.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const SHOTS = process.env.FEEDBACK_SHOTS;

async function runCanvas(page: Page, theme: "light" | "dark") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/ds-gallery.html?canvas=run&theme=${theme}`);
  await expect(page.getByRole("heading", { level: 1, name: /^Canvas/ })).toBeVisible();
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  await inTheme(page, theme);
}

const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);

/** The animations still running in the page, endless ones included; colour transitions are not motion. */
function running(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      document.getAnimations().filter((a) => {
        if (a instanceof CSSTransition && /color$/.test(a.transitionProperty)) return false;
        return a.playState === "running";
      }).length,
  );
}

/** How many lines the words in `selector` take (its text nodes only, not the icon beside them). */
function textLines(page: Page, selector: string): Promise<number> {
  return page.locator(selector).first().evaluate((el) => {
    const tops = new Set<number>();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      if (!text.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      for (const r of range.getClientRects()) if (r.width > 0) tops.add(Math.round(r.top));
    }
    return tops.size;
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`a run on the canvas: sweep ring, Needs you ring and words on one line, live edge in activity; axe (${theme})`, async ({ page }) => {
    await runCanvas(page, theme);
    // The running step: the sweep ring around its own outline.
    const sweep = node(page, "urgent").getByTestId("running-halo");
    await expect(sweep).toHaveAttribute("data-ring", "sweep");
    // The step that waits for a person: its ring and its words, on one line.
    const approve = node(page, "approve");
    await expect(approve.getByTestId("attention-ring")).toHaveCount(1);
    const pill = approve.locator("span[data-state=waiting_for_person]").first();
    await expect(pill).toHaveText("Needs you");
    expect(await textLines(page, `.react-flow__node[data-id="approve"] span[data-state=waiting_for_person]`)).toBe(1);
    // The edge into the running step is the live one, in the activity tone, and flows.
    const live = page.locator(".react-flow__edge.oaf-edge-running");
    await expect(live.first()).toBeAttached();
    const stroke = await live.first().locator(".react-flow__edge-path").evaluate((el) => getComputedStyle(el).stroke);
    const activity = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.className = "text-activity";
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    });
    expect(stroke).toBe(activity);
    // Not under reduced motion: no chevron is drawn, the flow is the cue.
    await expect(page.getByTestId("edge-mid")).toHaveCount(0);
    await settled(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/c-ds-canvas-run-${theme}.png` });
    expect(await axe(page)).toEqual([]);
  });

  test(`toast: no stripe on its start edge; axe with it open (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/ds-gallery.html?theme=${theme}`);
    await expect(page.getByRole("heading", { level: 1, name: "Design system" })).toBeVisible();
    await inTheme(page, theme);
    await page.getByRole("button", { name: "Show toast" }).click();
    const toast = page.locator(".oaf-toast").filter({ hasText: "Saved" });
    await expect(toast).toBeVisible();
    await expect(toast).toHaveAttribute("data-tone", "neutral");
    const stripe = await toast.evaluate((el) => getComputedStyle(el, "::before").content);
    expect(stripe).toBe("none");
    await settled(page);
    if (SHOTS) await toast.screenshot({ path: `${SHOTS}/c-ds-toast-${theme}.png` });
    expect(await axe(page)).toEqual([]);
  });
}

test("reduced motion on the run canvas: nothing runs, a still dotted ring, still dashes with a chevron mid-edge", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await runCanvas(page, "dark");
  await settled(page);
  expect(await running(page)).toBe(0);
  // The sweep's moving head is gone; its track stays, dotted.
  const sweep = node(page, "urgent").getByTestId("running-halo");
  await expect(sweep.locator(".oaf-shape__sweep-head")).toBeHidden();
  const dash = await sweep.locator(".oaf-shape__sweep-track").evaluate((el) => getComputedStyle(el).strokeDasharray);
  expect(dash).not.toBe("none");
  // Every edge keeps its dashes and gets one chevron at its middle.
  const edges = await page.locator(".react-flow__edge").count();
  expect(edges).toBeGreaterThan(0);
  const chevrons = page.getByTestId("edge-mid");
  await expect(chevrons).toHaveCount(edges);
  await expect(chevrons.first()).toBeVisible();
  const edgeDash = await page.locator(".react-flow__edge-path").first().evaluate((el) => getComputedStyle(el).strokeDasharray);
  expect(edgeDash).not.toBe("none");
  // Needs you is still told apart: its ring is there, still.
  await expect(node(page, "approve").getByTestId("attention-ring")).toHaveCount(1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/c-ds-canvas-run-reduced.png` });
  expect(await axe(page)).toEqual([]);
});

test("reduced motion: the loading label's spinner gives way to its still dashed twin", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/feedback-activity.html?theme=dark`);
  await expect(page.getByRole("heading", { name: "Feedback states: activity and status" })).toBeVisible();
  const label = page.locator("[data-section=loading] [data-loading-label]").first();
  await expect(label).toHaveText("Loading agents");
  await expect(label.locator("[data-spinner]")).toBeHidden();
  await expect(label.locator("[data-static-twin]")).toBeVisible();
  await settled(page);
  const inLabel = await label.evaluate((el) => document.getAnimations().filter((a) => a.playState === "running" && el.contains((a.effect as KeyframeEffect | null)?.target as Node)).length);
  expect(inLabel).toBe(0);
  if (SHOTS) await label.screenshot({ path: `${SHOTS}/c-ds-loading-label-reduced.png` });
});

test("with motion the loading label turns its spinner, and the twin stays hidden", async ({ page }) => {
  await page.goto(`/feedback-activity.html?theme=light`);
  const label = page.locator("[data-section=loading] [data-loading-label]").first();
  await expect(label).toHaveText("Loading agents");
  await expect(label.locator("[data-spinner]")).toBeVisible();
  await expect(label.locator("[data-static-twin]")).toBeHidden();
});
