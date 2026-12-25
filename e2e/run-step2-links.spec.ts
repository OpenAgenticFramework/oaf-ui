// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #280's items that need a real browser (runs step 2d): the header leaves no empty row on a phone when a
 * run has no actions.
 */
import { expect, test } from "@playwright/test";
import { failOnShapeRefusals } from "./helpers";

// The harness fake refuses rows and events the API never sends; a test that met one fails (review #284 P2-B).
failOnShapeRefusals(test);

const HARNESS = "/ds-gallery.html";

async function harnessRuns(page: import("@playwright/test").Page) {
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent("/runs")}`);
  const ids = await page.waitForFunction(() => (window as unknown as { __oafWorkflowRuns?: Record<string, string> }).__oafWorkflowRuns);
  return (await ids.jsonValue()) as Record<string, string>;
}

test("on a phone a run with no actions and no progress keeps no empty row under its title (review #280 P3-4)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // A real run with nothing to offer (review #283 P3): ended, triggered, of a workflow this person may not open.
  const { elsewhere } = await harnessRuns(page);
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent(`/runs/${elsewhere}`)}`);
  await page.locator('[data-testid=run-status][data-run-status="succeeded"]').waitFor({ timeout: 30_000 });
  await expect(page.getByTestId("run-meta")).toContainText("Workflow run");
  const actions = page.getByTestId("run-actions");
  await expect(actions).toBeEmpty();
  expect(await actions.evaluate((el) => getComputedStyle(el.parentElement!).display)).toBe("none");
});

test("an agent run started by a workflow step goes back to that step, focused, and the browser's Back returns", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { past, triageRun } = await harnessRuns(page);
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent(`/runs/${triageRun}`)}`);
  const back = page.getByRole("link", { name: "Back to step triage in Support intake" });
  await expect(back).toBeVisible({ timeout: 15_000 });
  // One place: the meta line does not say "Another run" as well.
  await expect(page.getByTestId("run-starter")).toHaveCount(0);
  await back.click();
  await expect(page).toHaveURL(new RegExp(`/runs/${past}\\?step=triage`));
  await expect(page.locator("#step-triage")).toBeFocused({ timeout: 15_000 });
  await page.goBack();
  await expect(page.getByRole("link", { name: "Back to step triage in Support intake" })).toBeVisible({ timeout: 15_000 });
});

test("a workflow agent step opens its agent run, and its Output reaches that run's answer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { past, triageRun } = await harnessRuns(page);
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent(`/runs/${past}?step=triage&io=output`)}`);
  const panel = page.getByTestId("node-run-panel");
  await expect(panel.getByRole("link", { name: "Open its agent run" })).toHaveAttribute("href", `/runs/${triageRun}`, { timeout: 15_000 });
  await panel.getByTestId("step-output-agent-answer").getByRole("link").click();
  await expect(page.locator("#run-answer-heading")).toBeFocused({ timeout: 15_000 });
  await expect(page.getByTestId("run-answer-step-output").getByRole("link")).toHaveAttribute("href", `/runs/${past}?step=triage&io=output`);
  await page.goBack();
  await expect(page.locator("#step-triage")).toBeVisible({ timeout: 15_000 });
});

test("a step whose items started two agent runs links each item's row in its Output, by keyboard, named by its item (runs step 2f)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { items, itemRun2 } = await harnessRuns(page);
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent(`/runs/${items}?step=triage&io=output`)}`);
  const panel = page.getByTestId("node-run-panel");
  await expect(panel).toBeVisible({ timeout: 15_000 });
  // Two linked items: no step-level link.
  await expect(panel.getByTestId("node-agent-run")).toHaveCount(0);
  await panel.getByRole("radio", { name: /^Item 2(?!\d)/ }).check();
  const output = panel.getByTestId("io-output");
  const link = output.getByRole("link", { name: "Open the agent run of item 2" });
  await expect(link).toBeVisible();
  await expect(output.getByTestId("io-item")).toContainText("Item 2");
  // Reached by keyboard and followed with Enter.
  await link.focus();
  await expect(link).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/runs/${itemRun2}`));
  await expect(page.getByRole("link", { name: "Back to step triage in Batch intake" })).toBeVisible({ timeout: 15_000 });
  // The third item names no agent run of its own: no link.
  await page.goBack();
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await panel.getByRole("radio", { name: /^Item 3(?!\d)/ }).check();
  await expect(panel.getByTestId("io-output").getByRole("link")).toHaveCount(0);
});
