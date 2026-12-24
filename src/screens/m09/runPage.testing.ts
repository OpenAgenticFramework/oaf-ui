// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Test helpers for the run page's workbench (runs step 2): the run summary in the right panel, the log or the events
 * in the bottom panel, and the steps in the main pane. A test reaches each as a person would: the summary is shown
 * while no step is chosen, the log is the bottom panel's "Logs" tab while it is narrow.
 */
import { fireEvent, screen, within } from "@testing-library/react";

/** The run summary in the right panel (its files, usage and the run's id); resolves to its region. */
export async function openRunDetails(): Promise<HTMLElement> {
  return screen.findByTestId("run-summary", {}, { timeout: 8000 });
}

/** The run's log (a workflow run) or its events (an agent run) in the bottom panel, as a list. */
export async function openTimeline(): Promise<HTMLElement> {
  const dock = await screen.findByTestId("dock", {}, { timeout: 8000 });
  const tab = within(dock).queryAllByRole("tab").find((el) => el.textContent?.startsWith("Logs") || el.textContent?.startsWith("Registro"));
  if (tab && tab.getAttribute("aria-selected") !== "true") {
    fireEvent.mouseDown(tab, { button: 0 });
    fireEvent.click(tab);
  }
  const list = await within(dock).findByTestId(/^(workflow-timeline|run-events)$/, {}, { timeout: 8000 });
  return list;
}

/** The trace's steps (an agent run) in the main pane. */
export async function openSteps(): Promise<HTMLElement> {
  return screen.findByTestId("run-steps");
}

/** Chooses a workflow step from the bottom panel's timeline; resolves to the step's panel. */
export async function chooseStep(name: string): Promise<HTMLElement> {
  const dock = await screen.findByTestId("dock", {}, { timeout: 8000 });
  const tab = within(dock).queryAllByRole("tab").find((el) => el.textContent?.startsWith("Timeline") || el.textContent?.startsWith("Línea"));
  if (tab && tab.getAttribute("aria-selected") !== "true") {
    fireEvent.mouseDown(tab, { button: 0 });
    fireEvent.click(tab);
  }
  const row = (await within(dock).findAllByTestId("timeline-row", {}, { timeout: 8000 })).find((el) => el.getAttribute("data-node") === name);
  if (!row) throw new Error(`no timeline row for ${name}`);
  fireEvent.click(row);
  return screen.findByTestId("node-run-panel", {}, { timeout: 8000 });
}
