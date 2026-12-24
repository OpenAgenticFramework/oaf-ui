// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run page's workbench (runs step 2): the run summary in the right panel while no step is chosen, the
 * log (a workflow run) or the events (an agent run) in the bottom panel, and the steps in the main pane. A
 * spec reaches each the way a person does: the summary by closing a chosen step, the log by its tab while
 * the bottom panel is narrow, and by unfolding the panel when it is folded.
 */
import { expect, type Locator, type Page } from "@playwright/test";

const SLOW = { timeout: 60_000 };

/** The run summary in the right panel; closes a chosen step first. Resolves to the summary. */
export async function openRunDetails(page: Page): Promise<Locator> {
  const back = page.getByTestId("step-back");
  if (await back.isVisible()) await back.click();
  const summary = page.getByTestId("run-summary");
  await expect(summary).toBeVisible(SLOW);
  return summary;
}

/** The bottom panel, unfolded. */
async function openDock(page: Page): Promise<Locator> {
  const dock = page.getByTestId("dock");
  await expect(dock).toBeVisible(SLOW);
  const fold = dock.getByTestId("dock-fold");
  if ((await fold.getAttribute("aria-expanded")) === "false") await fold.click();
  return dock;
}

/** Shows the bottom panel's part whose tab starts with `label`, when the panel is narrow enough for tabs. */
async function showPart(dock: Locator, label: RegExp): Promise<void> {
  const tab = dock.getByRole("tab", { name: label });
  if ((await tab.count()) > 0 && (await tab.first().getAttribute("aria-selected")) !== "true") await tab.first().click();
}

/** The run's log (a workflow run) or its events (an agent run), in the bottom panel; resolves to the list. */
export async function openTimeline(page: Page): Promise<Locator> {
  const dock = await openDock(page);
  await showPart(dock, /^(Logs|Registro)/);
  const list = dock.locator('[data-testid="workflow-timeline"], [data-testid="run-events"]');
  await expect(list).toBeVisible(SLOW);
  return list;
}

/** An agent run's trace steps in the main pane; resolves to their list. */
export async function openSteps(page: Page): Promise<Locator> {
  const steps = page.getByTestId("run-steps");
  await expect(steps).toBeVisible(SLOW);
  return steps;
}

/** Chooses a workflow step by its node id from the step timeline; resolves to the step's panel. */
export async function chooseStep(page: Page, node: string): Promise<Locator> {
  const dock = await openDock(page);
  await showPart(dock, /^(Timeline|Línea)/);
  await dock.locator(`[data-testid="timeline-row"][data-node="${node}"]`).click();
  const panel = page.getByTestId("node-run-panel");
  await expect(panel).toHaveAttribute("data-node", node);
  return panel;
}

/** Chooses the `n`th agent trace step whose words start with `name`; resolves to the step's panel. */
export async function chooseTraceStep(page: Page, name: string, n = 0): Promise<Locator> {
  const steps = await openSteps(page);
  const step = steps.locator("[data-trace-step]").filter({ hasText: new RegExp(`^${name}`) }).nth(n);
  await step.click();
  await expect(step).toHaveAttribute("aria-current", "true");
  return page.getByTestId("agent-step-panel");
}
