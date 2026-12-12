// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A published workflow's triggers on its page (OpenAgenticFramework#656): one row per trigger node of
 * the live version, running or stopped, with Start / Stop for a person who may edit triggers.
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
const RSS = { source: "rss", url: "https://example.test/feed", interval_s: 3600 };

const twoFeeds: WorkflowGraph = {
  nodes: [
    { id: "feed_a", kind: { slug: "trigger.watcher", version: 1 }, settings: RSS, position: { x: 0, y: 0 }, mode: "all_items" },
    { id: "feed_b", kind: { slug: "trigger.watcher", version: 1 }, settings: { ...RSS, url: "https://example.test/b" }, position: { x: 0, y: 120 }, mode: "all_items" },
    { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Done" }, position: { x: 280, y: 0 }, mode: "per_item" },
  ],
  edges: [
    { from_node: "feed_a", from_port: "main", to_node: "notify", to_port: "main" },
    { from_node: "feed_b", from_port: "main", to_node: "notify", to_port: "main" },
  ],
};

function published(fake: FakeApi, role: FakeApi["me"]["role"] = "owner") {
  fake.me.role = role;
  const wf = fake.workflows.draft("News digest", twoFeeds);
  fake.workflows.publishAsSomebody(wf.id);
  return wf;
}

test("each trigger node shows its state, and Stop then Start switch that trigger only", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  const a = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_a")!;
  const b = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_b")!;
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const rowA = await screen.findByTestId("workflow-trigger-feed_a", {}, { timeout: 5_000 });
  const rowB = screen.getByTestId("workflow-trigger-feed_b");
  await waitFor(() => expect(rowA).toHaveTextContent("Running"));
  expect(rowB).toHaveTextContent("Running");

  await user.click(within(rowA).getByRole("button", { name: "Stop trigger feed_a" }));
  await waitFor(() => expect(within(rowA).getByText("Stopped")).toBeVisible());
  expect(a.enabled).toBe(false);
  expect(b.enabled).toBe(true);
  expect(rowB).toHaveTextContent("Running");

  await user.click(within(rowA).getByRole("button", { name: "Start trigger feed_a" }));
  await waitFor(() => expect(within(rowA).getByText("Running")).toBeVisible());
  expect(a.enabled).toBe(true);
});

test("a person who may not edit triggers sees their state and no Start or Stop", async () => {
  const fake = new FakeApi();
  const wf = published(fake, "viewer");
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const rowA = await screen.findByTestId("workflow-trigger-feed_a", {}, { timeout: 5_000 });
  await waitFor(() => expect(rowA).toHaveTextContent("Running"));
  expect(within(rowA).queryByRole("button")).toBeNull();
});

test("a trigger node with no row for the live version says so instead of looking stopped", async () => {
  const fake = new FakeApi();
  const wf = published(fake);
  const b = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_b")!;
  b.target = { ...b.target, version: 0 };
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const rowB = await screen.findByTestId("workflow-trigger-feed_b", {}, { timeout: 5_000 });
  await waitFor(() => expect(rowB).toHaveTextContent("No trigger for the live version yet"));
  expect(within(rowB).queryByRole("button")).toBeNull();
});

test("Stop all pauses every trigger in one call, and Start all starts them again (oaf-ui#59)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  const a = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_a")!;
  const b = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_b")!;
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const section = await screen.findByTestId("workflow-triggers", {}, { timeout: 5_000 });
  await waitFor(() => expect(within(section).getByRole("button", { name: "Stop all triggers" })).toBeEnabled());

  await user.click(within(section).getByRole("button", { name: "Stop all triggers" }));
  await waitFor(() => expect(within(section).getAllByText("Stopped")).toHaveLength(2));
  expect([a.enabled, b.enabled]).toEqual([false, false]);
  // One call for the whole workflow, naming the live version, and the workflow stays published.
  const stops = fake.requestsTo(`/v1/workflows/${wf.id}/triggers/stop`, "POST");
  expect(stops).toHaveLength(1);
  expect(stops[0].body).toEqual({ version: fake.workflows.row(wf.id)!.published_version });
  expect(fake.workflows.row(wf.id)!.state).toBe("published");

  await user.click(within(section).getByRole("button", { name: "Start all triggers" }));
  await waitFor(() => expect(within(section).getAllByText("Running")).toHaveLength(2));
  expect([a.enabled, b.enabled]).toEqual([true, true]);
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/triggers/start`, "POST")).toHaveLength(1);
});

test("Stop all is not offered to a person who may not edit triggers", async () => {
  const fake = new FakeApi();
  const wf = published(fake, "viewer");
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const section = await screen.findByTestId("workflow-triggers", {}, { timeout: 5_000 });
  await waitFor(() => expect(within(section).getAllByText("Running")).toHaveLength(2));
  expect(within(section).queryByRole("button", { name: "Stop all triggers" })).toBeNull();
  expect(within(section).queryByRole("button", { name: "Start all triggers" })).toBeNull();
});

test("a refused Stop all is shown and leaves the triggers alone", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  const a = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_a")!;
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const section = await screen.findByTestId("workflow-triggers", {}, { timeout: 5_000 });
  await waitFor(() => expect(within(section).getByRole("button", { name: "Stop all triggers" })).toBeEnabled());
  fake.failNext("POST", `/v1/workflows/${wf.id}/triggers/stop`, 409, "trigger.target_not_published");
  await user.click(within(section).getByRole("button", { name: "Stop all triggers" }));
  expect(await within(section).findByRole("alert")).toHaveTextContent("A trigger can only start a published version.");
  expect(a.enabled).toBe(true);
});

test("a Stop all that never reaches the server is shown, and can be pressed again", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const section = await screen.findByTestId("workflow-triggers", {}, { timeout: 5_000 });
  const stop = within(section).getByRole("button", { name: "Stop all triggers" });
  await waitFor(() => expect(stop).toBeEnabled());
  fake.on("POST", `/v1/workflows/${wf.id}/triggers/stop`, () => Promise.reject(new TypeError("Failed to fetch")));
  await user.click(stop);
  expect(await within(section).findByRole("alert")).toBeVisible();
  await waitFor(() => expect(stop).toBeEnabled());
});
