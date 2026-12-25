// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The activity and status primitives (feedback states, approved 2026-12-20) in a real browser, on
 * `feedback-activity.html`: they move with motion allowed, stand still with a static twin under
 * reduced motion, and pass axe in both themes.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, failOnShapeRefusals } from "./helpers";

// The harness fake refuses rows and events the API never sends; a test that met one fails (review #284 P2-B).
failOnShapeRefusals(test);

const SHOTS = process.env.FEEDBACK_SHOTS;

async function open(page: Page, theme: "light" | "dark") {
  await page.goto(`/feedback-activity.html?theme=${theme}`);
  await expect(page.getByRole("heading", { name: "Feedback states: activity and status" })).toBeVisible();
  // The loading samples show after their 300 ms.
  await expect(page.locator("[data-section=loading] [data-loading-label]").first()).toHaveText("Loading agents");
  await page.getByRole("button", { name: "Legend" }).click();
}

const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);

for (const theme of ["light", "dark"] as const) {
  test(`activity primitives move, in the activity tone, and pass axe (${theme})`, async ({ page }) => {
    await open(page, theme);
    const working = page.locator("[data-section=badges] [data-state=running]");
    await expect(working.locator("svg")).toHaveClass(/fb-spin/);
    // The activity tone is not the accent.
    const [tone, accent] = await working.evaluate((el) => {
      const probe = document.createElement("span");
      probe.className = "text-accent";
      document.body.append(probe);
      const pair = [getComputedStyle(el).color, getComputedStyle(probe).color];
      probe.remove();
      return pair;
    });
    expect(tone).not.toBe(accent);
    expect(await running(page)).toBeGreaterThan(0);
    // The region's bar lies over its top edge, out of the flow: the content does not move when it comes.
    // (The bar sits in the region's busy part, a `display: contents` wrapper: measured against the region.)
    const edge = await page.locator("[data-section=loading] [data-loading] [data-loading-bar]").first().evaluate((el) => {
      const region = el.closest("[data-loading]")!.getBoundingClientRect();
      return { position: getComputedStyle(el).position, top: el.getBoundingClientRect().top - region.top };
    });
    expect(edge).toEqual({ position: "absolute", top: 0 });
    const needsYou = page.locator("[data-section=badges] [data-state=waiting_for_person]");
    await expect(needsYou).toHaveClass(/fb-ring-attention/);
    // Pointer over it: seen at once, the loop stops.
    await needsYou.hover();
    await expect(needsYou).toHaveAttribute("data-seen", "");
    const bar = page.getByRole("progressbar", { name: "Migrating the copy" });
    await expect(bar).toHaveAttribute("aria-valuetext", "Step 3 of 4 · 62 %");
    // The fill is drawn, at its fraction of the track.
    await expect
      .poll(() =>
        bar.evaluate((el) => {
          const fill = el.querySelector("[data-progress-fill]")!.getBoundingClientRect();
          return fill.height > 0 ? Math.round((fill.width / el.getBoundingClientRect().width) * 100) : 0;
        }),
      )
      .toBe(62);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/ds-activity-${theme}.png`, fullPage: true });
    await page.getByRole("button", { name: "Next step" }).click();
    await expect(bar).toHaveAttribute("aria-valuenow", "100");
    await expect(page.locator("[data-section=progress] [role=status]")).toHaveText("Finished");
    await page.getByRole("button", { name: "Next step" }).click();
    await expect(bar).toHaveAttribute("aria-valuetext", "Step 1 of 4 · 12 %");
    expect(await axe(page)).toEqual([]);
  });

  test(`under reduced motion nothing runs and the static twins show (${theme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, theme);
    await page.getByRole("button", { name: "Replay arrivals" }).click();
    await expect.poll(() => running(page)).toBe(0);
    // Striped bar: a still twin that is not the moving one.
    const bar = page.locator("[data-section=loading] > [data-loading-bar]");
    const stripes = await bar.evaluate((el) => [getComputedStyle(el).backgroundImage, getComputedStyle(el, "::after").backgroundImage].join(" "));
    expect(stripes).toContain("repeating-linear-gradient");
    // Needs you keeps a static ring; an arrival keeps one too.
    for (const state of ["waiting_for_person", "done"]) {
      const ring = await page.locator(`[data-section=badges] [data-state=${state}]`).first().evaluate((el) => getComputedStyle(el).boxShadow);
      expect(ring).not.toBe("none");
    }
    // Still dots at full strength, the drawn icons whole.
    const dot = await page.locator("[data-thinking-dots] > span").nth(2).evaluate((el) => getComputedStyle(el).opacity);
    expect(dot).toBe("1");
    const drawn = await page.locator("[data-section=draw] svg path").first().evaluate((el) => getComputedStyle(el).strokeDashoffset);
    expect(["0", "0px"]).toContain(drawn);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/ds-activity-${theme}-reduced.png`, fullPage: true });
    expect(await axe(page)).toEqual([]);
  });
}
