// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Changing a published workflow through its next version (OpenAgenticFramework#597) over `FakeApi`:
 * Edit next version, Change with the assistant and Unpublish in the header's action row,
 * "Published, with unpublished changes", and the versions with the live one marked, roll back and
 * reconnect.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import WorkflowEditor from "./WorkflowEditor";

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

const actionRow = () => screen.findByRole("group", { name: "Workflow actions" }, { timeout: 5_000 });
const palette = () => screen.findByRole("navigation", { name: "Add a step" }, { timeout: 5_000 });

function published(fake: FakeApi) {
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  return wf;
}

test("a draft and a published workflow both carry Edit and Change with the assistant in the action row", async () => {
  const fake = new FakeApi();
  fake.me.role = "owner";
  fake.makeAssistantReady();
  fake.enableWorkflowAssistant();
  const draft = fake.workflows.draft("Intake", sample);
  const first = await renderSignedIn(fake, () => <WorkflowEditor workflowId={draft.id} {...FAST} />);
  // A draft is taken on open; nothing to Edit, the assistant is still offered and no Unpublish.
  await palette();
  const row = await actionRow();
  expect(within(row).getByRole("button", { name: "Change with the assistant" })).toBeVisible();
  expect(within(row).queryByRole("button", { name: "Unpublish" })).toBeNull();
  first.unmount();

  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const status = await screen.findByText(/This workflow is published and its live version keeps serving/);
  expect(within(status).queryByRole("button")).toBeNull();
  const pubRow = await actionRow();
  expect(within(pubRow).getByRole("button", { name: "Edit next version" })).toBeVisible();
  expect(within(pubRow).getByRole("button", { name: "Change with the assistant" })).toBeVisible();
  expect(within(pubRow).getByRole("button", { name: "Unpublish" })).toBeVisible();
  expect(screen.queryByText(/read-only/)).toBeNull();
});

test("edit next version takes the lock, saves the draft and shows unpublished changes while version 1 stays live", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await user.click(within(await actionRow()).getByRole("button", { name: "Edit next version" }));
  expect(await screen.findByText(/You're editing the next version/)).toBeVisible();
  expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id);
  expect(screen.queryByRole("dialog")).toBeNull();

  await user.click(within(await palette()).getByRole("button", { name: "Add Approval" }));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
  expect(await screen.findByTestId("unpublished-changes")).toHaveTextContent("Published, with unpublished changes");
  const row = fake.workflows.row(wf.id)!;
  expect(row.state).toBe("published");
  expect(row.published_version).toBe(1);
  // Its tests panel publishes the next version.
  expect(screen.getByTestId("publish-with-tests")).toBeVisible();
});

test("publishing the next version leaves edit mode and releases the lock (OpenAgenticFramework#656)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await user.click(within(await actionRow()).getByRole("button", { name: "Edit next version" }));
  expect(await screen.findByText(/You're editing the next version/)).toBeVisible();
  // A second trigger: a change with no graph problem, which Publish would be off for.
  await user.click(within(await palette()).getByRole("button", { name: "Add Manual start" }));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
  await user.click(within(screen.getByTestId("workflow-draft-actions")).getByRole("button", { name: "Publish" }));
  await waitFor(() => expect(fake.workflows.row(wf.id)!.published_version).toBe(2));
  await waitFor(() => expect(screen.queryByText(/You're editing the next version/)).toBeNull());
  expect(within(await actionRow()).getByRole("button", { name: "Edit next version" })).toBeVisible();
  expect(screen.queryByRole("navigation", { name: "Add a step" })).toBeNull();
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)).toBeUndefined());
});

test("unpublish asks first and stops the workflow", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await user.click(within(await actionRow()).getByRole("button", { name: "Unpublish" }));
  const dialog = await screen.findByRole("dialog", { name: "Unpublish Order sync?" });
  await user.click(within(dialog).getByLabelText("Also cancel runs in progress"));
  await user.click(within(dialog).getByRole("button", { name: "Unpublish" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.workflows.lastStop).toEqual({ workflowId: wf.id, cancelRunning: true });
  expect(fake.workflows.row(wf.id)!.state).toBe("draft");
  await waitFor(() => expect(screen.queryByRole("button", { name: "Unpublish" })).toBeNull());
});

test("change with the assistant opens a change_workflow conversation about this workflow", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableWorkflowAssistant();
  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await userEvent.setup().click(within(await actionRow()).getByRole("button", { name: "Change with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/build\/asc_/));
  expect(fake.requestsTo("/v1/assistant/conversations", "POST").map((r) => r.body)).toEqual([{ mode: "change_workflow", target_id: wf.id }]);
});

test("versions mark the live one, make another live, and reconnect the live one's triggers", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  fake.workflows.publishAsSomebody(wf.id);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const panel = await screen.findByTestId("workflow-versions", {}, { timeout: 5_000 });
  const table = await within(panel).findByRole("table", { name: "Versions" });
  const row = (n: number) => within(table).getByRole("row", { name: new RegExp(`^Version ${n}(?!\\d)`) });
  await waitFor(() => expect(within(row(2)).getByText("Live")).toBeVisible());

  await user.click(within(row(2)).getByRole("button", { name: "Reconnect entry points" }));
  expect(await within(row(2)).findByText("The entry points are connected to the live version again.")).toBeVisible();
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
