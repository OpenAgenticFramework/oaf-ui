// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The feedback states on runs and workflows (approved 2026-12-20) in a real browser, over the gallery's
 * FakeApi (`?screens&workflow_run`): a moving workflow run says Step n of m and its working steps are in
 * the activity tone; a run at its approval wears the solid Needs you pill; under reduced motion nothing
 * runs and the still twins show; each passes axe in both themes. Screenshots go to FEEDBACK_SHOTS when set.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, AXE_SWEEP_BUDGET_MS, failOnShapeRefusals, inTheme, settled } from "./helpers";

// The harness fake refuses rows and events the API never sends; a test that met one fails (review #284 P2-B).
failOnShapeRefusals(test);

const HARNESS = "/ds-gallery.html";
const SHOTS = process.env.FEEDBACK_SHOTS;
type Ids = { live: string; past: string; summary: string; waiting: string; waitingAction: string; stepWait: string };

async function ids(page: Page): Promise<Ids> {
  await page.goto(`${HARNESS}?screens&workflow_run&at=${encodeURIComponent("/runs")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  return page.evaluate(() => (window as unknown as { __oafWorkflowRuns: Ids }).__oafWorkflowRuns);
}

async function openRun(page: Page, runId: string, theme: "light" | "dark") {
  await page.goto(`${HARNESS}?screens&workflow_run&theme=${theme}&at=${encodeURIComponent(`/runs/${runId}`)}`);
  await expect(page.getByRole("heading", { name: "Steps", exact: true })).toBeVisible();
  await inTheme(page, theme);
}

const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);

for (const theme of ["light", "dark"] as const) {
  test(`a moving workflow run says Step n of m, ends with the bar full, and passes axe (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await page.emulateMedia({ colorScheme: theme });
    const { live } = await ids(page);
    await openRun(page, live, theme);
    const bar = page.getByRole("progressbar", { name: "How far the run has got" });
    await expect(bar).toBeVisible({ timeout: 15_000 });
    await expect(bar).toHaveAttribute("aria-valuetext", /^Step \d of \d/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/runs-workflow-run-${theme}.png`, fullPage: true });
    // To the end: the bar is full and its status says the run ended.
    await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded", { timeout: 30_000 });
    await expect(bar).toHaveAttribute("aria-valuenow", "100");
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });

  test(`a run at its approval wears the solid Needs you pill, and passes axe (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await page.emulateMedia({ colorScheme: theme });
    const { waiting } = await ids(page);
    await openRun(page, waiting, theme);
    const status = page.getByTestId("run-status");
    await expect(status).toContainText("Needs you");
    const pill = status.locator('[data-state="waiting_for_person"]').first();
    await expect(pill).toHaveClass(/bg-needs-you/);
    await expect(pill.locator("svg")).toHaveCount(1);
    await settled(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/runs-needs-you-${theme}.png`, fullPage: true });
    expect(await axe(page)).toEqual([]);
  });
}

test("under reduced motion a moving run animates nothing and its still twins show", async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { live } = await ids(page);
  await openRun(page, live, "light");
  const bar = page.getByRole("progressbar", { name: "How far the run has got" });
  await expect(bar).toBeVisible({ timeout: 15_000 });
  // A working step's spinner stands still but stays: the twin of the turning one.
  const spinner = page.locator('[data-state="running"] svg').first();
  await expect(spinner).toBeVisible({ timeout: 15_000 });
  await expect(spinner).toHaveCSS("animation-name", "none");
  await expect.poll(() => running(page)).toBe(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/runs-reduced.png`, fullPage: true });
  // The approval pill keeps a still ring, not the looping one.
  const { waiting } = await ids(page);
  await openRun(page, waiting, "light");
  const pill = page.getByTestId("run-status").locator('[data-state="waiting_for_person"]').first();
  await expect(pill).toBeVisible();
  await expect.poll(() => running(page)).toBe(0);
  expect(await pill.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
});

test("the workflows list wears the empty look's tile when a search matches nothing, with Clear search", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent("/workflows")}`);
  const search = page.getByRole("searchbox");
  await expect(search).toBeVisible({ timeout: 15_000 });
  await search.fill("zzzz-nothing");
  await expect(page.getByTestId("no-match-status")).toHaveText(/zzzz-nothing/);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toHaveValue("");
  await settled(page);
  expect(await axe(page)).toEqual([]);
});
