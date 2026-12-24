// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow page's Run tab (oaf-ui#114, decision 21) over `FakeApi`: one form with the target "Published vN |
 * Draft", the run staying in the panel as a card (never a jump to the run page, never a dialog), and every start
 * Run now and Test run had: a manual start's fields, a feed fired once, a webhook's payload, an email that cannot
 * be started by hand, the live version's trigger only, the draft's own sample or the input it asks for.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import { AddAfterContext, StepMeta, StepWithAdd } from "./AddStepMenu";
import { notReached, traceStates } from "./RunTab";
import WorkflowPage from "./WorkflowPage";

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
const TOPIC = { input_schema: { type: "object", properties: { topic: { type: "string", title: "Topic" } }, required: ["topic"] } };

function published(fake: FakeApi, slug: string, settings: Record<string, unknown> = {}, role: FakeApi["me"]["role"] = "owner") {
  fake.me.role = role;
  const wf = fake.workflows.draft("Blog to Spanish", graphWith(slug, settings));
  fake.workflows.publishAsSomebody(wf.id);
  return wf;
}
function draft(fake: FakeApi, slug: string, settings: Record<string, unknown> = {}) {
  fake.me.role = "owner";
  return fake.workflows.draft("Blog to Spanish", graphWith(slug, settings));
}

const form = () => screen.findByTestId("run-form", {}, { timeout: 5_000 });
const runButton = async () => within(await form()).getByRole("button", { name: "Run" });
/** The draft is open for editing (its save state is in the head): Run on Draft saves it first. */
const editing = () => waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
async function toRun(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("tab", { name: "Run" }, { timeout: 5_000 }));
}

test("a manual start's fields run the live version in place: a card streams its steps, and the page stays", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.manual", TOPIC);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const f = await form();
  expect(within(f).getByTestId("run-to")).toHaveTextContent("To: Published v1");
  await user.click(within(f).getByRole("button", { name: "Run" }));
  // A required field is asked for before anything starts.
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);
  await user.type(within(f).getByLabelText(/Topic/), "Spanish");
  await user.click(within(f).getByRole("button", { name: "Run" }));
  const card = await screen.findByTestId("live-run");
  const [start] = fake.requestsTo("/v1/runs", "POST");
  expect(start.body).toEqual({ definition: { kind: "workflow", id: wf.id, version: 1 }, input: { topic: "Spanish" }, test: false });
  expect(start.headers.get("idempotency-key")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(window.location.pathname).not.toMatch(/^\/runs\//);
  expect(within(card).getByRole("link", { name: "Open the run" })).toHaveAttribute("href", expect.stringMatching(/^\/runs\//));
  // The form folds to what the next run sends, with Change input.
  expect(await within(f).findByText("Next run:")).toBeVisible();
  expect(within(f).getByRole("button", { name: "Change input" })).toBeVisible();
});

test("a feed fires its trigger once with no input; Run again starts it again from the card", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.watcher", RSS);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await waitFor(async () => expect(await runButton()).toBeEnabled());
  await user.click(await runButton());
  await screen.findByTestId("live-run");
  const trigger = fake.triggers.find((tr) => tr.spec_view.source_node_id === "start")!;
  expect(fake.triggerTests).toEqual([{ triggerId: trigger.id, input: {}, given: false }]);
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);
  const again = await screen.findByRole("button", { name: /^(Run again|Try again with the same input)$/ }, { timeout: 10_000 });
  await user.click(again);
  await waitFor(() => expect(screen.getAllByTestId("live-run")).toHaveLength(2));
  expect(fake.triggerTests).toHaveLength(2);
});

test("a webhook sends the JSON written in the form through its trigger", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.webhook");
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const f = await form();
  const box = within(f).getByLabelText("Payload (JSON)");
  await user.clear(box);
  await waitFor(async () => expect(await runButton()).toBeEnabled());
  await user.click(await runButton());
  expect(await within(f).findByText(/Write a JSON object/)).toBeVisible();
  await user.type(box, '{{"message": "hello"}');
  await user.click(await runButton());
  await screen.findByTestId("live-run");
  const trigger = fake.triggers.find((tr) => tr.spec_view.source_node_id === "start")!;
  expect(fake.triggerTests).toEqual([{ triggerId: trigger.id, input: { message: "hello" }, given: true }]);
});

test("an email trigger cannot be run by hand: Run is off with the reason", async () => {
  const fake = new FakeApi();
  const wf = published(fake, "trigger.email");
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const button = await runButton();
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleDescription("This trigger starts only when a message or event arrives.");
});

test("only the live version's trigger is fired: an older version's row leaves Run off", async () => {
  const fake = new FakeApi();
  const wf = published(fake, "trigger.watcher", RSS);
  const trigger = fake.triggers.find((tr) => tr.spec_view.source_node_id === "start")!;
  trigger.target = { ...trigger.target, version: 0 };
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  // Read again each time: while the triggers are read the button carries its reason line, then not.
  await waitFor(async () => expect(await runButton()).toHaveAccessibleDescription("This workflow's published version has no trigger yet, so it cannot run now. Reload the page in a moment."));
  expect(await runButton()).toBeDisabled();
});

test("with unpublished changes, the live version's entry decides, not the next version's draft", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.watcher", RSS);
  fake.workflows.row(wf.id)!.graph = graphWith("trigger.email") as never;
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await waitFor(async () => expect(await runButton()).toBeEnabled());
  await user.click(await runButton());
  await screen.findByTestId("live-run");
  expect(fake.triggerTests).toHaveLength(1);
});

test("whoever only uses it runs nothing from here and is told so; a never-published draft has Draft only", async () => {
  const fake = new FakeApi();
  const wf = published(fake, "trigger.manual", {}, "viewer");
  const first = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  expect(await screen.findByTestId("run-not-allowed", {}, { timeout: 5_000 })).toBeVisible();
  expect(screen.queryByTestId("run-target")).toBeNull();
  first.unmount();

  const fresh = new FakeApi();
  const d = draft(fresh, "trigger.watcher", RSS);
  await renderSignedIn(fresh, () => <WorkflowPage workflowId={d.id} {...FAST} />);
  const user = userEvent.setup();
  await toRun(user);
  expect(within(await form()).getByTestId("run-to")).toHaveTextContent("To: Draft");
  expect(screen.queryByTestId("run-target")).toBeNull();
});

test("a draft's run of a feed saves first and uses the feed's own item, with the card in place", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = draft(fake, "trigger.watcher", RSS);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editing();
  await toRun(user);
  await user.click(await runButton());
  await screen.findByTestId("live-run");
  expect(fake.workflowTestRuns).toEqual([{ workflowId: wf.id, body: {} }]);
  expect(window.location.pathname).not.toMatch(/^\/runs\//);
});

test("a draft's run says why the feed gave no sample, and starts nothing", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.feedFailure = "egress.host_not_allowed";
  const wf = draft(fake, "trigger.watcher", RSS);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editing();
  await toRun(user);
  await user.click(await runButton());
  expect(await screen.findByTestId("test-run-sample-failed")).toHaveTextContent(/^Could not fetch a sample from the trigger: /);
  expect(screen.queryByTestId("live-run")).toBeNull();
});

test("a draft's webhook asks for the input as JSON and sends it as given", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = draft(fake, "trigger.webhook");
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editing();
  await toRun(user);
  const box = await within(await form()).findByLabelText("Input for the test run (JSON)");
  await user.clear(box);
  await user.type(box, '{{"message": "hi"}');
  await user.click(await runButton());
  await screen.findByTestId("live-run");
  expect(fake.workflowTestRuns.map((r) => r.body)).toEqual([{ input: { message: "hi" }, input_source: "given" }]);
});

test("the target Published | Draft switches what Run starts and the form's frame", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.watcher", RSS);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const group = await screen.findByRole("radiogroup", { name: "Run which version" }, { timeout: 5_000 });
  await user.click(within(group).getByRole("radio", { name: "Draft" }));
  const f = await form();
  expect(f).toHaveAttribute("data-target", "draft");
  expect(within(f).getByTestId("run-to")).toHaveTextContent("To: Draft");
  await user.click(await runButton());
  await screen.findByTestId("live-run");
  expect(fake.workflowTestRuns).toHaveLength(1);
  expect(fake.triggerTests).toHaveLength(0);
});

test("the canvas marks a run's path: done steps, and what it never reached stays waiting, read as Not reached once over (oaf-ui#175)", () => {
  const graph = graphWith("trigger.manual");
  const at = "2026-12-14T10:00:00Z";
  const events = [
    { seq: 1, type: "run.step.started", time: at, payload: { node_id: "start", step_id: "s1" } },
    { seq: 2, type: "run.step.succeeded", time: at, payload: { step_id: "s1" } },
  ] as never;
  const running = traceStates(graph, { run: { status: "running" } as never, events });
  expect(running).toEqual({ start: "done", notify: "waiting" });
  expect([...notReached(running, false)]).toEqual([]);
  // Over: never "Skipped" for a step it did not reach; the page says "Not reached", as the run page does.
  const over = traceStates(graph, { run: { status: "failed" } as never, events });
  expect(over).toEqual({ start: "done", notify: "waiting" });
  expect([...notReached(over, true)]).toEqual(["notify"]);
});

test("Skipped is only a step the run skipped (run.step.skipped)", () => {
  const graph = graphWith("trigger.manual");
  const at = "2026-12-14T10:00:00Z";
  const events = [
    { seq: 1, type: "run.step.started", time: at, payload: { node_id: "start", step_id: "s1" } },
    { seq: 2, type: "run.step.succeeded", time: at, payload: { step_id: "s1" } },
    { seq: 3, type: "run.step.skipped", time: at, payload: { node_id: "notify", reason: "branch_not_taken" } },
  ] as never;
  const states = traceStates(graph, { run: { status: "succeeded" } as never, events });
  expect(states).toEqual({ start: "done", notify: "skipped" });
  expect([...notReached(states, true)]).toEqual([]);
});

test("the step meta says Not reached for a step the run on the canvas never reached, in the node and in the list", () => {
  const graph = graphWith("trigger.manual");
  const node = graph.nodes.find((n) => n.id === "notify")!;
  const api = { editable: false, graph, kinds: [], onAddAfter: () => undefined, notReached: new Set(["notify"]) };
  render(
    <AddAfterContext.Provider value={api}>
      <StepWithAdd node={node} kind={undefined} problems={[]} state="waiting" mode="readonly" />
      <StepMeta node={node} kind={undefined} problems={[]} state="waiting" mode="readonly" />
    </AddAfterContext.Provider>,
  );
  // One badge, the meta's: the state's own "Waiting" gives way to it.
  expect(screen.getByText("Not reached")).toBeInTheDocument();
  expect(screen.queryByText("Waiting")).toBeNull();
});

test("a reload keeps the runs started here, without their input in storage (oaf-ui#142, A12)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.manual", TOPIC);
  const first = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const f = await form();
  await user.type(within(f).getByLabelText(/Topic/), "Spanish");
  await user.click(within(f).getByRole("button", { name: "Run" }));
  const card = await screen.findByTestId("live-run");
  const runId = card.getAttribute("data-run-id")!;
  // What is kept finds the run again; what it was given is the run's to say, not the tab's storage.
  const stored = Object.keys(sessionStorage).map((k) => sessionStorage.getItem(k) ?? "").find((v) => v.includes(runId))!;
  expect(stored).toBeTruthy();
  expect(stored).not.toContain("Spanish");

  // The reload: the page mounts again in the same tab.
  first.unmount();
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const again = await screen.findByTestId("live-run", {}, { timeout: 5_000 });
  expect(again).toHaveAttribute("data-run-id", runId);
  expect(screen.queryByText(/No runs from here yet/)).toBeNull();
  // Its input comes back from the run itself.
  expect(await screen.findAllByText("topic: Spanish", {}, { timeout: 5_000 })).not.toHaveLength(0);
});

test("after a reload the form is open and empty, and claims nothing of the last run (oaf-ui#271)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.manual", { input_schema: { type: "object", properties: { message: { type: "string", title: "Message" } } } });
  const first = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await user.type(within(await form()).getByLabelText(/Message/), "read it");
  await user.click(await runButton());
  await screen.findByTestId("live-run");
  first.unmount();
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  // The run's card is back with what it was given; the form claims none of it.
  expect(await screen.findByText("message: read it", {}, { timeout: 5_000 })).toBeVisible();
  const f = await form();
  expect(within(f).queryByText("Next run:")).toBeNull();
  expect(within(f).getByLabelText(/Message/)).toHaveValue("");
  expect(f).not.toHaveTextContent("read it");
});

test("the folded line is what Run sends, not the last run's input, and a missing field opens the form (oaf-ui#271)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.manual", TOPIC);
  const first = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await user.type(within(await form()).getByLabelText(/Topic/), "Spanish");
  await user.click(await runButton());
  await screen.findByTestId("live-run");
  expect(await within(await form()).findByText("Next run:")).toBeVisible();
  expect(await form()).toHaveTextContent("topic: Spanish");
  first.unmount();
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  // Run again sends the first run's input and folds the form, which itself holds nothing.
  await user.click(await screen.findByRole("button", { name: "Run again" }, { timeout: 10_000 }));
  expect(await within(await form()).findByText("Next run:")).toBeVisible();
  expect(await form()).not.toHaveTextContent("Spanish");
  const sent = () => fake.requestsTo("/v1/runs", "POST").map((r) => (r.body as { input?: unknown }).input);
  expect(sent()).toEqual([{ topic: "Spanish" }, { topic: "Spanish" }]);
  await waitFor(async () => expect(await runButton()).not.toHaveAttribute("aria-busy", "true"));
  await user.click(await runButton());
  expect(within(await form()).getByLabelText(/Topic/)).toBeVisible();
  expect(sent()).toHaveLength(2);
});

test("a step's agent never published is said before the run, and Publish there fixes it (oaf-ui#142, A3)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const reader = fake.draftAgent("Page reader");
  const graph: WorkflowGraph = {
    nodes: [
      { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "read", kind: { slug: "agent.published", version: 1 }, settings: { agent_id: reader.id }, position: { x: 280, y: 0 }, mode: "per_item" },
    ],
    edges: [{ from_node: "start", from_port: "main", to_node: "read", to_port: "main" }],
  };
  const wf = fake.workflows.draft("Website to CSV", graph);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await toRun(user);
  const notice = await screen.findByTestId("run-agent-unpublished", {}, { timeout: 5_000 });
  expect(notice).toHaveTextContent("“Page reader” is not published yet");
  expect(notice).toHaveTextContent("A run stops at the step that uses it.");
  await user.click(within(notice).getByRole("button", { name: "Publish the agent" }));
  await waitFor(() => expect(screen.queryByTestId("run-agent-unpublished")).toBeNull(), { timeout: 5_000 });
  expect(fake.requestsTo(`/v1/agents/${reader.id}/publish`, "POST")).toHaveLength(1);
});

test("while a new test of the draft runs from Run, the head says Testing, not Last test failed (oaf-ui#142, A11)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = draft(fake, "trigger.manual", TOPIC);
  fake.workflows.lastTests.set(wf.id, { run_id: "run_failed1", outcome: "failed", finished_at: new Date().toISOString() });
  fake.holdRuns = true;
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editing();
  const gate = await screen.findByTestId("publish-test-gate", {}, { timeout: 5_000 });
  expect(gate).toHaveTextContent("Last test failed.");
  await toRun(user);
  const f = await form();
  await user.type(within(f).getByLabelText(/Topic/), "Spanish");
  await user.click(within(f).getByRole("button", { name: "Run" }));
  await screen.findByTestId("live-run");
  await waitFor(() => expect(screen.getByTestId("publish-test-gate")).toHaveTextContent("Testing the draft…"), { timeout: 5_000 });
  expect(screen.getByTestId("publish-test-gate")).not.toHaveTextContent("Last test failed.");
});

// `startRun` names no node, so a published workflow with several form-mode triggers always runs its entry
// with the input it is given: "Start as" must not offer a form trigger that is not the entry (W3, PR 147).
function triggerNode(id: string, slug: string, settings: Record<string, unknown>, y: number) {
  return { id, kind: { slug, version: 1 }, settings, position: { x: 0, y }, mode: "all_items" as const };
}

test("Start as offers the entry among the form triggers, and still the ones that start through their own trigger", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const OTHER = { input_schema: { type: "object", properties: { order: { type: "string", title: "Order" } }, required: ["order"] } };
  const graph: WorkflowGraph = {
    nodes: [
      triggerNode("api", "trigger.api", TOPIC, 0),
      triggerNode("manual", "trigger.manual", OTHER, 120),
      triggerNode("hook", "trigger.webhook", {}, 240),
      { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Done" }, position: { x: 280, y: 0 }, mode: "per_item" },
    ],
    edges: [{ from_node: "api", from_port: "main", to_node: "notify", to_port: "main" }],
  };
  const wf = fake.workflows.draft("Blog to Spanish", graph);
  fake.workflows.publishAsSomebody(wf.id);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const f = await form();
  const startAs = await within(f).findByRole("combobox", { name: "Start as" });
  // The entry (the first API trigger) and the webhook; the manual start with another schema is not offered.
  expect([...(startAs as HTMLSelectElement).options].map((o) => o.value)).toEqual(["api", "hook"]);
  // The form is the entry's, and it starts the entry with that input.
  await user.type(within(f).getByLabelText(/Topic/), "Spanish");
  await user.click(within(f).getByRole("button", { name: "Run" }));
  await screen.findByTestId("live-run");
  const [start] = fake.requestsTo("/v1/runs", "POST");
  expect(start.body).toEqual({ definition: { kind: "workflow", id: wf.id, version: 1 }, input: { topic: "Spanish" }, test: false });
});

test("with several form triggers and nothing else, Start as is not a choice: the entry's form alone", async () => {
  const fake = new FakeApi();
  fake.me.role = "owner";
  const graph: WorkflowGraph = {
    nodes: [
      triggerNode("manual", "trigger.manual", TOPIC, 0),
      triggerNode("called", "trigger.workflow", { input_schema: { type: "object", properties: { order: { type: "string", title: "Order" } } } }, 120),
      { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Done" }, position: { x: 280, y: 0 }, mode: "per_item" },
    ],
    edges: [{ from_node: "manual", from_port: "main", to_node: "notify", to_port: "main" }],
  };
  const wf = fake.workflows.draft("Blog to Spanish", graph);
  fake.workflows.publishAsSomebody(wf.id);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const f = await form();
  expect(within(f).queryByRole("combobox", { name: "Start as" })).toBeNull();
  expect(within(f).getByLabelText(/Topic/)).toBeVisible();
  expect(within(f).queryByLabelText(/Order/)).toBeNull();
});

test("when a test of the draft ends before the service has recorded it, the head reads again until it has, not Last test failed about the one before (test pass, WF-1)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = draft(fake, "trigger.manual", TOPIC);
  fake.workflows.lastTests.set(wf.id, { run_id: "run_failed1", outcome: "failed", finished_at: new Date().toISOString() });
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editing();
  await screen.findByTestId("publish-test-gate", {}, { timeout: 5_000 });
  await toRun(user);
  const f = await form();
  await user.type(within(f).getByLabelText(/Topic/), "Spanish");
  const reads = () => fake.requestsTo(`/v1/workflows/${wf.id}`, "GET").length;
  const before = reads();
  await user.click(within(f).getByRole("button", { name: "Run" }));
  // The run ends and the workflow is read: the service has not recorded the new test yet, so it still says "failed".
  await waitFor(() => expect(screen.getByTestId("live-run")).toHaveTextContent("Done"), { timeout: 8_000 });
  await waitFor(() => expect(reads()).toBeGreaterThan(before), { timeout: 5_000 });
  expect(screen.getByTestId("publish-test-gate")).toHaveTextContent("Last test failed.");
  // Recorded a moment later: the head reads again and drops the gate, with no reload.
  fake.workflows.lastTests.set(wf.id, { run_id: "run_passed2", outcome: "passed", finished_at: new Date().toISOString() });
  await waitFor(() => expect(screen.queryByTestId("publish-test-gate")).toBeNull(), { timeout: 8_000 });
});

test("while the published version's triggers are read, Run says why it waits; a press starts nothing", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake, "trigger.watcher", RSS);
  let release!: () => void;
  const gate = new Promise<void>((go) => (release = go));
  fake.on("GET", "/v1/triggers", async (req) => {
    await gate;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await waitFor(async () => expect(await runButton()).toHaveAccessibleDescription("Wait while this workflow's triggers are read."));
  expect(await runButton()).toHaveAttribute("aria-disabled", "true");
  await user.click(await runButton());
  expect(fake.triggerTests).toHaveLength(0);
  release();
  await waitFor(async () => expect(await runButton()).not.toHaveAttribute("aria-disabled"));
});
