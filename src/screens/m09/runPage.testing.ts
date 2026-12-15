// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Test helpers for the run page (oaf-ui#116): its Details and full timeline are folded for a reader who is
 * not technical, so a test that reads them opens them first, as a person would.
 */
import { screen, within } from "@testing-library/react";

function open(details: Element): void {
  (details as HTMLDetailsElement).open = true;
}

/** Opens the run page's Details and the full timeline inside it; resolves to the Details element. */
export async function openRunDetails(): Promise<HTMLElement> {
  const details = await screen.findByTestId("run-details");
  open(details);
  for (const inner of details.querySelectorAll("details")) open(inner);
  return details;
}

/** The full timeline, opened: the list of every event, by its accessible name. */
export async function openTimeline(name = "Full timeline"): Promise<HTMLElement> {
  const details = await openRunDetails();
  return within(details).findByRole("list", { name });
}

/** Opens every step of the Steps list that folds its calls. */
export async function openSteps(): Promise<HTMLElement> {
  const steps = await screen.findByTestId("run-steps");
  for (const inner of steps.querySelectorAll("details")) open(inner);
  return steps;
}
