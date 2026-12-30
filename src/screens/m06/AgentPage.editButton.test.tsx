// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Edit in sight, and Back to the tab left** (the user's choices E1 and R1, 2026-12-30), over `FakeApi`:
 *
 * - Whoever may edit has Edit in the head, first of its row, while Edit is not the tab shown. It opens the Edit tab
 *   (the address too), puts focus on that tab, and leaves the row until another tab is shown. A role without edit
 *   has no Edit button, as it has no Edit tab. A draft opens on Edit, so Edit shows only once another tab is chosen.
 * - The tab the address names wins over a run named with it: `?tab=edit&run=` (Back after "Show on the diagram"
 *   and a move to Edit) opens Edit, the run still on the diagram. A run with no tab, or with Runs, opens Runs.
 * - A tab named that this person does not have is not asked for: a viewer's `?tab=edit&run=` opens Runs, folded on a
 *   phone, as before.
 * - On a phone Edit is in the folded sheet's peek, and a tap raises the sheet on Edit.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { MOBILE_QUERY } from "../../ds/components/layoutShared";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { tabFromUrl } from "./AgentCanvasPage";
import { AUTOSAVE } from "./agentPageTest";

const FAST = { pollMs: 5, ...AUTOSAVE };
const SLOW = { timeout: 8000 };

afterEach(() => {
  vi.restoreAllMocks();
  window.history.pushState(null, "", "/");
});

const head = () => document.querySelector<HTMLElement>(".oaf-panel-head")!;
const editButton = (name: string) => within(head()).queryByRole("button", { name: `Edit ${name}` });
const tab = (name: string) => screen.getByRole("tab", { name });
const addressTab = () => new URLSearchParams(window.location.search).get("tab");

test("the tab the address names wins over a run named with it; a run alone, or with Runs, opens Runs", () => {
  expect(tabFromUrl("?tab=edit&run=run_1")).toBe("edit");
  expect(tabFromUrl("?tab=chat&run=run_1")).toBe("chat");
  expect(tabFromUrl("?tab=runs&run=run_1")).toBe("runs");
  expect(tabFromUrl("?run=run_1")).toBe("runs");
  expect(tabFromUrl("?tab=nope&run=run_1")).toBe("runs");
  expect(tabFromUrl("?tab=edit")).toBe("edit");
  expect(tabFromUrl("?tab=nope")).toBeNull();
  expect(tabFromUrl("")).toBeNull();
});

test("a published agent with no changes: Edit beside Run opens the Edit tab, focused, and leaves the row meanwhile", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  window.history.pushState(null, "", `/agents/${agent.id}`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  expect(tab("Chat")).toHaveAttribute("aria-selected", "true");
  const edit = await waitFor(() => {
    const found = editButton("Triage bot");
    expect(found).not.toBeNull();
    return found!;
  });
  expect(edit).toHaveTextContent(/^Edit$/);
  // First of the row, before Run, which stays the one primary action.
  const row = within(head()).getAllByRole("button").filter((b) => b.closest(".oaf-panel-head__run-actions"));
  expect(row[0]).toBe(edit);
  const run = await within(head()).findByRole("button", { name: "Run Triage bot" });
  expect(row.indexOf(edit)).toBeLessThan(row.indexOf(run));

  const user = userEvent.setup();
  await user.click(edit);
  await waitFor(() => expect(tab("Edit")).toHaveAttribute("aria-selected", "true"));
  await waitFor(() => expect(tab("Edit")).toHaveFocus());
  expect(addressTab()).toBe("edit");
  expect(editButton("Triage bot")).toBeNull();
  // The Edit tab says what an edit does to a published agent.
  expect(await screen.findByTestId("autosave-hint")).toHaveTextContent("Changes save on their own as the next version");

  await user.click(tab("Runs"));
  await waitFor(() => expect(editButton("Triage bot")).not.toBeNull());
});

test("a role without edit has no Edit button, as it has no Edit tab", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.agentAllowedActions.set(agent.id, ["run"]);
  window.history.pushState(null, "", `/agents/${agent.id}`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  await within(head()).findByRole("button", { name: "Run Triage bot" });
  expect(screen.queryByRole("tab", { name: "Edit" })).toBeNull();
  expect(editButton("Triage bot")).toBeNull();
});

test("a draft opens on Edit with no Edit button; another tab brings it, before Try and Publish", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  window.history.pushState(null, "", `/agents/${draft.id}`);
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  expect(tab("Edit")).toHaveAttribute("aria-selected", "true");
  await within(head()).findByRole("button", { name: "Publish" }, SLOW);
  expect(editButton("Open draft")).toBeNull();

  const user = userEvent.setup();
  await user.click(tab("Chat"));
  const edit = await waitFor(() => {
    const found = editButton("Open draft");
    expect(found).not.toBeNull();
    return found!;
  });
  const row = within(head()).getAllByRole("button").filter((b) => b.closest(".oaf-panel-head__run-actions"));
  expect(row[0]).toBe(edit);
  expect(row.map((b) => b.textContent)).toEqual(expect.arrayContaining(["Try", "Publish"]));
});

test("Back to ?tab=edit&run= (after Show on the diagram and a move to Edit) opens Edit, the run still on the diagram", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  const runId = fake.plantTraceRun({ agentId: agent.id, steps: [], status: "timed_out" });
  window.history.pushState(null, "", `/agents/${agent.id}?tab=edit&run=${runId}`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  expect(tab("Edit")).toHaveAttribute("aria-selected", "true");
  expect(new URLSearchParams(window.location.search).get("run")).toBe(runId);
  const diagram = screen.getByRole("region", { name: "Agent diagram" });
  await waitFor(() => expect(diagram.querySelector('[data-node-id="agent"]')).toHaveAttribute("data-run", "failed"), SLOW);
});

test("a viewer's ?tab=edit&run= opens Runs with the run on the diagram, as the link did before (rev-357 P2-2)", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.agentAllowedActions.set(agent.id, ["run"]);
  const runId = fake.plantTraceRun({ agentId: agent.id, steps: [], status: "timed_out" });
  window.history.pushState(null, "", `/agents/${agent.id}?tab=edit&run=${runId}`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  expect(screen.queryByRole("tab", { name: "Edit" })).toBeNull();
  expect(tab("Runs")).toHaveAttribute("aria-selected", "true");
  const diagram = screen.getByRole("region", { name: "Agent diagram" });
  await waitFor(() => expect(diagram.querySelector('[data-node-id="agent"]')).toHaveAttribute("data-run", "failed"), SLOW);
});

describe("on a phone", () => {
  const phone = () =>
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

  test("Edit is in the folded sheet's peek beside Run, and a tap raises the sheet on Edit", async () => {
    phone();
    const fake = new FakeApi();
    const agent = fake.publishAgent({ name: "Triage bot" });
    window.history.pushState(null, "", `/agents/${agent.id}`);
    await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
    await screen.findByRole("heading", { level: 1, name: "Triage bot" });
    const sheet = screen.getByRole("region", { name: "Agent panel" });
    expect(sheet).toHaveAttribute("data-state", "peek");
    const edit = await waitFor(() => {
      const found = editButton("Triage bot");
      expect(found).not.toBeNull();
      return found!;
    });
    expect(edit.closest(".oaf-bsheet__peek")).not.toBeNull();
    await userEvent.setup().click(edit);
    await waitFor(() => expect(sheet).toHaveAttribute("data-state", "expanded"));
    expect(tab("Edit")).toHaveAttribute("aria-selected", "true");
    expect(addressTab()).toBe("edit");
  });

  test("?tab=edit&run= opens the sheet on Edit; ?tab=runs&run= still folds it so the diagram shows the run", async () => {
    phone();
    const fake = new FakeApi();
    const agent = fake.publishAgent({ name: "Triage bot" });
    const runId = fake.plantTraceRun({ agentId: agent.id, steps: [], status: "timed_out" });
    window.history.pushState(null, "", `/agents/${agent.id}?tab=edit&run=${runId}`);
    const view = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
    await screen.findByRole("heading", { level: 1, name: "Triage bot" });
    expect(screen.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-state", "expanded");
    expect(tab("Edit")).toHaveAttribute("aria-selected", "true");
    view.unmount();

    window.history.pushState(null, "", `/agents/${agent.id}?tab=runs&run=${runId}`);
    const again = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
    await screen.findByRole("heading", { level: 1, name: "Triage bot" });
    expect(screen.getByRole("button", { name: "Open Runs" })).toHaveAttribute("aria-expanded", "false");
    again.unmount();

    // A viewer has no Edit: the same link asks for the run, so Runs, folded (rev-357 P2-2).
    const viewerFake = new FakeApi();
    const shared = viewerFake.publishAgent({ name: "Triage bot" });
    viewerFake.agentAllowedActions.set(shared.id, ["run"]);
    const sharedRun = viewerFake.plantTraceRun({ agentId: shared.id, steps: [], status: "timed_out" });
    window.history.pushState(null, "", `/agents/${shared.id}?tab=edit&run=${sharedRun}`);
    await renderSignedIn(viewerFake, () => <AgentProfile agentId={shared.id} {...FAST} />);
    await screen.findByRole("heading", { level: 1, name: "Triage bot" });
    expect(screen.getByRole("button", { name: "Open Runs" })).toHaveAttribute("aria-expanded", "false");
  });
});
