// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run page's folded parts (oaf-ui#116): Details and the full timeline inside it are closed for a reader
 * who is not technical, so a spec that reads them opens them the way a person does, by their summaries.
 */
import { expect, type Locator, type Page } from "@playwright/test";

async function openDisclosure(details: Locator): Promise<void> {
  await expect(details).toBeVisible({ timeout: 60_000 });
  if ((await details.getAttribute("open")) === null) await details.locator(":scope > summary").click();
  await expect(details).toHaveAttribute("open", "");
}

/** Opens Details; resolves to it. */
export async function openRunDetails(page: Page): Promise<Locator> {
  const details = page.getByTestId("run-details");
  await openDisclosure(details);
  return details;
}

/** Opens Details and the full timeline; resolves to the timeline's list. */
export async function openTimeline(page: Page, name = "Full timeline"): Promise<Locator> {
  await openRunDetails(page);
  await openDisclosure(page.getByTestId("run-timeline"));
  return page.getByRole("list", { name });
}

/** Opens every step of the Steps list that folds its model or tool calls. */
export async function openSteps(page: Page): Promise<void> {
  const steps = page.getByTestId("run-steps");
  await expect(steps).toBeVisible({ timeout: 60_000 });
  // Every folded step, found once: a `:not([open])` list would shrink under the loop as each opens.
  for (const step of await steps.locator("details").all()) {
    if ((await step.getAttribute("open")) === null) await step.locator(":scope > summary").click();
  }
}
