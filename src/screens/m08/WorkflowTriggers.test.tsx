// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A workflow's triggers in one place (OpenAgenticFramework#656, oaf-ui#114, oaf-ui#125): Edit › Triggers has one
 * row per trigger node of the live version, running or stopped, with Start / Stop for a person who may edit
 * triggers; every trigger at once is Pause triggers in ⋯ (tested with the page); a webhook row links to its step's
 * how-to; the canvas flags a trigger step that is off; and a stopped trigger still runs once from the Run tab.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import WorkflowPage from "./WorkflowPage";
import { WorkflowTriggers } from "./WorkflowTriggers";
import type { Workflow } from "./workflows";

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

function published(fake: FakeApi, role: FakeApi["me"]["role"] = "owner", graph: WorkflowGraph = twoFeeds) {
  fake.me.role = role;
  const wf = fake.workflows.draft("News digest", graph);
  fake.workflows.publishAsSomebody(wf.id);
  return wf;
}

/** The page, opened on Edit's Triggers part. */
async function triggersPart(fake: FakeApi, wf: { id: string }) {
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await user.click(await screen.findByRole("tab", { name: "Edit" }, { timeout: 5_000 }));
  await user.click(within(await screen.findByTestId("edit-root")).getByRole("button", { name: /^Triggers/ }));
  return screen.findByTestId("workflow-triggers", {}, { timeout: 5_000 });
}

/**
 * The triggers alone, for a person who only uses the workflow: on the page they have no Edit tab, so the part is
 * drawn by itself to check what it shows without `trigger.edit`.
 */
async function triggersAlone(fake: FakeApi, wf: { id: string }) {
  const workflow = { ...fake.workflows.row(wf.id)!, lock: null, problems: [] } as unknown as Workflow;
  await renderSignedIn(fake, () => <WorkflowTriggers workflow={workflow} graph={workflow.graph as unknown as WorkflowGraph} />);
  return screen.findByTestId("workflow-triggers", {}, { timeout: 5_000 });
}

test("each trigger node shows its state, and Stop then Start switch that trigger only", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  const a = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_a")!;
  const b = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_b")!;
  const section = await triggersPart(fake, wf);
  const rowA = await within(section).findByTestId("workflow-trigger-feed_a", {}, { timeout: 5_000 });
  const rowB = within(section).getByTestId("workflow-trigger-feed_b");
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
  const section = await triggersAlone(fake, wf);
  const rowA = await within(section).findByTestId("workflow-trigger-feed_a", {}, { timeout: 5_000 });
  await waitFor(() => expect(rowA).toHaveTextContent("Running"));
  expect(within(rowA).queryByRole("button")).toBeNull();
});

test("a trigger node with no row for the live version says so instead of looking stopped", async () => {
  const fake = new FakeApi();
  const wf = published(fake);
  const b = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_b")!;
  b.target = { ...b.target, version: 0 };
  const section = await triggersPart(fake, wf);
  const rowB = await within(section).findByTestId("workflow-trigger-feed_b", {}, { timeout: 5_000 });
  await waitFor(() => expect(rowB).toHaveTextContent("No trigger for the live version yet"));
  expect(within(rowB).queryByRole("button", { name: /^(Start|Stop) trigger/ })).toBeNull();
});

test("every trigger at once is not here: one line points to Pause triggers in ⋯ and says how it differs from Unpublish (oaf-ui#125)", async () => {
  const fake = new FakeApi();
  const wf = published(fake);
  const section = await triggersPart(fake, wf);
  await waitFor(() => expect(within(section).getAllByText("Running")).toHaveLength(2));
  expect(within(section).queryByRole("button", { name: /Stop all|Start all/ })).toBeNull();
  expect(within(section).getByTestId("triggers-intro")).toHaveTextContent("On and off apply now to Published v1.");
  expect(within(section).getByTestId("triggers-pause-hint")).toHaveTextContent(/Pause triggers in More actions: the workflow stays published.*Unpublish takes it away from everyone/);
});

test("a row's name opens its step in Edit", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  const section = await triggersPart(fake, wf);
  await user.click(within(section).getByRole("button", { name: "Open step feed_b" }));
  const step = await screen.findByTestId("edit-step");
  expect(within(step).getAllByRole("heading", { name: /feed_b/ })[0]).toBeVisible();
  // The step points back to the one place its trigger is switched.
  await user.click(within(step).getByRole("button", { name: "Start or stop it in Triggers" }));
  expect(await screen.findByTestId("workflow-triggers")).toBeVisible();
});

test("a webhook row links to the step's how-to instead of repeating the address (oaf-ui#125)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const HOOK: WorkflowGraph = {
    nodes: [
      { id: "intake", kind: { slug: "trigger.webhook", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      twoFeeds.nodes[2],
    ],
    edges: [{ from_node: "intake", from_port: "main", to_node: "notify", to_port: "main" }],
  };
  const wf = published(fake, "owner", HOOK);
  const section = await triggersPart(fake, wf);
  const row = await within(section).findByTestId("workflow-trigger-intake");
  await waitFor(() => expect(row).toHaveTextContent("Running"));
  expect(within(section).queryByTestId("webhook-url")).toBeNull();
  await user.click(within(row).getByRole("button", { name: "How to call it from outside: step intake" }));
  const hook = await screen.findByTestId("workflow-webhook");
  const heading = within(hook).getByRole("heading", { name: "Call this workflow from outside" });
  await waitFor(() => expect(heading).toHaveFocus());
  expect(await within(hook).findByTestId("webhook-url")).toBeVisible();
});

test("a draft's trigger steps are listed as turning on when it is published, with nothing to switch", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("News digest", twoFeeds);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const root = await screen.findByTestId("edit-root", {}, { timeout: 5_000 });
  const row = within(root).getByRole("button", { name: /^Triggers/ });
  expect(row).toHaveTextContent("2 triggers · they turn on when you publish");
  await user.click(row);
  const section = await screen.findByTestId("workflow-triggers");
  expect(within(section).getByTestId("triggers-intro")).toHaveTextContent("They turn on when you publish.");
  expect(within(section).getAllByText("Turns on when you publish")).toHaveLength(2);
  expect(within(section).queryByRole("button", { name: /^(Start|Stop) trigger/ })).toBeNull();
  expect(within(section).queryByTestId("triggers-pause-hint")).toBeNull();
});

test("Edit's root says how many triggers are on, and Paused when none is", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  // Under load the page, its draft and the triggers' read each take a while: open Edit once per render, then
  // read the row again on each try (a fresh query, so a re-rendered row is never a stale node) with room to
  // wait. The words checked are the same; only the waiting is wider.
  const SETTLE = { timeout: 15_000 };
  const openEdit = async () => user.click(await screen.findByRole("tab", { name: "Edit" }, SETTLE));
  const triggersRow = () => within(screen.getByTestId("edit-root")).getByRole("button", { name: /^Triggers/ });
  const first = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await openEdit();
  await waitFor(() => expect(triggersRow()).toHaveTextContent("2 triggers · all on"), SETTLE);
  first.unmount();

  fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_a")!.enabled = false;
  const second = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await openEdit();
  await waitFor(() => expect(triggersRow()).toHaveTextContent("2 triggers · 1 of 2 on"), SETTLE);
  second.unmount();

  for (const tr of fake.triggers) tr.enabled = false;
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await openEdit();
  await waitFor(() => expect(within(triggersRow()).getByText("Paused")).toBeVisible(), SETTLE);
  expect(triggersRow()).toHaveTextContent(/^Triggers2 triggers/);
}, 60_000);

test("a trigger step that is off is flagged on the canvas: Stopped alone, Paused when every trigger is", async () => {
  const fake = new FakeApi();
  const wf = published(fake);
  const a = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_a")!;
  const b = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_b")!;
  a.enabled = false;
  const first = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const canvasNode = (id: string) => document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
  await waitFor(() => expect(canvasNode("feed_a")?.querySelector('[data-testid="trigger-flag"]')).toHaveAttribute("data-state", "stopped"));
  expect(canvasNode("feed_a")).toHaveTextContent("Won’t start runs until it is started again in Triggers.");
  // A running trigger carries no flag, and neither does a step that is not a trigger.
  expect(canvasNode("feed_b")?.querySelector('[data-testid="trigger-flag"]')).toBeNull();
  expect(canvasNode("notify")?.querySelector('[data-testid="trigger-flag"]')).toBeNull();
  // An off trigger starts nothing: its frame is the dashed "unused" one (mockup paused:unused, oaf-ui#134).
  expect(canvasNode("feed_a")?.querySelector('[data-status="unused"]')).not.toBeNull();
  expect(canvasNode("feed_b")?.querySelector('[data-status="unused"]')).toBeNull();
  expect(canvasNode("notify")?.querySelector('[data-status="unused"]')).toBeNull();
  first.unmount();

  b.enabled = false;
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await waitFor(() => expect(canvasNode("feed_b")?.querySelector('[data-testid="trigger-flag"]')).toHaveAttribute("data-state", "paused"));
  expect(canvasNode("feed_a")).toHaveTextContent("Paused");
  expect(canvasNode("feed_a")).toHaveTextContent("Won’t start runs until triggers start again.");
  expect(await screen.findByTestId("paused-badge")).toHaveTextContent("Paused");

  // The list says the same as the drawing (oaf-ui#134): each step's meta on the side of its row, an off
  // trigger's title muted.
  await userEvent.setup().click(screen.getByRole("switch", { name: "View as list" }));
  const outlineRow = (id: string) => document.querySelector<HTMLElement>(`.oaf-wf-page__list li[data-node="${id}"]`)!;
  await waitFor(() => expect(outlineRow("feed_a")).not.toBeNull());
  for (const id of ["feed_a", "feed_b"]) {
    const meta = within(outlineRow(id)).getByTestId("outline-meta");
    expect(within(meta).getByTestId("trigger-flag")).toHaveAttribute("data-state", "paused");
    expect(meta).toHaveTextContent("Won’t start runs until triggers start again.");
    expect(outlineRow(id)).toHaveAttribute("data-status", "unused");
  }
  expect(within(outlineRow("notify")).queryByTestId("trigger-flag")).toBeNull();
  expect(outlineRow("notify")).not.toHaveAttribute("data-status");
});

test("a trigger a person stopped still runs the published version once from the Run tab", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const RSS_ONLY: WorkflowGraph = { nodes: [twoFeeds.nodes[0], twoFeeds.nodes[2]], edges: [twoFeeds.edges[0]] };
  const wf = published(fake, "owner", RSS_ONLY);
  const trigger = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_a")!;
  trigger.enabled = false;
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const form = await screen.findByTestId("run-form", {}, { timeout: 5_000 });
  await waitFor(() => expect(within(form).getByRole("button", { name: "Run" })).toBeEnabled());
  await user.click(within(form).getByRole("button", { name: "Run" }));
  await screen.findByTestId("live-run");
  expect(fake.triggerTests.map((tt) => tt.triggerId)).toEqual([trigger.id]);
});

test("while a trigger is stopped, its button is busy with Stopping and the other one says it waits", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  const a = fake.triggers.find((tr) => tr.spec_view.source_node_id === "feed_a")!;
  let release!: () => void;
  const gate = new Promise<void>((go) => (release = go));
  fake.on("POST", `/v1/triggers/${a.id}/disable`, async (req) => {
    await gate;
    return fake.answerUnheld(req);
  });
  const section = await triggersAlone(fake, wf);
  const rowA = await within(section).findByTestId("workflow-trigger-feed_a", {}, { timeout: 5_000 });
  const rowB = within(section).getByTestId("workflow-trigger-feed_b");
  await user.click(await within(rowA).findByRole("button", { name: "Stop trigger feed_a" }, { timeout: 5_000 }));
  const busy = await within(rowA).findByRole("button", { name: /Stopping/ });
  expect(busy).toHaveAttribute("aria-busy", "true");
  const other = within(rowB).getByRole("button", { name: "Stop trigger feed_b" });
  expect(other).toHaveAttribute("aria-disabled", "true");
  expect(other).toHaveAccessibleDescription("Wait until the current action finishes.");
  release();
  await waitFor(() => expect(within(rowA).getByText("Stopped")).toBeVisible());
  expect(within(rowB).getByRole("button", { name: "Stop trigger feed_b" })).not.toHaveAttribute("aria-disabled");
});
