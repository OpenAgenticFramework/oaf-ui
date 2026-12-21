// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The feedback motion of src/ds/feedback.css in a real browser: the loops run with motion, nothing runs under
 * `prefers-reduced-motion` and each loop shows its static twin of a different shape instead (TOKENS.md "Feedback
 * classes"); the activity and Needs you colours pass axe in both themes. The specimen is mounted on the gallery page,
 * which loads the app's stylesheet. Set FEEDBACK_SHOTS to a directory to save light, dark and reduced-motion shots.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme } from "./helpers";

const SPECIMEN = `
<section aria-label="Feedback specimen" id="fb-specimen" style="display:grid;gap:16px;padding:24px;max-width:640px;background:var(--oaf-color-bg-page);color:var(--oaf-color-fg)">
  <h2 style="margin:0">Feedback specimen</h2>
  <div class="fb-sweep-ring" data-testid="sweep" style="width:320px">
    <div style="padding:12px;display:flex;gap:8px;align-items:center">
      <svg class="fb-spin" data-testid="spin" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--oaf-color-activity)" stroke-width="2" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.2-8.6"/></svg>
      <span style="color:var(--oaf-color-activity);font-weight:500">Thinking<span class="fb-dots" data-testid="dots" aria-hidden="true"><span>.</span><span>.</span><span>.</span></span></span>
    </div>
  </div>
  <div role="progressbar" aria-label="Loading agents" class="fb-bar-indeterminate" data-testid="bar" style="width:320px"></div>
  <div class="fb-sheen" data-testid="sheen" aria-hidden="true" style="width:320px;height:12px;background:var(--oaf-activity-skeleton);border-radius:4px"></div>
  <p style="margin:0;display:flex;gap:16px;align-items:center">
    <span class="fb-ring-attention" data-testid="attention" style="display:inline-flex;padding:1px 8px;border-radius:999px;background:var(--oaf-run-status-waiting-fill);color:var(--oaf-run-status-waiting-on-fill);--fb-tone:var(--oaf-run-status-waiting-ring);font-weight:500">Needs you</span>
    <span class="fb-ring-once fb-enter" data-testid="once" style="display:inline-flex;padding:1px 8px;border-radius:999px;border:1px solid var(--oaf-color-success);background:var(--oaf-color-success-bg);color:var(--oaf-color-success);font-weight:500">
      <svg class="fb-draw" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path pathLength="1" d="M20 6 9 17l-5-5"/></svg>Done
    </span>
    <span style="display:inline-flex;padding:1px 8px;border-radius:999px;border:1px solid var(--oaf-run-status-queued-icon);background:var(--oaf-run-status-queued-bg);color:var(--oaf-run-status-queued-fg);font-weight:500">
      <svg class="fb-spin-slow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 22h14M5 2h14M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2"/></svg>Queued
    </span>
  </p>
  <div style="position:relative;padding:12px 16px 12px 19px;border:1px solid var(--oaf-color-offline-border);background:var(--oaf-color-offline-bg);border-radius:10px;overflow:hidden">
    <span aria-hidden="true" style="position:absolute;inset-block:0;inset-inline-start:0;width:var(--oaf-feedback-stripe-width);background:var(--oaf-color-offline)"></span>
    <strong>You're offline.</strong> Changes are kept here and sent when the connection is back.
  </div>
  <p style="margin:0;color:var(--oaf-field-error-color)">Enter a name.</p>
</section>`;

async function specimen(page: Page, theme: "light" | "dark") {
  await page.goto(`/ds-gallery.html?theme=${theme}`);
  await expect(page.getByRole("heading", { level: 1, name: "Design system" })).toBeVisible();
  await inTheme(page, theme);
  await page.evaluate((html) => document.body.insertAdjacentHTML("afterbegin", html), SPECIMEN);
  await expect(page.locator("#fb-specimen")).toBeVisible();
}

/** The animations of the specimen that are running now. */
const running = (page: Page) =>
  page.evaluate(
    () =>
      document
        .getAnimations()
        .filter((a) => a.playState === "running")
        .filter((a) => {
          const target = (a.effect as KeyframeEffect | null)?.target;
          return target instanceof Element && target.closest("#fb-specimen") !== null;
        }).length,
  );

const pseudo = (page: Page, testId: string, which: "::before" | "::after", prop: string) =>
  page.getByTestId(testId).evaluate((el, [w, p]) => getComputedStyle(el, w).getPropertyValue(p), [which, prop] as const);

async function shot(page: Page, name: string) {
  const dir = process.env.FEEDBACK_SHOTS;
  if (dir) await page.locator("#fb-specimen").screenshot({ path: `${dir}/ds-tokens-${name}.png`, animations: "allow" });
}

test("feedback_loops_run_with_motion", async ({ page }) => {
  await specimen(page, "light");
  expect(await running(page)).toBeGreaterThanOrEqual(6);
  await expect(page.getByTestId("spin")).toHaveCSS("animation-name", "fb-spin");
  expect(await pseudo(page, "sweep", "::before", "animation-name")).toBe("fb-sweep");
  expect(await pseudo(page, "attention", "::after", "animation-name")).toBe("fb-ring-loop");
  await expect(page.getByTestId("sweep")).toHaveCSS("border-top-style", "none");
});

test("needs_you_ring_stops_once_seen_and_keeps_a_quiet_ring", async ({ page }) => {
  await specimen(page, "light");
  const attention = page.getByTestId("attention");
  await attention.evaluate((el) => el.setAttribute("data-seen", ""));
  expect(await pseudo(page, "attention", "::after", "animation-name")).toBe("none");
  expect(await attention.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
});

test("under_reduced_motion_nothing_runs_and_every_loop_shows_its_static_twin", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await specimen(page, "dark");
  expect(await running(page)).toBe(0);
  // working ring: dashed, no sweep
  await expect(page.getByTestId("sweep")).toHaveCSS("border-top-style", "dashed");
  expect(await pseudo(page, "sweep", "::before", "display")).toBe("none");
  // dots: still and fully shown
  for (const dot of await page.getByTestId("dots").locator("span").all()) await expect(dot).toHaveCSS("opacity", "1");
  // loading bar and skeleton: static stripes
  expect(await pseudo(page, "bar", "::after", "background-image")).toContain("repeating-linear-gradient");
  expect(await pseudo(page, "bar", "::after", "width")).not.toBe("0px");
  expect(await pseudo(page, "sheen", "::after", "background-image")).toContain("repeating-linear-gradient");
  // Needs you: a thick static ring; the outcome that just arrived: a static ring too
  expect(await page.getByTestId("attention").evaluate((el) => getComputedStyle(el).boxShadow)).toMatch(/\d+px.*\d+px/);
  expect(await page.getByTestId("once").evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  // the check is drawn in full
  expect(await page.getByTestId("once").locator("path").evaluate((el) => getComputedStyle(el).strokeDashoffset)).toMatch(/^0(px)?$/);
  await shot(page, "reduced-dark");
});

for (const theme of ["light", "dark"] as const) {
  test(`feedback_colours_have_no_axe_violations_${theme}`, async ({ page }) => {
    await specimen(page, theme);
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await axe(page, "#fb-specimen")).toEqual([]);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForTimeout(1200);
    await shot(page, theme);
  });
}
