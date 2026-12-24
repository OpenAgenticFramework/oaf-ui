// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A code step that raised, on the run page (UX redesign): the failure banner says it in the catalogue's
 * words, never the traceback or the free message, and links "Show in timeline". The link opens Details and
 * the timeline inside it (no dialog, decision 20), scrolls to the step's failure row, marks the step's rows
 * and puts focus there; the full line the step logged stays in the timeline. `?code_step_failure` plants the
 * run (`window.__oafCodeStepRun`); the same view opens from another page through `?step=`.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, failOnShapeRefusals, inTheme, settled } from "./helpers";

// The harness fake refuses rows and events the API never sends; a test that met one fails (review #284 P2-B).
failOnShapeRefusals(test);

const HARNESS = "/ds-gallery.html";
type Planted = { runId: string; step: string };

async function planted(page: Page): Promise<Planted> {
  await page.goto(`${HARNESS}?screens&code_step_failure&at=${encodeURIComponent("/runs")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  return page.evaluate(() => (window as unknown as { __oafCodeStepRun: Planted }).__oafCodeStepRun);
}

async function openRun(page: Page, path: string, theme: "light" | "dark" = "light") {
  await page.goto(`${HARNESS}?screens&code_step_failure&theme=${theme}&at=${encodeURIComponent(path)}`);
  await inTheme(page, theme);
  await expect(page.getByTestId("run-failure")).toBeVisible({ timeout: 60_000 });
}

/** The rows of the step the link showed. */
const marked = (page: Page) => page.locator("[data-step][data-highlighted]");

async function expectShown(page: Page, step: string) {
  // The step is chosen beside the diagram and the bottom panel shows its log, with the step's rows marked.
  await expect(page.getByTestId("node-run-panel")).toBeVisible();
  const log = page.getByTestId("workflow-timeline");
  await expect(log).toBeVisible();
  const rows = marked(page);
  expect(await rows.count()).toBeGreaterThan(1);
  for (const row of await rows.all()) await expect(row).toHaveAttribute("data-step", step);
  // The step's failure row is on screen and has focus, and is the one current row; the traceback it logged
  // stays on the timeline.
  const failed = page.locator("[data-step][data-highlighted]", { hasText: "A step failed" }).last();
  await expect(failed).toHaveAttribute("aria-current", "true");
  await expect(page.locator("[data-step][aria-current='true']")).toHaveCount(1);
  await expect(failed).toBeInViewport();
  await expect(failed).toBeFocused();
  await expect(log).toContainText("KeyError: 'city'");
  // A page, not a dialog (decision 20).
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("the banner says it in words and Show in timeline opens that step in the timeline", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { runId, step } = await planted(page);
  await openRun(page, `/runs/${runId}`);
  const banner = page.getByTestId("run-failure");
  await expect(banner).toContainText("The code in this step raised an error.");
  // The event carries no structured exception type, so none is shown; the traceback and message never are.
  await expect(banner).not.toContainText("KeyError");
  await expect(banner).not.toContainText("Traceback");
  await expect(page.getByTestId("run-failure-exception")).toHaveCount(0);
  const link = banner.getByRole("link", { name: "Show in timeline" });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", `/runs/${runId}?step=${step}`);

  const address = page.url();
  await link.click();
  await expectShown(page, step);
  // It acted in place: the address only gained the chosen step, so browser Back closes it.
  const now = new URL(page.url());
  expect(now.pathname).toBe(new URL(address).pathname);
  expect(now.searchParams.get("step")).toBe(await page.getByTestId("node-run-panel").getAttribute("data-node"));
  await page.goBack();
  await expect(page.getByTestId("run-summary")).toBeVisible();
});

test("the same view opens from another page through the run's address with ?step=", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { runId, step } = await planted(page);
  await openRun(page, `/runs/${runId}?step=${step}`);
  await expectShown(page, step);
});

test("it reads in Spanish", async ({ page }) => {
  const { runId } = await planted(page);
  await page.goto(`${HARNESS}?screens&code_step_failure&lang=es&at=${encodeURIComponent(`/runs/${runId}`)}`);
  await expect(page.getByTestId("run-failure")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("run-failure").getByRole("link", { name: "Ver en la línea de tiempo" })).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`the marked rows pass axe (${theme})`, async ({ page }) => {
    const { runId, step } = await planted(page);
    await openRun(page, `/runs/${runId}?step=${step}`, theme);
    await expectShown(page, step);
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}

test("with reduced motion the step is shown the same way", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { runId, step } = await planted(page);
  await openRun(page, `/runs/${runId}`);
  await page.getByTestId("run-failure").getByRole("link", { name: "Show in timeline" }).click();
  await expectShown(page, step);
});
