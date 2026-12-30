// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Changing a published workflow through its next version (OpenAgenticFramework#597) on the workflow page
 * (oaf-ui#114) over `FakeApi`: Change with the assistant and Unpublish in ⋯, the next version's draft taken
 * when Edit opens, "Unpublished" while version 1 stays live, publishing it, and the Versions tab with the live
 * one marked, roll back and reconnect.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import WorkflowPage from "./WorkflowPage";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 20_000 });

const FAST = { lockRenewMs: 40, lockPollMs: 25, saveDelayMs: 5 };

const sample: WorkflowGraph = {
  nodes: [
    { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
    { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { tool: "mail.send", to: "ops@example.test", subject: "Order synced", body: "Done" }, position: { x: 280, y: 0 }, mode: "per_item" },
  ],
  edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }],
};

type User = ReturnType<typeof userEvent.setup>;
const heading = (name: string) => screen.findByRole("heading", { level: 1, name }, { timeout: 5_000 });
/** The items of ⋯, the head's menu of the actions that are not the primary. */
async function menu(user: User) {
  await user.click(await screen.findByRole("button", { name: "More actions" }, { timeout: 5_000 }));
  return (await screen.findAllByRole("menuitem")).map((i) => i.textContent);
}
async function addStep(user: User, kind: string) {
  await user.click(screen.getByTestId("add-step"));
  await user.click(within(await screen.findByTestId("add-step-list")).getByRole("button", { name: `Add ${kind}` }));
}
/** Opens Edit, which takes the next version's draft (decision 23), and waits for it. */
async function editNext(user: User) {
  await user.click(await screen.findByRole("tab", { name: "Edit" }, { timeout: 5_000 }));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
}

function published(fake: FakeApi) {
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  return wf;
}

test("a draft and a published workflow both offer Change with the assistant in ⋯, and only the published one Unpublish", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  fake.makeAssistantReady();
  fake.enableWorkflowAssistant();
  const draft = fake.workflows.draft("Intake", sample);
  const first = await renderSignedIn(fake, () => <WorkflowPage workflowId={draft.id} {...FAST} />);
  await heading("Intake");
  const items = await menu(user);
  expect(items).toContain("Change with the assistant");
  expect(items).not.toContain("Unpublish");
  first.unmount();

  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Order sync");
  expect(await menu(user)).toEqual(expect.arrayContaining(["Change with the assistant", "Unpublish"]));
  // There is no Edit next version: opening Edit is what takes it.
  expect(screen.queryByRole("button", { name: "Edit next version" })).toBeNull();
});

test("opening Edit takes the lock, saves the draft and shows unpublished changes while version 1 stays live", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editNext(user);
  expect(await screen.findByText("Editing the next version")).toBeVisible();
  expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id);
  expect(screen.queryByRole("dialog")).toBeNull();

  await addStep(user, "Approval");
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
  expect(await screen.findByTestId("unpublished-changes")).toHaveTextContent("Unpublished");
  expect(screen.getByTestId("workflow-status")).toHaveTextContent("Published v1");
  const row = fake.workflows.row(wf.id)!;
  expect(row.state).toBe("published");
  expect(row.published_version).toBe(1);
  // The head's Publish publishes the next version.
  expect(screen.getByTestId("publish-with-tests")).toBeVisible();
});

test("publishing the next version leaves edit mode and releases the lock (OpenAgenticFramework#656)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editNext(user);
  // A second trigger: a change with no graph problem, which Publish would be off for.
  await addStep(user, "Manual start");
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
  await user.click(within(screen.getByTestId("publish-with-tests")).getByRole("button", { name: "Publish" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Publish" }));
  await waitFor(() => expect(fake.workflows.row(wf.id)!.published_version).toBe(2));
  await waitFor(() => expect(screen.queryByTestId("save-status")).toBeNull());
  expect(screen.queryByText("Editing the next version")).toBeNull();
  await waitFor(() => expect(screen.getByTestId("workflow-status")).toHaveTextContent("Published v2"));
  // Publish went with edit mode: the focus is on the page's heading, not dropped to the body (review P2-1).
  await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Order sync" })).toHaveFocus());
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)).toBeUndefined());
});

test("unpublish asks first and stops the workflow", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Order sync");
  await menu(user);
  await user.click(screen.getByRole("menuitem", { name: "Unpublish" }));
  const dialog = await screen.findByRole("dialog", { name: "Unpublish Order sync?" });
  await user.click(within(dialog).getByLabelText("Also cancel runs in progress"));
  await user.click(within(dialog).getByRole("button", { name: "Unpublish" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.workflows.lastStop).toEqual({ workflowId: wf.id, cancelRunning: true });
  expect(fake.workflows.row(wf.id)!.state).toBe("draft");
  await waitFor(() => expect(screen.getByTestId("workflow-status")).toHaveTextContent("Draft"));
  expect(await menu(user)).not.toContain("Unpublish");
});

test("change with the assistant opens a change_workflow conversation about this workflow", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableWorkflowAssistant();
  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Order sync");
  await menu(user);
  await user.click(screen.getByRole("menuitem", { name: "Change with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/build\/asc_/));
  expect(fake.requestsTo("/v1/assistant/conversations", "POST").map((r) => r.body)).toEqual([{ mode: "change_workflow", target_id: wf.id }]);
});

test("Versions marks the live one, makes another live, and reconnects the live one's triggers", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  fake.workflows.publishAsSomebody(wf.id);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await user.click(await screen.findByRole("tab", { name: "Versions" }, { timeout: 5_000 }));
  const panel = await screen.findByTestId("workflow-versions", {}, { timeout: 5_000 });
  // In the panel the versions are rows of a list, never a table.
  const list = await within(panel).findByRole("list", { name: "Versions" });
  expect(within(panel).queryByRole("table")).toBeNull();
  const row = (n: number) => within(list).getAllByRole("listitem").find((li) => new RegExp(`^Version ${n}(?!\\d)`).test(li.textContent ?? ""))!;
  await waitFor(() => expect(within(row(2)).getByText("Live")).toBeVisible());

  // It says what it does, in the workflow's words (oaf-ui#134).
  const reconnect = within(row(2)).getByRole("button", { name: "Reconnect triggers" });
  expect(reconnect).toHaveAccessibleDescription("Points the triggers at version 2, the live one, again. The draft and runs in progress don't change.");
  await user.click(reconnect);
  expect(await within(row(2)).findByText("The triggers point at the live version again.")).toBeVisible();
  expect(fake.workflows.lastRollback).toEqual({ workflowId: wf.id, version: 2 });
  expect(fake.workflows.row(wf.id)!.published_version).toBe(2);

  await user.click(within(row(1)).getByRole("button", { name: "Make this version live" }));
  const dialog = await screen.findByRole("dialog", { name: "Make version 1 live?" });
  await user.click(within(dialog).getByRole("button", { name: "Make this version live" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.workflows.row(wf.id)!.published_version).toBe(1);
  await waitFor(() => expect(within(row(1)).getByText("Live")).toBeVisible());
  expect(within(row(2)).queryByText("Live")).toBeNull();
});
