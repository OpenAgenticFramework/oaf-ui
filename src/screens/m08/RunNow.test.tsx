// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * "Run now" on a published workflow (OpenAgenticFramework#614) and the draft's test run with a real
 * trigger sample (OpenAgenticFramework#612), over `FakeApi`, through the editor page.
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

function graphWith(slug: string, settings: Record<string, unknown> = {}): WorkflowGraph {
  return {
    nodes: [
      { id: "start", kind: { slug, version: 1 }, settings, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Done" }, position: { x: 280, y: 0 }, mode: "per_item" },
    ],
    edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }],
  };
}
const RSS = { source: "rss", url: "https://example.test/feed", interval_s: 3600 };

function published(fake: FakeApi, slug: string, settings: Record<string, unknown> = {}, role: FakeApi["me"]["role"] = "owner") {
  fake.me.role = role;
  const wf = fake.workflows.draft("Blog to Spanish", graphWith(slug, settings));
  fake.workflows.publishAsSomebody(wf.id);
  return wf;
}

const runNow = () => screen.findByRole("button", { name: "Run now" }, { timeout: 5_000 });
// The draft's own editor (this person holds its lock), not the read-only view shown before it.
const editing = () => screen.findByRole("navigation", { name: "Add a step" }, { timeout: 5_000 });
const opened = () => window.location.pathname.match(/^\/runs\/(.+)$/)?.[1];

test("a manual start asks for its input, then runs the live version, not a test, and opens the run", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.manual", { input_schema: { type: "object", properties: { topic: { type: "string", title: "Topic" } }, required: ["topic"] } });
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await user.click(await runNow());
  const dialog = await screen.findByRole("dialog");
  await user.type(within(dialog).getByLabelText(/Topic/), "Spanish");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  await waitFor(() => expect(opened()).toBeDefined());
  const [start] = fake.requestsTo("/v1/runs", "POST");
  expect(start.body).toEqual({ definition: { kind: "workflow", id: wf.id, version: 1 }, input: { topic: "Spanish" }, test: false });
  expect(start.headers.get("idempotency-key")).toBeTruthy();
  expect(fake.runOf(opened()!)?.definition).toMatchObject({ kind: "workflow", id: wf.id, version: 1 });
});

test("a feed fires its trigger once with no input, so the trigger reads its newest item", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.watcher", RSS);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await waitFor(async () => expect(await runNow()).toBeEnabled());
  await user.click(await runNow());
  await waitFor(() => expect(opened()).toBeDefined());
  const trigger = fake.triggers.find((tr) => tr.spec_view.source_node_id === "start")!;
  expect(trigger.kind).toBe("watcher");
  expect(fake.requestsTo(`/v1/triggers/${trigger.id}/test`, "POST")[0].body).toEqual({});
  expect(fake.triggerTests).toEqual([{ triggerId: trigger.id, input: {}, given: false }]);
  expect(fake.runOf(opened()!)?.input).toEqual(fake.feedSample.item);
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);
});

test("a webhook sends the payload the person writes through its trigger", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.webhook");
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await waitFor(async () => expect(await runNow()).toBeEnabled());
  await user.click(await runNow());
  const dialog = await screen.findByRole("dialog");
  const box = within(dialog).getByLabelText("Payload (JSON)");
  await user.clear(box);
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  expect(await within(dialog).findByText(/Write a JSON object/)).toBeVisible();
  await user.type(box, '{{"message": "hello"}');
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  await waitFor(() => expect(opened()).toBeDefined());
  const trigger = fake.triggers.find((tr) => tr.spec_view.source_node_id === "start")!;
  expect(fake.triggerTests).toEqual([{ triggerId: trigger.id, input: { message: "hello" }, given: true }]);
});

test("an email trigger shows Run now off, with the reason", async () => {
  const fake = new FakeApi();
  const wf = published(fake, "trigger.email");
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const button = await runNow();
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleDescription("This trigger starts only when a message or event arrives.");
});

test("a role that may not run it sees no Run now, and a draft has Test run instead", async () => {
  const fake = new FakeApi();
  const wf = published(fake, "trigger.manual", {}, "viewer");
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await screen.findByRole("button", { name: "Show steps as a list" }, { timeout: 5_000 });
  expect(screen.queryByRole("button", { name: "Run now" })).toBeNull();
});

test("a draft's test run of a feed uses its newest item and says so", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Blog to Spanish", graphWith("trigger.watcher", RSS));
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await editing();
  const button = screen.getByRole("button", { name: "Test run" });
  expect(screen.queryByRole("button", { name: "Run now" })).toBeNull();
  await user.click(button);
  expect(await screen.findByTestId("test-run-sample")).toHaveTextContent("Tested with the newest item: Hello from the feed");
  expect(fake.workflowTestRuns).toEqual([{ workflowId: wf.id, body: {} }]);
  // It opens the run, where the diagram is live, and the snapshot it froze can be read back to draw it
  // (OpenAgenticFramework#652).
  const runId = opened();
  expect(runId).toBeTruthy();
  const snapshot = fake.runs.get(decodeURIComponent(runId!))?.run.definition.test_snapshot_id;
  expect(fake.workflows.snapshots.get(snapshot ?? "")?.workflow_id).toBe(wf.id);
});

test("a draft's test run says why the feed gave no sample, and starts nothing", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  fake.feedFailure = "egress.host_not_allowed";
  const wf = fake.workflows.draft("Blog to Spanish", graphWith("trigger.watcher", RSS));
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await editing();
  await user.click(screen.getByRole("button", { name: "Test run" }));
  expect(await screen.findByTestId("test-run-sample-failed")).toHaveTextContent(/^Could not fetch a sample from the trigger: /);
  expect(screen.queryByTestId("test-run-sample")).toBeNull();
});

test("a draft's test run of a webhook asks for an input and sends it as given", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Inbound", graphWith("trigger.webhook"));
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await editing();
  await user.click(screen.getByRole("button", { name: "Test run" }));
  const box = await screen.findByLabelText("Input for the test run (JSON)");
  await user.clear(box);
  await user.type(box, '{{"message": "hi"}');
  await user.click(screen.getByRole("button", { name: "Start the test run" }));
  expect(await screen.findByTestId("test-run-sample")).toHaveTextContent("Tested with the input you gave.");
  expect(fake.workflowTestRuns.map((r) => r.body)).toEqual([{}, { input: { message: "hi" }, input_source: "given" }]);
});

test("only the live version's trigger is fired: an older version's row leaves Run now off", async () => {
  const fake = new FakeApi();
  const wf = published(fake, "trigger.watcher", RSS);
  const trigger = fake.triggers.find((tr) => tr.spec_view.source_node_id === "start")!;
  trigger.target = { ...trigger.target, version: 0 };
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const button = await runNow();
  await waitFor(() => expect(button).toHaveAccessibleDescription("This workflow's published version has no trigger yet, so it cannot run now. Reload the page in a moment."));
  expect(button).toBeDisabled();
});

test("a trigger a person stopped still runs the published version once from Run now", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.watcher", RSS);
  const trigger = fake.triggers.find((tr) => tr.spec_view.source_node_id === "start")!;
  trigger.enabled = false;
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const button = await runNow();
  await waitFor(() => expect(button).toHaveAccessibleDescription("This workflow's trigger is stopped. Run now still runs the published version once."));
  expect(button).toBeEnabled();
  await user.click(button);
  await waitFor(() => expect(opened()).toBeDefined());
  expect(fake.triggerTests.map((tt) => tt.triggerId)).toEqual([trigger.id]);
});

test("with unpublished changes, the live version's entry decides, not the next version's draft", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.watcher", RSS);
  fake.workflows.row(wf.id)!.graph = graphWith("trigger.email") as never;
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await waitFor(async () => expect(await runNow()).toBeEnabled());
  await user.click(await runNow());
  await waitFor(() => expect(opened()).toBeDefined());
  expect(fake.triggerTests).toHaveLength(1);
});
