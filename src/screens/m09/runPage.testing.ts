// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Test helpers for the run page's workbench (runs step 2, wave 2 C4b): the run summary, the timeline, the log or the
 * events are tabs of the right panel ("This run"), and the steps are in the main pane. A test reaches each as a
 * person would: by the panel's tab.
 */
import { act, fireEvent, screen, within } from "@testing-library/react";

/** Shows the right panel's tab whose words start with one of `starts`; resolves to its panel. */
export async function openPanelTab(...starts: string[]): Promise<HTMLElement> {
  const tabs = await screen.findByTestId("run-panel-tabs", {}, { timeout: 8000 });
  const tab = within(tabs)
    .getAllByRole("tab")
    .find((el) => starts.some((s) => el.textContent?.startsWith(s)));
  if (!tab) throw new Error(`no tab ${starts.join(" / ")}`);
  if (tab.getAttribute("aria-selected") !== "true") {
    fireEvent.mouseDown(tab, { button: 0 });
    fireEvent.click(tab);
  }
  return document.getElementById(tab.getAttribute("aria-controls")!)!;
}

/** The run summary in the right panel (its files, usage and the run's id); resolves to its region. */
export async function openRunDetails(): Promise<HTMLElement> {
  return screen.findByTestId("run-summary", {}, { timeout: 8000 });
}

/** The run's log (a workflow run) or its events (an agent run), in the right panel's tab, as a list. */
export async function openTimeline(): Promise<HTMLElement> {
  const panel = await openPanelTab("Logs", "Registro", "Events", "Eventos");
  return within(panel).findByTestId(/^(workflow-timeline|run-events)$/, {}, { timeout: 8000 });
}

/** The trace's steps (an agent run) in the main pane. */
export async function openSteps(): Promise<HTMLElement> {
  return screen.findByTestId("run-steps");
}

/** Chooses a workflow step from the right panel's Timeline tab; resolves to the step's panel. */
export async function chooseStep(name: string): Promise<HTMLElement> {
  const panel = await openPanelTab("Timeline", "Línea");
  const row = (await within(panel).findAllByTestId("timeline-row", {}, { timeout: 8000 })).find((el) => el.getAttribute("data-node") === name);
  if (!row) throw new Error(`no timeline row for ${name}`);
  // A click moves focus to the row first, as in a browser.
  act(() => row.focus());
  fireEvent.click(row);
  return screen.findByTestId("node-run-panel", {}, { timeout: 8000 });
}
