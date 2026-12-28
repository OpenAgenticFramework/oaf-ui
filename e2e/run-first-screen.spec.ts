// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run page's first screen (wave 2 run-1, run-6, run-8, C4b; LAYOUT.md "The run page's workbench"), in a real
 * browser: a failed four-step run at 1440 x 900 shows its failure on one line, the workbench high on the page and
 * every step of the diagram; the right panel holds Summary, Timeline and Logs as tabs, with no bottom panel; F6 goes
 * header, Steps, right panel; on a phone the panes stack and the first step is in the first screen.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const NODES = ["manual", "published", "approval", "write_file"];

async function failedRun(page: Page, theme: "light" | "dark" = "light", query = "") {
  await page.goto(`${HARNESS}?screens&failed_run&at=${encodeURIComponent("/runs")}`);
  const id = (await (await page.waitForFunction(() => (window as unknown as { __oafFailedRun?: string }).__oafFailedRun)).jsonValue()) as string;
  await page.goto(`${HARNESS}?screens&failed_run&theme=${theme}&at=${encodeURIComponent(`/runs/${id}${query}`)}`);
  await expect(page.getByTestId("run-failure")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.react-flow__node[data-id="write_file"]')).toBeVisible({ timeout: 15_000 });
}

test("at 1440 x 900 the failure is one line, the workbench starts high and every step is in view", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await failedRun(page);
  const failure = (await page.getByTestId("run-failure").boundingBox())!;
  // One line: the 44 px controls and their padding, not the 153 px banner it was.
  expect(failure.height).toBeLessThanOrEqual(64);
  await expect(page.getByTestId("run-failure").getByRole("button", { name: "Details" })).toHaveAttribute("aria-expanded", "false");
  const bench = (await page.getByTestId("run-workbench").boundingBox())!;
  expect(bench.y).toBeLessThanOrEqual(260);
  for (const node of NODES) {
    const box = (await page.locator(`.react-flow__node[data-id="${node}"]`).boundingBox())!;
    expect(box.y + box.height, `${node} in the first screen`).toBeLessThanOrEqual(900);
  }
  // No bottom panel; the right panel's tabs, on Summary after a failure (the user's answer Q1).
  await expect(page.getByTestId("run-dock")).toHaveCount(0);
  const tabs = page.getByRole("tablist", { name: "This run" }).getByRole("tab");
  await expect(tabs).toHaveText(["Summary", "Timeline", /^Logs\s*\d+$/]);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  // run-6: the panel's instruction at the interface's size, not a 12 px caption.
  const hint = page.getByTestId("run-summary").getByText(/^Nothing selected/);
  expect(await hint.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
  // run-8: one Back arrow, then the path.
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs.getByRole("link")).toHaveText(["Runs", /Lead triage flow/]);
  await expect(page.getByTestId("run-back-definition")).toHaveAccessibleName("Workflow: Lead triage flow");
});

test("Details opens the failure's technical layer under the line", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await failedRun(page);
  const failure = page.getByTestId("run-failure");
  const details = failure.getByRole("button", { name: "Details" });
  await details.click();
  await expect(details).toHaveAttribute("aria-expanded", "true");
  await expect(failure.getByTestId("banner-technical")).toBeVisible();
  await expect(failure.getByTestId("banner-technical")).toContainText(/reference\s+run_/);
});

test("Timeline and Logs are tabs with their tools; a chosen step opens in the same panel and Back returns to its tab", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await failedRun(page);
  await page.getByRole("tab", { name: "Timeline" }).click();
  const timeline = page.getByTestId("run-panel-timeline");
  await expect(timeline.getByTestId("timeline-only")).toBeDisabled();
  await expect(timeline.getByTestId("timeline-download")).toBeVisible();
  await timeline.locator('[data-testid="timeline-row"][data-node="published"]').click();
  const panel = page.locator('[data-testid=node-run-panel][data-node="published"]');
  await expect(panel.getByRole("heading", { level: 2, name: "published" })).toBeFocused();
  await expect(panel.getByRole("tab", { name: "Step" })).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByTestId("step-place")).toContainText("Step 2 of 4");
  // Never a modal (decision 20), and the step stays marked on the diagram.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator('.react-flow__node[data-id="published"]')).toHaveAttribute("aria-current", "true");
  await page.getByRole("tab", { name: /^Logs/ }).click();
  await expect(page.getByTestId("run-panel-logs").getByTestId("logs-wrap")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tab", { name: "Timeline" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-testid="timeline-row"][data-node="published"]')).toBeFocused();
});

test("F6 moves from the header to Steps to the right panel, and around", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await failedRun(page);
  await page.getByTestId("run-heading").focus();
  await page.keyboard.press("F6");
  await expect(page.getByRole("heading", { level: 2, name: "Steps" })).toBeFocused();
  await page.keyboard.press("F6");
  await expect(page.getByRole("heading", { level: 2, name: "This run" })).toBeFocused();
  await page.keyboard.press("F6");
  await expect(page.getByTestId("run-heading")).toBeFocused();
  await page.keyboard.press("Shift+F6");
  await expect(page.getByRole("heading", { level: 2, name: "This run" })).toBeFocused();
});

test("on a phone the panes stack, the drawing opens stacked and the first step is in the first screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await failedRun(page);
  await expect(page.getByRole("button", { name: "Drawing", exact: true })).toHaveAttribute("aria-pressed", "true");
  const first = (await page.locator('.react-flow__node[data-id="manual"]').boundingBox())!;
  expect(first.y + first.height).toBeLessThanOrEqual(844);
  // Stacked: each step below the one before.
  const second = (await page.locator('.react-flow__node[data-id="published"]').boundingBox())!;
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height - 1);
  // The right panel under the diagram, with the same tabs.
  const main = (await page.getByTestId("run-workbench").locator('[data-pane="main"]').boundingBox())!;
  const side = (await page.getByTestId("run-side").boundingBox())!;
  expect(side.y).toBeGreaterThanOrEqual(main.y + main.height - 1);
  await expect(page.getByRole("tablist", { name: "This run" }).getByRole("tab")).toHaveCount(3);
  // Open on the canvas is in More (...).
  await expect(page.getByTestId("run-open-diagram")).toBeHidden();
  await page.getByTestId("run-more").click();
  await expect(page.getByRole("menuitem", { name: "Open on the canvas" })).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`axe: the failed run's first screen, a chosen step and the Logs tab, ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await failedRun(page, theme);
    await settled(page);
    expect(await axe(page)).toEqual([]);
    await page.getByTestId("run-failure").getByRole("button", { name: "Details" }).click();
    await page.locator('.react-flow__node[data-id="published"]').click();
    await expect(page.getByTestId("node-run-panel")).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
    await page.getByRole("tab", { name: /^Logs/ }).click();
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}
