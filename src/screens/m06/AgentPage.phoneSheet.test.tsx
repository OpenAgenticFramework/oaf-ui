// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The phone's sheet and the message box** (oaf-ui#141, real-login pass A4), over `FakeApi`: an address
 * naming the tab (`?tab=chat`, as the builder's "Try it" does) opens the sheet on that tab; without it the
 * sheet starts as its peek. The composer sits in its dock, which keeps it at the bottom of the panel's view.
 * A run in the address (`?run=`, the run page's "Show on the diagram") leaves the sheet at its peek, Runs
 * chosen, so the diagram (its list view on a phone) shows the run.
 */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { MOBILE_QUERY } from "../../ds/components/layoutShared";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE } from "./agentPageTest";

const FAST = { pollMs: 5, ...AUTOSAVE };

beforeEach(() => {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query === MOBILE_QUERY,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.pushState(null, "", "/");
});

const expand = () => screen.getByRole("button", { name: "Open Chat" });

test("on a phone, an address naming Chat opens the sheet on it", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  window.history.pushState(null, "", `/agents/${agent.id}?tab=chat`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  // Expanded: its tabs show, and there is no "Open Chat" to press.
  expect(screen.queryByRole("button", { name: "Open Chat" })).toBeNull();
  expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
  // The composer is in its dock (sticky at the bottom of the panel's view, agentPage.css).
  const dock = await screen.findByTestId("composer-dock");
  expect(dock).toHaveClass("oaf-composer-dock");
  expect(dock.querySelector("form")).toHaveAccessibleName("Message Triage bot");
});

test("on a phone, without a tab in the address, the sheet starts as its peek", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  window.history.pushState(null, "", `/agents/${agent.id}`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  expect(expand()).toHaveAttribute("aria-expanded", "false");
});

for (const query of ["?run=", "?tab=runs&run="]) {
  test(`on a phone, a run in the address (${query}) leaves the sheet at its peek and the diagram shows the run`, async () => {
    const fake = new FakeApi();
    const agent = fake.publishAgent({ name: "Triage bot" });
    const runId = fake.plantTraceRun({ agentId: agent.id, steps: [], status: "timed_out" });
    window.history.pushState(null, "", `/agents/${agent.id}${query}${runId}`);
    await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
    await screen.findByRole("heading", { level: 1, name: "Triage bot" });
    // Runs is the tab, folded: its peek offers to open it.
    expect(screen.getByRole("button", { name: "Open Runs" })).toHaveAttribute("aria-expanded", "false");
    // The list view, first on a phone, marks the run.
    const diagram = screen.getByRole("region", { name: "Agent diagram" });
    expect(diagram).toHaveAttribute("data-view", "list");
    await waitFor(() => expect(diagram.querySelector('[data-node-id="agent"]')).toHaveAttribute("data-run", "failed"), { timeout: 8000 });
  });
}
