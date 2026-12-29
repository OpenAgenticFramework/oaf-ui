// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, render, screen, waitFor, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { E1_GRAPH, e1Script, plantE1Run } from "../../api/fake.workflowRuns";
import { createI18n } from "../../i18n";
import words from "../../i18n/lazy/runPage.json";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { chooseStep, openRunDetails, openTimeline } from "./runPage.testing";
import { RunProgress } from "./WorkflowRunView";

const POLL = 5;
/** Under a loaded runner the canvas takes a while to draw: every wait gets the same wider budget. */
const WAIT = { timeout: 8000 };
const NODES = ["intake", "triage", "urgent", "sign_off", "notify", "reply"];

/** Every node's state on the canvas, as `data-state` on its frame. */
function frameStates(): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const el of document.querySelectorAll("[data-node][data-state]")) {
    if (el.closest("[data-testid=node-run-panel]")) continue;
    out[el.getAttribute("data-node")!] = el.getAttribute("data-state");
  }
  return out;
}

/** Every combination of node states the canvas showed, newest last. */
function watchFrames(): { seen: string[]; stop(): void } {
  const seen: string[] = [];
  const record = () => {
    const s = frameStates();
    if (Object.keys(s).length === 0) return;
    const entry = NODES.map((n) => `${n}:${s[n]}`).join(" ");
    if (seen.at(-1) !== entry) seen.push(entry);
  };
  const observer = new MutationObserver(record);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true });
  return { seen, stop: () => observer.disconnect() };
}

async function openStep(_user: ReturnType<typeof userEvent.setup>, name: string) {
  // The step is chosen from the right panel's Timeline tab (runs step 2, C4b); its panel is the right panel.
  const panel = await chooseStep(name);
  await waitFor(() => expect(panel).toHaveAttribute("data-node", name), WAIT);
  return screen.getByRole("region", { name });
}

test("test_exit_check_run_lights_up_and_each_node_opens", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  // Played as far as the approval's wait; the rest is added once the wait has been seen, so the test
  // does not depend on how fast the polls are drawn.
  const { runId, actionId } = plantE1Run(fake, { until: "waiting" });
  const watch = watchFrames();
  // And held where it is until the graph is drawn, so the canvas is there before the first step.
  fake.holdRuns = true;
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(frameStates().intake).toBe("waiting"), WAIT);
  fake.holdRuns = false;
  await waitFor(() => expect(frameStates()).toEqual({ intake: "done", triage: "done", urgent: "done", sign_off: "waiting_for_person", notify: "waiting", reply: "skipped" }), WAIT);
  fake.continueRun(runId, e1Script(actionId).slice(e1Script(actionId, "waiting").length));
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  await waitFor(() => expect(frameStates()).toEqual({ intake: "done", triage: "done", urgent: "done", sign_off: "done", notify: "done", reply: "skipped" }), WAIT);
  watch.stop();

  // It changed in place as the run went, without a reload: from all waiting, through the approval
  // waiting for a person, to every node done but the branch not taken.
  expect(watch.seen[0]).toBe(NODES.map((n) => `${n}:waiting`).join(" "));
  const waitingAt = watch.seen.findIndex((s) => s.includes("sign_off:waiting_for_person"));
  expect(waitingAt).toBeGreaterThan(0);
  expect(watch.seen.findIndex((s) => s.includes("notify:done"))).toBeGreaterThan(waitingAt);

  // Every node opens, with its start, state and time.
  const user = userEvent.setup();
  for (const name of ["intake", "triage", "urgent", "sign_off", "notify"]) {
    const panel = await openStep(user, name);
    expect(within(panel).getByTestId("node-started")).not.toHaveTextContent("—");
    expect(within(panel).getByTestId("step-place")).toHaveTextContent(/^Step \d of 6Done · /);
  }
  const triage = await openStep(user, "triage");
  // The service sends no tokens on a step's events (review #285 P2-B), and this item names no agent run.
  expect(within(triage).getByTestId("node-tokens")).toHaveTextContent("Not reported");
  expect(within(triage).getByTestId("node-retries")).toHaveTextContent("1");
  const attempts = within(triage).getAllByTestId("node-attempt");
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toHaveTextContent("Item 1");
  expect(attempts[0]).toHaveTextContent("Attempt 1");
  expect(attempts[0]).toHaveTextContent("The step took longer than its time limit.");
  expect(attempts[0]).toHaveTextContent("It will be tried again.");
  // One box: Output by default, of the attempt that counted (the last).
  expect(within(triage).getByRole("tab", { name: "Output" })).toHaveAttribute("aria-selected", "true");
  await waitFor(() => expect(within(triage).getByTestId("io-output")).toHaveTextContent(/"priority": "high"/), WAIT);
  // Its log lines are the Logs tab's: here their count, and "Show only these".
  await user.click(within(triage).getByTestId("node-show-log"));
  const log = await openTimeline();
  expect(log).toHaveTextContent("Asking the model to sort the ticket");
  expect(within(log).getAllByRole("button").every((b) => b.textContent === "triage")).toBe(true);
  // "Only the selected step" heads the Timeline too: one row while it is on.
  expect(screen.getByTestId("timeline-only")).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByTestId("timeline-only"));

  const reply = await openStep(user, "reply");
  expect(within(reply).getByTestId("node-skip-reason")).toHaveTextContent("Skipped: the run took another branch.");
});

test("while the drawing loads its status is spoken, outside the busy placeholder", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { until: "waiting" });
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on(
    "GET",
    "/v1/node-kinds",
    async (req) => {
      await held;
      return fake.answerUnheld(req);
    },
    100,
  );
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const loading = await screen.findByTestId("workflow-run-loading", {}, WAIT);
  const status = within(loading).getByRole("status");
  await waitFor(() => expect(status).not.toBeEmptyDOMElement());
  // Some screen readers hold back what changes inside a busy part: only the skeleton is in one.
  expect(status.closest("[aria-busy]")).toBeNull();
  expect(loading.querySelector("[aria-busy=true] [data-skeleton]")).not.toBeNull();
  release();
});

test("a node waiting for a person links to its pending action", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { runId, actionId } = plantE1Run(fake, { until: "waiting" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(frameStates().sign_off).toBe("waiting_for_person"), WAIT);
  const panel = await openStep(userEvent.setup(), "sign_off");
  expect(within(panel).getByTestId("node-pending-action")).toHaveAttribute("href", `/runs/pending/${actionId}`);
});

test("test_past_run_opens_read_only_identically", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const live = plantE1Run(fake);
  const past = plantE1Run(fake, { advance: true, workflowId: live.workflowId });
  const first = await renderSignedIn(fake, () => <RunPage runId={live.runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  await waitFor(() => expect(frameStates().notify).toBe("done"), WAIT);
  const liveStates = frameStates();
  const user = userEvent.setup();
  const livePanel = (await openStep(user, "triage")).textContent;
  first.unmount();

  const before = fake.requests.length;
  await renderSignedIn(fake, () => <RunPage runId={past.runId} pollMs={POLL} />);
  await waitFor(() => expect(frameStates().notify).toBe("done"), WAIT);
  expect(frameStates()).toEqual(liveStates);
  // Read-only: no cancel, nothing to drag or connect, and nothing written (signing in aside).
  expect(screen.queryByRole("button", { name: /Cancel/ })).toBeNull();
  expect(document.querySelector("[data-testid=run-canvas] .oaf-canvas")).toHaveAttribute("data-mode", "run");
  const pastPanel = (await openStep(user, "triage")).textContent;
  // The same panel, apart from the clock times the two runs happened at, how long the planted steps took, and the
  // timeline's span, which runs to now and so changes when a minute ends between the two reads.
  const strip = (s: string | null) => (s ?? "").replace(/\d{1,2}:\d{2}:\d{2}(\s?[AP]M)?/g, "").replace(/Done · [\d.]+ s/, "Done").replace(/Timeline, 0 to .*?(?=intake)/g, "Timeline");
  expect(livePanel).toMatch(/Timeline, 0 to .*?intake/);
  expect(strip(pastPanel).split("Attempt")).toEqual(strip(livePanel).split("Attempt"));
  expect(fake.requests.slice(before).filter((r) => r.method !== "GET" && !r.path.startsWith("/v1/auth/"))).toEqual([]);
});

test("test_summary_only_run_says_data_not_kept", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { summaryOnly: true, advance: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(frameStates().notify).toBe("done"), WAIT);
  const panel = await openStep(userEvent.setup(), "triage");
  expect(within(panel).getByTestId("node-data-not-kept")).toHaveTextContent("Data not kept");
  // Timing and attempts are not data and stay; the box says the input and output were not kept.
  expect(within(panel).getAllByTestId("node-attempt")).toHaveLength(2);
  await waitFor(() => expect(fake.requests.some((r) => r.path.endsWith(`/runs/${runId}/steps`))).toBe(true), WAIT);
  expect(within(panel).getByTestId("io-output")).toHaveTextContent("Data not kept");
  expect(within(panel).queryByTestId("node-show-log")).toBeNull();
});

test("test_state_shown_with_icon_and_label_not_colour_alone[run]", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { until: "waiting", advance: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(frameStates().sign_off).toBe("waiting_for_person"), WAIT);
  // The run's words, with the step's time where it has one (as the workflow page's run overlay says them).
  const words: Record<string, RegExp> = { done: /^Done · \d+(\.\d)? s$/, skipped: /^Skipped$/, waiting: /^Waiting$/, waiting_for_person: /^Needs you$/ };
  for (const [node, state] of Object.entries(frameStates())) {
    const frame = document.querySelector(`[data-node="${node}"][data-state]`)!;
    const badges = frame.querySelectorAll(`span[data-state="${state}"]`);
    // One badge per step: the state is said once, in the run's words.
    expect(badges, node).toHaveLength(1);
    expect(badges[0].querySelector("svg[data-icon]"), node).not.toBeNull();
    expect(badges[0].textContent, node).toMatch(words[state!]);
  }
});

test("each step on the run page's diagram says its state with its time, on the drawing and in the list", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  await waitFor(() => expect(frameStates().notify).toBe("done"), WAIT);
  const canvas = screen.getByTestId("run-canvas");
  // The same meta as the workflow page's run overlay (`RunStepMeta`): one per drawn step.
  await waitFor(() => expect(within(canvas).getAllByTestId("run-step")).toHaveLength(NODES.length), WAIT);
  const meta = (root: HTMLElement, node: string) => root.querySelector(`[data-node="${node}"] [data-testid=run-step], [data-node-id="${node}"] [data-testid=run-step]`);
  expect(meta(canvas, "triage")).toHaveTextContent(/^Done · \d+(\.\d)? s$/);
  expect(meta(canvas, "reply")).toHaveTextContent(/^Skipped$/);
  // The list view says the same words.
  await userEvent.setup().click(screen.getByRole("button", { name: "List" }));
  const list = screen.getAllByTestId("run-step");
  expect(list).toHaveLength(NODES.length);
  expect(list.some((el) => /^Done · \d+(\.\d)? s$/.test(el.textContent ?? ""))).toBe(true);
});

test("the steps are not drawn in a card: the section has no border or inset of its own", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const heading = await screen.findByRole("heading", { level: 2, name: "Steps" }, WAIT);
  const section = heading.closest("section")!;
  expect(section).toHaveAttribute("aria-labelledby", heading.id);
  expect(section.className).not.toMatch(/\b(border|rounded-|p-\d|bg-surface)\b/);
});

test("a failed test run of a draft is drawn from its snapshot, the failed step red, its input, output and error in its panel", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  fake.workflows.freezeForTest(workflowId, "wts_9");
  const runId = fake.plantWorkflowRun({
    workflowId,
    version: null,
    testSnapshotId: "wts_9",
    advance: true,
    script: [
      {
        status: "running",
        events: [
          { type: "run.step.started", payload: { step_id: "s1", node_id: "intake", attempt: 1, input: [{ subject: "Refund now" }] } },
          { type: "run.step.succeeded", payload: { step_id: "s1", node_id: "intake", attempt: 1, output: [{ subject: "Refund now", api_key: "sk-live-123" }] } },
          { type: "run.step.started", payload: { step_id: "s2", node_id: "triage", item_index: 0, attempt: 1, input: [{ subject: "Refund now" }] } },
          { type: "run.log.appended", payload: { line: "oaf-box: stopping with exit 70: broker.request_form_refused: PUT /v1/files/f1 (HTTP 403)" } },
          { type: "run.box.exited", payload: { reason: "exit 70" } },
        ],
      },
      { status: "failed", events: [{ type: "run.run.failed", payload: { reason: "box_exited" } }] },
    ],
  });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(frameStates()).toEqual({ intake: "done", triage: "failed", urgent: "waiting", sign_off: "waiting", notify: "waiting", reply: "waiting" }), WAIT);
  expect(fake.requests.some((r) => r.path === `/v1/workflows/${workflowId}/test-snapshots/wts_9`)).toBe(true);
  // A node the run never reached says so, rather than "Waiting".
  const urgent = document.querySelector('[data-node="urgent"][data-state]') as HTMLElement;
  expect(within(urgent).getByText("Not reached")).toBeInTheDocument();

  // The banner names the step, in its title when the code has no words (then not again in the technical layer);
  // the box's own log line is never its words (only catalogued words are).
  expect(within(screen.getByTestId("run-failure")).getByText("This run failed at step triage.")).toHaveClass("font-semibold");
  // The two layers of proposal §4.6 (oaf-ui#129): catalogued words in the banner's body, for everyone;
  // the folded technical details (the step is in the title already); Copy report among the actions.
  const banner = screen.getByTestId("run-failure");
  expect(banner).not.toHaveTextContent("broker.request_form_refused");
  expect(within(banner).queryByTestId("run-failure-cause")).toBeNull();
  const technical = within(banner).getByTestId("banner-technical");
  expect(technical).not.toHaveAttribute("open");
  expect(within(technical).queryByTestId("run-failed-step")).toBeNull();
  expect(within(banner).getByRole("button", { name: "Copy report" })).toBeVisible();

  // The log shows the log line and labels the box stopping, with its reason.
  const timeline = await openTimeline();
  expect(timeline).toHaveTextContent("oaf-box: stopping with exit 70");
  expect(timeline).toHaveTextContent("The run's workspace stopped");
  expect(timeline).not.toHaveTextContent("run.box.exited");

  const user = userEvent.setup();
  const intake = await openStep(user, "intake");
  await user.click(within(intake).getByRole("tab", { name: "Input" }));
  // The panel scrolls, so a keyboard reaches it, and it is named by its tab.
  const inputBox = within(intake).getByRole("tabpanel", { name: "Input" });
  expect(inputBox).toHaveAttribute("tabindex", "0");
  expect(inputBox).toHaveTextContent('"subject": "Refund now"');
  await user.click(within(intake).getByRole("tab", { name: "Output" }));
  // A credential-named field is masked, on screen and in what Copy copies.
  expect(within(intake).getByTestId("io-output")).not.toHaveTextContent("sk-live-123");
  expect(within(intake).getByTestId("io-output")).toHaveTextContent('"api_key": "••••••"');
});

test("a per-item node with items left shows running n of m, on the canvas and in its panel", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const runId = fake.plantWorkflowRun({
    workflowId,
    version: 1,
    advance: true,
    script: [
      // Each item's agent run started; item 1's ended, and the run waits on item 2's (review #286 P2).
      {
        status: "waiting",
        events: [
          { type: "run.step.started", payload: { step_id: "s_0", node_id: "triage", item_index: 0, attempt: 1 } },
          { type: "run.child.started", payload: { child_run_id: "run_item_0", awaited: true } },
          { type: "run.step.waiting", payload: { step_id: "s_0", node_id: "triage", kind: "children" } },
          { type: "run.step.started", payload: { step_id: "s_1", node_id: "triage", item_index: 1, attempt: 1 } },
          { type: "run.child.started", payload: { child_run_id: "run_item_1", awaited: true } },
          { type: "run.step.waiting", payload: { step_id: "s_1", node_id: "triage", kind: "children" } },
          { type: "run.run.waiting", payload: { wait_kind: "child", child_run_id: "run_item_0" } },
          { type: "run.child.resolved", payload: { child_run_id: "run_item_0", outcome: "succeeded" } },
          { type: "run.run.resumed", payload: { wait_kind: "child" } },
          { type: "run.run.waiting", payload: { wait_kind: "child", child_run_id: "run_item_1" } },
          { type: "run.step.succeeded", payload: { step_id: "s_0", node_id: "triage", attempt: 1, output: [{}] } },
        ],
      },
    ],
  });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(frameStates().triage).toBe("running"), WAIT);
  const node = document.querySelector('[data-node="triage"][data-state]')!;
  await waitFor(() => expect(within(node as HTMLElement).getByTestId("node-items")).toHaveTextContent("1 of 2 items"), WAIT);
  const panel = await openStep(userEvent.setup(), "triage");
  expect(within(panel).getByTestId("node-progress")).toHaveTextContent("1 of 2 items");
});

test("only the node whose step owns the pending action waits for a person", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const runId = fake.plantWorkflowRun({
    workflowId,
    version: 1,
    advance: true,
    script: [
      {
        status: "waiting",
        events: [
          { type: "run.step.started", payload: { step_id: "stp_a", node_id: "sign_off", attempt: 1 } },
          { type: "run.step.started", payload: { step_id: "stp_b", node_id: "reply", item_index: 0, attempt: 1 } },
          { type: "run.run.waiting", payload: { wait_kind: "pending_action", pending_action_id: "pact_owner" } },
        ],
      },
    ],
  });
  fake.plantPendingAction({ id: "pact_owner", kind: "workflow_approval", run_id: runId, step_id: "stp_a", created_by_run: runId });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(frameStates().sign_off).toBe("waiting_for_person"), WAIT);
  expect(frameStates().reply).toBe("running");
  const reply = await openStep(userEvent.setup(), "reply");
  expect(within(reply).queryByTestId("node-pending-action")).toBeNull();
});

test("a failed listRunSteps shows an error with a retry, not an empty list", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  fake.runStepsFailures = 1;
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(frameStates().notify).toBe("done"), WAIT);
  const user = userEvent.setup();
  const panel = await openStep(user, "triage");
  const failure = await within(panel).findByTestId("node-steps-error", undefined, WAIT);
  expect(failure).toHaveTextContent("This step's details could not be read.");
  await user.click(within(failure).getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(within(panel).queryByTestId("node-steps-error")).toBeNull(), WAIT);
  expect(within(panel).getByRole("tab", { name: "Output" })).toBeInTheDocument();
});

test("a run of a template whose steps overlap is laid out, one step beside the next (oaf-ui#142, A10)", async () => {
  // "Website to CSV" saves its five steps 220 px apart, narrower than a 224 px step.
  const nodes = ["start", "pages", "read", "table", "save"].map((id, i) => ({ id, kind: { slug: "code.run", version: 1 }, settings: {}, position: { x: i * 220, y: 0 }, mode: "all_items" }));
  const edges = nodes.slice(1).map((n, i) => ({ from_node: nodes[i].id, from_port: "main", to_node: n.id, to_port: "main" }));
  const { runGraphOf } = await import("./WorkflowRunView");
  const { overlappingNodes } = await import("../m15/placement");
  const drawn = runGraphOf({ nodes, edges } as never);
  expect(overlappingNodes(drawn).size).toBe(0);
  const xs = drawn.nodes.map((n) => n.position.x);
  expect([...xs].sort((a, b) => a - b)).toEqual(xs);
});

test("a workflow run that kept a file and gave no answer does not say it ended without one (oaf-ui#142, A10)", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  // Its output is items, not an answer; what it made is the file.
  const state = fake.runs.get(runId)!;
  for (const entry of state.script) for (const e of entry.events) if (e.type === "run.output.produced") e.payload = { items: [{ rows: 3 }] };
  (state.run as { output: unknown }).output = { items: [{ rows: 3 }] };
  fake.plantRunFile(runId, { name: "table.csv", size: 200 });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={5} />);
  // What it made is in the run summary's files (runs step 2: one place for files).
  const summary = await openRunDetails();
  await waitFor(() => expect(within(summary).getByRole("region", { name: "Files" })).toHaveTextContent("table.csv"), WAIT);
  expect(screen.queryByText("This run ended without an answer.")).toBeNull();
});

test("a step whose agent is not published names the cause and the fix in the banner's title (oaf-ui#144, A3)", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const words = "The agent this step calls has no published version this run can use. Publish it, or choose an agent that is published, then run the test again.";
  // The events of the real run (second login pass): the step's own code is the run's `status_reason`.
  const runId = fake.plantWorkflowRun({
    workflowId,
    version: 1,
    advance: true,
    script: [
      {
        status: "running",
        events: [
          { type: "run.step.started", payload: { step_id: "s1", node_id: "intake", attempt: 1 } },
          { type: "run.step.succeeded", payload: { step_id: "s1", node_id: "intake", attempt: 1, output: [{}] } },
          { type: "run.step.started", payload: { step_id: "s2", node_id: "triage", attempt: 1 } },
          { type: "run.step.failed", payload: { step_id: "s2", will_retry: false, error: { code: "agent_not_pinned", message: words } } },
          { type: "run.engine.failed", payload: { code: "agent_not_pinned", step_id: "s2" } },
        ],
      },
      { status: "failed", events: [{ type: "run.run.failed", payload: { reason: "agent_not_pinned", step_id: "s2" } }] },
    ],
  });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const banner = await screen.findByTestId("run-failure", {}, WAIT);
  expect(within(banner).getByText("This step's agent is not published. Publish it, then run again.")).toBeVisible();
  expect(banner).not.toHaveTextContent("Something went wrong");
  // What to do is in the catalogue's words, not "tell whoever runs OAF"; the step's free text is never shown.
  expect(banner).not.toHaveTextContent("tell whoever runs OAF");
  expect(within(banner).getByText("Fix that step, then run it again.")).toBeVisible();
  expect(banner).not.toHaveTextContent(words);
  expect(within(banner).getByTestId("banner-technical")).toHaveTextContent("agent_not_pinned");
});

test("a step the model provider failed reads the catalogue's words, with its code for support, never the provider's text", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const raw = "upstream 401: invalid api key sk-live-999";
  const runId = fake.plantWorkflowRun({
    workflowId,
    version: 1,
    advance: true,
    script: [
      {
        status: "running",
        events: [
          { type: "run.step.started", payload: { step_id: "s1", node_id: "intake", attempt: 1 } },
          { type: "run.step.failed", payload: { step_id: "s1", will_retry: false, error: { code: "engine.llm_error", message: raw } } },
          { type: "run.box.exited", payload: { reason: raw } },
        ],
      },
      { status: "failed", events: [{ type: "run.run.failed", payload: { reason: "step_failed" } }] },
    ],
  });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const banner = await screen.findByTestId("run-failure", {}, WAIT);
  await waitFor(() => expect(within(banner).getByText("The model provider returned an error. Try again, or check the model's connection.")).toBeVisible(), WAIT);
  await waitFor(() => expect(within(banner).getByTestId("run-failure-code")).toHaveTextContent("engine.llm_error"), WAIT);
  expect(banner).not.toHaveTextContent("sk-live-999");
  // A box's reason that is not a code is not shown as it came on the timeline either.
  expect(await openTimeline()).not.toHaveTextContent("sk-live-999");
});

type NodeState = "waiting" | "running" | "done" | "failed" | "skipped" | "waiting_for_person";

function progressOf(i18n: ReturnType<typeof createI18n>, states: Record<string, NodeState>, over: boolean) {
  return (
    <I18nextProvider i18n={i18n}>
      <RunProgress states={states} over={over} />
    </I18nextProvider>
  );
}

test("a moving workflow run shows Step n of m from the steps that settled, and says the end once", async () => {
  const i18n = createI18n("en");
  i18n.addResourceBundle("en", "translation", words.en, true, false);
  const { rerender } = render(progressOf(i18n, { a: "done", b: "running", c: "waiting", d: "waiting" }, false));
  const bar = screen.getByRole("progressbar", { name: "How far the run has got" });
  expect(bar).toHaveAttribute("aria-valuenow", "25");
  expect(bar).toHaveAttribute("aria-valuetext", "Step 2 of 4 · 25 %");
  rerender(progressOf(i18n, { a: "done", b: "done", c: "skipped", d: "done" }, true));
  expect(bar).toHaveAttribute("aria-valuenow", "100");
  await act(async () => new Promise((r) => setTimeout(r, 10)));
  expect(screen.getByRole("status")).toHaveTextContent("The run has ended");
});

test("a workflow run that was already over when the page opened shows no progress bar", () => {
  render(progressOf(createI18n("en"), { a: "done", b: "failed" }, true));
  expect(screen.queryByRole("progressbar")).toBeNull();
});

test("a phone opens on the drawing, the List one press away (wave 2 M2)", { timeout: 30_000 }, async () => {
  const real = window.matchMedia;
  // Every query matches: a phone's width.
  window.matchMedia = ((query: string) => ({ matches: true, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as typeof window.matchMedia;
  try {
    const fake = new FakeApi();
    const { runId } = plantE1Run(fake, { advance: true });
    await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
    await waitFor(() => expect(screen.getByTestId("run-canvas")).toBeInTheDocument(), WAIT);
    expect(screen.getByRole("button", { name: "Drawing" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "false");
  } finally {
    window.matchMedia = real;
  }
});

test("an agent step shows its agent's avatar on its Timeline row and in the step's head, and names the agent", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Lead triage" });
  const graph = { ...E1_GRAPH, nodes: E1_GRAPH.nodes.map((n) => (n.id === "triage" ? { ...n, kind: { slug: "agent.published", version: 1 }, settings: { agent_id: agent.id } } : n)) };
  const workflowId = fake.workflows.draft("Support intake", graph).id;
  fake.workflows.publishAsSomebody(workflowId);
  const { runId } = plantE1Run(fake, { workflowId });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const panel = await chooseStep("triage");
  // The Timeline row: the agent's avatar before the step's name; the other steps keep their name alone.
  const rows = screen.getAllByTestId("timeline-row");
  const row = rows.find((el) => el.getAttribute("data-node") === "triage")!;
  expect(within(within(row).getByTestId("agent-avatar")).getByTestId("agent-avatar-robot")).toBeInTheDocument();
  expect(within(rows.find((el) => el.getAttribute("data-node") === "intake")!).queryByTestId("agent-avatar")).toBeNull();
  // The step's head: the same avatar, and the agent by name ("Agent · Lead triage").
  const head = screen.getByRole("heading", { level: 2, name: "triage" }).parentElement!;
  expect(within(head).getByTestId("agent-avatar")).toHaveAttribute("data-hue", within(row).getByTestId("agent-avatar").getAttribute("data-hue"));
  await waitFor(() => expect(head).toHaveTextContent("Lead triage"), WAIT);
  expect(panel).toBeInTheDocument();
});
