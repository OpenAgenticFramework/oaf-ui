// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The phone's sheet and the message box** (oaf-ui#141, real-login pass A4), over `FakeApi`: an address
 * naming the tab (`?tab=chat`, as the builder's "Try it" does) opens the sheet on that tab; without it the
 * sheet starts as its peek. The composer sits in its dock, which keeps it at the bottom of the panel's view.
 * A run in the address (`?run=`, the run page's "Show on the diagram") leaves the sheet at its peek, Runs
 * chosen, so the diagram shows the run. The diagram's Legend is the first item of the More menu there.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
    // The diagram, first at every width (its stacked connectors show the order on a phone), marks the run.
    const diagram = screen.getByRole("region", { name: "Agent diagram" });
    expect(diagram).toHaveAttribute("data-view", "diagram");
    await waitFor(() => expect(diagram.querySelector('[data-node-id="agent"]')).toHaveAttribute("data-run", "failed"), { timeout: 8000 });
  });
}

test("on a phone, the Legend opened from More while the sheet is open folds the sheet first, so it is never behind it", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  window.history.pushState(null, "", `/agents/${agent.id}?tab=chat`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const sheet = await screen.findByRole("region", { name: "Agent panel" });
  expect(sheet).toHaveAttribute("data-state", "expanded");
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "More actions" }));
  await user.click((await screen.findAllByRole("menuitem"))[0]);
  const legend = await screen.findByRole("group", { name: "What the diagram shows" });
  expect(sheet).toHaveAttribute("data-state", "peek");
  await waitFor(() => expect(legend).toHaveFocus());
});

test("on a phone, the Legend is in the More menu, opens under the tools row and gives focus back to More", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  window.history.pushState(null, "", `/agents/${agent.id}`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  const tools = screen.getByRole("group", { name: "Diagram tools" });
  // No Legend button in the row: the run picker and Diagram | List only.
  expect(within(tools).queryByRole("button", { name: "Legend" })).toBeNull();
  expect(within(tools).getByRole("radiogroup", { name: "Show the agent as" })).toBeInTheDocument();
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "More actions" }));
  const items = await screen.findAllByRole("menuitem");
  expect(items[0]).toHaveTextContent("Legend");
  await user.click(items[0]);
  const legend = await screen.findByRole("group", { name: "What the diagram shows" });
  await waitFor(() => expect(legend).toHaveFocus());
  await user.click(within(legend).getByRole("button", { name: "Close the legend" }));
  expect(screen.queryByRole("group", { name: "What the diagram shows" })).toBeNull();
  expect(screen.getByRole("button", { name: "More actions" })).toHaveFocus();
});
