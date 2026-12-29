// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run page's workbench (runs step 2, wave 2 C4b): the right panel "This run" holds the run summary (or the chosen
 * step), and as its tabs the timeline and the log (a workflow run) or the events (an agent run); the steps are in the
 * main pane. A spec reaches each the way a person does: the summary by closing a chosen step, the rest by its tab.
 */
import { expect, type Locator, type Page } from "@playwright/test";

const SLOW = { timeout: 60_000 };

/** The run summary in the right panel; closes a chosen step first. Resolves to the summary. */
export async function openRunDetails(page: Page): Promise<Locator> {
  const back = page.getByTestId("step-back");
  if (await back.isVisible()) await back.click();
  await showTab(page, /^(Summary|Resumen)$/);
  const summary = page.getByTestId("run-summary");
  await expect(summary).toBeVisible(SLOW);
  return summary;
}

/** Shows the right panel's tab named `label`. */
export async function showTab(page: Page, label: RegExp): Promise<void> {
  const tab = page.getByTestId("run-panel-tabs").getByRole("tab", { name: label });
  await expect(tab).toBeVisible(SLOW);
  if ((await tab.getAttribute("aria-selected")) !== "true") await tab.click();
}

/** The run's log (a workflow run) or its events (an agent run), in the right panel's tab; resolves to the list. */
export async function openTimeline(page: Page): Promise<Locator> {
  await showTab(page, /^(Logs|Registro|Events|Eventos)/);
  const list = page.locator('[data-testid="workflow-timeline"], [data-testid="run-events"]');
  await expect(list).toBeVisible(SLOW);
  return list;
}

/** An agent run's trace steps in the main pane; resolves to their list. */
export async function openSteps(page: Page): Promise<Locator> {
  const steps = page.getByTestId("run-steps");
  await expect(steps).toBeVisible(SLOW);
  return steps;
}

/** Chooses a workflow step by its node id from the Timeline tab; resolves to the step's panel. */
export async function chooseStep(page: Page, node: string): Promise<Locator> {
  await showTab(page, /^(Timeline|Línea)/);
  await page.locator(`[data-testid="timeline-row"][data-node="${node}"]`).click();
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
