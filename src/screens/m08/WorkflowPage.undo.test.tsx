// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Remove step on the workflow page (WF-10): it removes at once, with no dialog, and a notice offers Undo, which
 * brings the step back with its connections and settings as they were. Through the outline (the phone's way and the
 * keyboard's twin of the canvas) here; the toast is the same one the canvas's Delete key reaches.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import WorkflowPage from "./WorkflowPage";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 20_000 });

const FAST = { lockRenewMs: 60_000, lockPollMs: 60_000, saveDelayMs: 5 };
const flow: WorkflowGraph = {
  nodes: [
    { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
    { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Order synced" }, position: { x: 280, y: 0 }, mode: "per_item", retry: { count: 2 } },
  ],
  edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main", mapping: { fields: { subject: "{{ item.subject }}" } } }],
};
const lastSave = (fake: FakeApi, id: string) => fake.workflows.saves.get(id)?.at(-1);

/** The page, with a button standing in for leaving it (the app's notices stay mounted). */
function Host({ workflowId }: { workflowId: string }) {
  const [here, setHere] = useState(true);
  return (
    <>
      {here && <WorkflowPage workflowId={workflowId} {...FAST} />}
      <button onClick={() => setHere(false)}>Leave page</button>
      <input aria-label="A text field" />
    </>
  );
}

async function open() {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Intake", flow);
  await renderSignedIn(fake, () => <Host workflowId={wf.id} />);
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
  await user.click(screen.getByRole("switch", { name: "View as list" }));
  await screen.findByRole("region", { name: "Outline of Intake" });
  return { user, fake, wf };
}

test("Remove step removes at once, without a dialog, and Undo brings the step back exactly", async () => {
  const { user, fake, wf } = await open();
  await user.click(screen.getByRole("button", { name: "Remove step notify" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("button", { name: "Remove step notify" })).toBeNull();
  await waitFor(() => expect(lastSave(fake, wf.id)?.nodes.map((n) => n.id)).toEqual(["start"]));

  // The notice is polite (a background toast), names the step, and holds the one button.
  const notice = await screen.findByText("Removed step notify");
  const toast = notice.closest("li")!;
  await waitFor(() => expect(document.querySelector('[role="status"][aria-live="polite"]')).toHaveTextContent("Removed step notify"));
  await user.click(within(toast).getByRole("button", { name: "Undo" }));

  expect(await screen.findByRole("button", { name: "Remove step notify" })).toBeVisible();
  await waitFor(() => expect(lastSave(fake, wf.id)).toEqual(flow));
});

test("Undo is reachable by keyboard: F8 goes to the notices, Tab reaches the button, Enter presses it", async () => {
  const { user, fake, wf } = await open();
  await user.click(screen.getByRole("button", { name: "Remove step notify" }));
  await screen.findByText("Removed step notify");
  fireEvent.keyDown(document, { key: "F8", code: "F8" });
  // The notice area, then the notice, then its button.
  await user.tab();
  await user.tab();
  expect(screen.getByRole("button", { name: "Undo" })).toHaveFocus();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(lastSave(fake, wf.id)).toEqual(flow));
});

test("Leaving the page while the notice is open closes it: no Undo is left to press, and nothing is saved or claimed", async () => {
  const { user, fake, wf } = await open();
  await user.click(screen.getByRole("button", { name: "Remove step notify" }));
  await screen.findByText("Removed step notify");
  await waitFor(() => expect(lastSave(fake, wf.id)?.nodes.map((n) => n.id)).toEqual(["start"]));
  const saves = fake.workflows.saves.get(wf.id)?.length;

  await user.click(screen.getByRole("button", { name: "Leave page" }));

  await waitFor(() => expect(screen.queryByText("Removed step notify")).toBeNull());
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  // Nothing says the step is back, and no save was queued after the page closed.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByText(/is back|are back/i)).toBeNull();
  expect(fake.workflows.saves.get(wf.id)?.length).toBe(saves);
});

test("Undo after the draft stopped being the person's to edit (the lock went to someone else) says it could not, and saves nothing", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Intake", flow);
  // The lock is renewed often here, so its loss is seen at once.
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} lockRenewMs={40} lockPollMs={25} saveDelayMs={5} />);
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
  await user.click(screen.getByRole("switch", { name: "View as list" }));
  await user.click(await screen.findByRole("button", { name: "Remove step notify" }));
  await screen.findByText("Removed step notify");
  await waitFor(() => expect(lastSave(fake, wf.id)?.nodes.map((n) => n.id)).toEqual(["start"]));
  const saves = fake.workflows.saves.get(wf.id)?.length;

  fake.workflows.plantLock(wf.id, "usr_other");
  await waitFor(() => expect(screen.queryByTestId("save-status")).toBeNull(), { timeout: 5_000 });
  await user.click(within(screen.getByText("Removed step notify").closest("li")!).getByRole("button", { name: "Undo" }));

  expect(await screen.findByText("Could not bring back the step: the draft is no longer open for editing.")).toBeVisible();
  expect(fake.workflows.saves.get(wf.id)?.length).toBe(saves);
});

test("Undo on the canvas gives focus to the step that came back", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Intake", flow);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
  // On the canvas (not the list): the step is removed with the Delete key, as a person at the canvas does.
  const step = await waitFor(() => {
    const el = document.querySelector<HTMLElement>('.react-flow__node[data-id="notify"]');
    expect(el).not.toBeNull();
    return el!;
  });
  step.focus();
  fireEvent.click(step);
  await user.keyboard("{Delete}");
  await screen.findByText("Removed step notify");
  await user.click(within(screen.getByText("Removed step notify").closest("li")!).getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(document.querySelector('.react-flow__node[data-id="notify"]')).toHaveFocus());
});

test("Ctrl+Z while the notice is on screen runs the same Undo: the step is back, said as the button says it, and the notice closes", async () => {
  const { user, fake, wf } = await open();
  await user.click(screen.getByRole("button", { name: "Remove step notify" }));
  const notice = (await screen.findByText("Removed step notify")).closest("li")!;
  await waitFor(() => expect(lastSave(fake, wf.id)?.nodes.map((n) => n.id)).toEqual(["start"]));
  // The notice names the keys, as the composer names its own, and the button carries them.
  expect(notice).toHaveTextContent("Its connections went with it. Ctrl+Z or Cmd+Z to undo.");
  expect(within(notice).getByRole("button", { name: "Undo" })).toHaveAttribute("aria-keyshortcuts", "Control+Z Meta+Z");

  await user.keyboard("{Control>}z{/Control}");

  expect(await screen.findByRole("button", { name: "Remove step notify" })).toBeVisible();
  await waitFor(() => expect(lastSave(fake, wf.id)).toEqual(flow));
  expect(await screen.findByText("Step notify is back, with its connections.")).toBeVisible();
  await waitFor(() => expect(screen.queryByText("Removed step notify")).toBeNull());
});

test("Cmd+Z does the same", async () => {
  const { user, fake, wf } = await open();
  await user.click(screen.getByRole("button", { name: "Remove step notify" }));
  await screen.findByText("Removed step notify");
  await user.keyboard("{Meta>}z{/Meta}");
  await waitFor(() => expect(lastSave(fake, wf.id)).toEqual(flow));
});

test("Ctrl+Z in a text field is the field's own: the step stays removed and the notice stays", async () => {
  const { user, fake, wf } = await open();
  await user.click(screen.getByRole("button", { name: "Remove step notify" }));
  await screen.findByText("Removed step notify");
  await waitFor(() => expect(lastSave(fake, wf.id)?.nodes.map((n) => n.id)).toEqual(["start"]));
  const saves = fake.workflows.saves.get(wf.id)?.length;

  await user.click(screen.getByRole("textbox", { name: "A text field" }));
  await user.keyboard("{Control>}z{/Control}");

  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByRole("button", { name: "Remove step notify" })).toBeNull();
  expect(screen.getByText("Removed step notify")).toBeInTheDocument();
  expect(fake.workflows.saves.get(wf.id)?.length).toBe(saves);
});

test("Ctrl+Z once the notice is closed does nothing", async () => {
  const { user, fake, wf } = await open();
  await user.click(screen.getByRole("button", { name: "Remove step notify" }));
  const notice = (await screen.findByText("Removed step notify")).closest("li")!;
  await waitFor(() => expect(lastSave(fake, wf.id)?.nodes.map((n) => n.id)).toEqual(["start"]));
  const saves = fake.workflows.saves.get(wf.id)?.length;
  await user.click(within(notice).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByText("Removed step notify")).toBeNull());

  await user.keyboard("{Control>}z{/Control}");

  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByRole("button", { name: "Remove step notify" })).toBeNull();
  expect(fake.workflows.saves.get(wf.id)?.length).toBe(saves);
});
