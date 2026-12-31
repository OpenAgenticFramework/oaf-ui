// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * OpenAgenticFramework#594: an idle assistant conversation is not work waiting on a person.
 *
 * The runs are planted the way M9 stores them (`FakeApi.plantAssistantRun`): the definition names the
 * one assistant, not the conversation, so every link asserted here was found by the run's id.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import RunsList from "./RunsList";
import { conversationPath, waitHintOf } from "./conversationRun";
import { e1Script, plantE1Run } from "../../api/fake.workflowRuns";

const POLL = 5;

/** The run's next step: one event in its stream, its status still `waiting`. */
function stillWaiting(fake: FakeApi, runId: string, type: string, actionId: string) {
  fake.runs.get(runId)!.script.push({ status: "waiting", events: [{ type, payload: { pending_action_id: actionId } }] });
}

function rows() {
  return within(screen.getByRole("table", { name: "Runs" })).getAllByRole("row").slice(1);
}

test("a paused assistant run reads as a conversation and links to it, never as waiting for a person", async () => {
  const fake = new FakeApi();
  // Another conversation of the same person first, so the match is on the run and not the first row.
  fake.plantAssistantRun({ mode: "build_agent" });
  const { runId, conversationId } = fake.plantAssistantRun({ mode: "build_agent", paused: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const status = await screen.findByTestId("run-status");
  await waitFor(() => expect(status).toHaveAttribute("data-conversation", "idle"));
  expect(status).toHaveAttribute("data-run-status", "waiting");
  expect(within(status).getByText("Waiting for a message")).toBeVisible();
  const notice = await screen.findByTestId("run-waiting-on");
  expect(notice).toHaveAttribute("data-waiting-on", "conversation");
  await waitFor(() => expect(notice).toHaveTextContent("Conversation: paused. It resumes when you write."));
  expect(within(notice).getByRole("link", { name: "Open the conversation" })).toHaveAttribute("href", `/agents/build/${conversationId}`);
  expect(document.body).not.toHaveTextContent("Needs you");
  // It asked whether the run waits on an open action, by run id.
  const asked = fake.requestsTo("/v1/pending-actions", "GET").map((r) => [r.query.get("run_id"), r.query.get("status")]);
  expect(asked).toContainEqual([runId, "open"]);
  // And looked the conversation up narrowed to the mode the run was started with.
  expect(fake.requestsTo("/v1/assistant/conversations", "GET").at(-1)!.query.get("mode")).toBe("build_agent");
});

test("a waiting assistant run with an open pending action still waits for a person, answered on the page", async () => {
  const fake = new FakeApi();
  const { runId, actionId } = fake.plantAssistantRun({ mode: "change_agent", action: { subject: "Change the schedule" } });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const notice = await screen.findByTestId("run-waiting-on");
  expect(notice).toHaveAttribute("data-waiting-on", "person");
  // What it asks is answered right here (oaf-ui#108), not on another page.
  expect(await within(notice).findByRole("heading", { name: "Change the schedule" })).toBeVisible();
  expect(within(notice).getByTestId("pending-inline")).toHaveAttribute("data-action", actionId);
  expect(within(notice).getByRole("button", { name: "Approve" })).toBeEnabled();
  const status = screen.getByTestId("run-status");
  expect(within(status).getByText("Needs you")).toBeVisible();
  expect(status).not.toHaveAttribute("data-conversation");
  expect(screen.queryByText("Open the conversation")).toBeNull();
});

test("an agent run waiting on an approval is answered from the top of the page", async () => {
  const fake = new FakeApi();
  const { runId, actionId } = fake.plantWaitingRun();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const notice = await screen.findByTestId("run-waiting-on");
  expect(await within(notice).findByTestId("pending-inline")).toHaveAttribute("data-action", actionId);
  expect(within(notice).getByRole("button", { name: "Reject" })).toBeEnabled();
  expect(within(screen.getByTestId("run-status")).getByText("Needs you")).toBeVisible();
});

test("an action raised while the page is open turns the conversation into a wait on a person, and back once answered", async () => {
  const fake = new FakeApi();
  const { runId } = fake.plantAssistantRun({ mode: "change_agent" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-waiting-on")).toHaveAttribute("data-waiting-on", "conversation"));

  // The run stays `waiting`; only its stream says an action was raised.
  const actionId = fake.plantPendingAction({ kind: "assistant_change", run_id: runId, created_by_run: runId });
  stillWaiting(fake, runId, "run.pending_action.created", actionId);
  await waitFor(() => expect(screen.getByTestId("run-waiting-on")).toHaveAttribute("data-waiting-on", "person"));
  expect(await within(screen.getByTestId("run-waiting-on")).findByTestId("pending-inline")).toHaveAttribute("data-action", actionId);

  // Answered elsewhere, still `waiting` (the assistant's next message is what it waits for now).
  fake.pendingActions.find((a) => a.id === actionId)!.status = "approved";
  stillWaiting(fake, runId, "run.pending_action.approved", actionId);
  await waitFor(() => expect(screen.getByTestId("run-waiting-on")).toHaveAttribute("data-waiting-on", "conversation"));
  expect(screen.queryByTestId("pending-inline")).toBeNull();
});

test("somebody else's conversation gets the wording without a link, and never 'your'", async () => {
  const fake = new FakeApi();
  const { runId } = fake.plantAssistantRun({ userId: "usr_other" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const notice = await screen.findByTestId("run-waiting-on");
  await waitFor(() => expect(notice).toHaveTextContent("Conversation: waiting for the next message."));
  expect(within(notice).queryByRole("link")).toBeNull();
});

test("until the pending-action answer is in, or if it is refused, the run keeps M09's own word", async () => {
  const fake = new FakeApi();
  const { runId } = fake.plantAssistantRun();
  fake.failNext("GET", "/v1/pending-actions", 500, "internal.error");
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const status = await screen.findByTestId("run-status");
  await waitFor(() => expect(fake.requestsTo("/v1/pending-actions", "GET").length).toBeGreaterThan(0));
  // Let the refused answer land and the run poll a few more times: nothing asks again, nothing guesses.
  await new Promise((r) => setTimeout(r, 50));
  expect(within(status).getByText("Needs you")).toBeVisible();
  expect(status).not.toHaveAttribute("data-conversation");
  expect(screen.queryByTestId("run-waiting-on")).toBeNull();
});

test("the runs list labels idle assistant conversations as conversations, and keeps a real wait as one", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Report bot" });
  const waiting = fake.plantWaitingRun({ agentId: agent.id });
  const idle = fake.plantAssistantRun({ paused: true });
  const asking = fake.plantAssistantRun({ action: { subject: "Publish Report bot" } });
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(3));

  const row = (id: string) => rows().find((r) => r.getAttribute("data-run-id") === id)!;
  await waitFor(() => expect(within(row(idle.runId)).getByText("Waiting for a message")).toBeVisible());
  // Titled as a conversation with the assistant, started in Chat.
  expect(within(row(idle.runId)).getByTestId("run-title")).toHaveTextContent(/^Assistant · Chat · /);
  expect(within(row(idle.runId)).queryByText("Needs you")).toBeNull();
  expect(row(idle.runId).querySelector("[data-run-status]")).toHaveAttribute("data-run-status", "waiting");

  // An assistant run with an open card, and an agent run waiting on an approval, both wait on a person.
  await waitFor(() => expect(fake.requestsTo("/v1/pending-actions", "GET").some((r) => r.query.get("run_id") === asking.runId)).toBe(true));
  expect(within(row(asking.runId)).getByText("Needs you")).toBeVisible();
  // Every waiting run is asked (oaf-ui#142, A2): "Needs you" only with a request open for a person.
  await waitFor(() => expect(fake.requestsTo("/v1/pending-actions", "GET").some((r) => r.query.get("run_id") === waiting.runId)).toBe(true));
  expect(within(row(waiting.runId)).getByText("Needs you")).toBeVisible();

  await userEvent.setup().click(row(idle.runId).querySelector<HTMLElement>(`a[href="/runs/${idle.runId}"]`)!);
  expect(window.location.pathname).toBe(`/runs/${idle.runId}`);
});

test("each conversation mode leads to where it is carried on", () => {
  expect(conversationPath({ id: "asc_1", mode: "build_agent" })).toBe("/agents/build/asc_1");
  expect(conversationPath({ id: "asc_1", mode: "change_agent" })).toBe("/agents/build/asc_1");
  expect(conversationPath({ id: "asc_1", mode: "build_workflow" })).toBe("/workflows/build/asc_1");
  expect(conversationPath({ id: "asc_1", mode: "change_workflow" })).toBe("/workflows/build/asc_1");
  expect(conversationPath({ id: "asc_1", mode: "onboarding" })).toBe("/");
  expect(conversationPath({ id: "asc_1", mode: "explain" })).toBeNull();
  expect(conversationPath({ id: "a/b", mode: "build_agent" })).toBe("/agents/build/a%2Fb");
});

test("a workflow run waiting for its step reads Working, and Needs you only with a request open for a person (oaf-ui#142, A2)", async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { until: "waiting", advance: true });
  const step = fake.plantWorkflowRun({
    workflowId,
    version: 1,
    // E1 to its agent step, which waits on its agent run (`run.run.waiting`, `wait_kind: "child"`, review #286 P2).
    script: e1Script("pact_none").slice(0, 4),
    advance: true,
  });
  await renderSignedIn(fake, () => <RunsList />);
  await waitFor(() => expect(rows()).toHaveLength(2));
  const row = (id: string) => rows().find((r) => r.getAttribute("data-run-id") === id)!;
  await waitFor(() => expect(row(step).querySelector("[data-waiting-on]")).toHaveAttribute("data-waiting-on", "step"));
  expect(within(row(step)).getByText("Working")).toBeVisible();
  expect(within(row(step)).queryByText("Needs you")).toBeNull();
  // Its waiting steps' runs were asked too: an approval a step asks for belongs to the step's run.
  expect(fake.requestsTo("/v1/runs", "GET").some((r) => r.query.get("parent_run_id") === step && r.query.get("status") === "waiting")).toBe(true);
  // The E1 run at its approval keeps "Needs you".
  const other = rows().find((r) => r.getAttribute("data-run-id") !== step)!;
  await waitFor(() => expect(within(other).getByText("Needs you")).toBeVisible());
});

test("the wait hint reads the run's own waiting event", () => {
  expect(waitHintOf([{ type: "run.run.waiting", payload: { wait_kind: "child" } }])).toBe("step");
  expect(waitHintOf([{ type: "run.run.waiting", payload: { wait_kind: "pending_action", pending_action_id: "pact_1" } }])).toBe("person");
  expect(waitHintOf([{ type: "run.run.waiting", payload: { pending_action_id: "pact_1" } }])).toBe("person");
  expect(waitHintOf([{ type: "run.run.started", payload: {} }])).toBeUndefined();
});

test("a workflow run waiting on its agent step's approval answers it on the run page (oaf-ui#157)", async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { until: "waiting", advance: true });
  const workflowRun = fake.plantWorkflowRun({ workflowId, version: 1, script: e1Script("pact_none").slice(0, 4), advance: true });
  // The step's agent run waits on an approval: the request belongs to that run, not the workflow's.
  const { runId: stepRun, actionId } = fake.plantWaitingRun({ action: { subject: "Send the weekly report" } });
  Object.assign(fake.runs.get(stepRun)!.run, { parent_run_id: workflowRun, root_run_id: workflowRun, awaited: true, started_by: { kind: "run", id: workflowRun } });
  await renderSignedIn(fake, () => <RunPage runId={workflowRun} pollMs={POLL} />);

  await waitFor(() => expect(within(screen.getByTestId("run-status")).getByText("Needs you")).toBeVisible());
  const notice = await screen.findByTestId("run-waiting-on");
  expect(notice).toHaveAttribute("data-waiting-on", "person");
  expect(await within(notice).findByTestId("pending-inline")).toHaveAttribute("data-action", actionId);
  expect(within(notice).getByRole("heading", { name: "Send the weekly report" })).toBeVisible();
  expect(within(notice).getByRole("button", { name: "Approve" })).toBeEnabled();
  // The workflow's events never tie that agent run to a step: the request is answered, and no step is named.
  expect(within(notice).queryByTestId("run-step-asks")).toBeNull();
});

test("the panel names the agent step that asks, its request is an h2 under the page's h1, and the diagram marks that step Needs you (oaf-ui#157 review)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { until: "waiting", advance: true });
  const workflowRun = fake.plantWorkflowRun({ workflowId, version: 1, script: e1Script("pact_none").slice(0, 4), advance: true });
  const { runId: stepRun } = fake.plantWaitingRun({ action: { subject: "Send the weekly report" } });
  Object.assign(fake.runs.get(stepRun)!.run, { parent_run_id: workflowRun, root_run_id: workflowRun, awaited: true, started_by: { kind: "run", id: workflowRun } });
  // The workflow's stream names the agent run its triage step started, as the service does (`run.child.started`).
  const state = fake.runs.get(workflowRun)!;
  for (const event of [...state.events, ...state.script.flatMap((entry) => entry.events)])
    if (typeof event.payload.child_run_id === "string" && event.payload.child_run_id.startsWith("run_child_stp_triage")) event.payload.child_run_id = stepRun;
  await renderSignedIn(fake, () => <RunPage runId={workflowRun} pollMs={POLL} />);

  const notice = await screen.findByTestId("run-waiting-on");
  const asks = await within(notice).findByTestId("run-step-asks");
  expect(asks).toHaveTextContent("Asked by the step triage.");
  // Named for its step, so the page's list of links says which (visible words "Open the step").
  const open = within(asks).getByRole("link", { name: "Open the step triage" });
  expect(open).toHaveTextContent("Open the step");
  expect(open).toHaveAttribute("href", "?step=triage");
  expect(open).toHaveClass("hit-target");
  const subject = await within(notice).findByRole("heading", { level: 2, name: "Send the weekly report" });
  expect(subject).toBeVisible();
  // Read right after the request's heading (a jump to it hears which step asks next), inside its card.
  expect(subject.compareDocumentPosition(asks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(asks.closest('[data-testid="pending-inline"]')).not.toBeNull();
  // The diagram's triage step waits for a person, not "Working".
  await waitFor(() => expect(document.querySelector('[data-node="triage"][data-state]:not([data-testid=node-run-panel] *)')).toHaveAttribute("data-state", "waiting_for_person"));
  // As a click on its node: the step is chosen and its panel's heading takes focus.
  await user.click(open);
  expect(new URLSearchParams(window.location.search).get("step")).toBe("triage");
  await waitFor(() => expect(document.activeElement).toHaveAccessibleName(/triage/));
  expect(document.activeElement?.tagName).toMatch(/^H[1-6]$/);
  // Pressed again with the step already chosen: it still answers, focus back on the step's heading.
  const heading = document.activeElement;
  open.focus();
  await user.click(open);
  await waitFor(() => expect(document.activeElement).toBe(heading));
});

test("a request held by the second of two parallel agent steps names no step, and neither step reads Needs you (#416b P1-1)", async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { until: "waiting", advance: true });
  const { runId: branchA } = fake.plantWaitingRun({ action: { subject: "Unused" } });
  const { runId: branchB } = fake.plantWaitingRun({ action: { subject: "Send the weekly report" } });
  // Only branch B's agent run asks: branch A's request is answered already.
  for (const action of fake.pendingActions) if (action.run_id === branchA) action.status = "approved";
  const step = (id: string, node: string) => ({ step_id: id, node_id: node, attempt: 1, input: [{ subject: "Refund now" }] });
  const workflowRun = fake.plantWorkflowRun({
    workflowId,
    version: 1,
    script: [
      ...e1Script("pact_none").slice(0, 3),
      {
        status: "waiting",
        events: [
          { type: "run.step.succeeded", payload: { step_id: "stp_intake", node_id: "intake", attempt: 1, output: [{ subject: "Refund now" }] } },
          // The service's order: the commit's children first, then each node's start and wait side by side.
          { type: "run.child.started", payload: { child_run_id: branchA, awaited: true } },
          { type: "run.child.started", payload: { child_run_id: branchB, awaited: true } },
          { type: "run.step.started", payload: step("stp_triage", "triage") },
          { type: "run.step.waiting", payload: { step_id: "stp_triage", node_id: "triage", kind: "children" } },
          { type: "run.step.started", payload: step("stp_urgent", "urgent") },
          { type: "run.step.waiting", payload: { step_id: "stp_urgent", node_id: "urgent", kind: "children" } },
          { type: "run.run.waiting", payload: { wait_kind: "child", child_run_id: branchA } },
        ],
      },
    ],
    advance: true,
  });
  for (const id of [branchA, branchB]) Object.assign(fake.runs.get(id)!.run, { parent_run_id: workflowRun, root_run_id: workflowRun, awaited: true, started_by: { kind: "run", id: workflowRun } });
  await renderSignedIn(fake, () => <RunPage runId={workflowRun} pollMs={POLL} />);

  const notice = await screen.findByTestId("run-waiting-on");
  expect(await within(notice).findByRole("heading", { level: 2, name: "Send the weekly report" })).toBeVisible();
  await waitFor(() => expect(document.querySelector('[data-node="urgent"][data-state]:not([data-testid=node-run-panel] *)')).toHaveAttribute("data-state", "running"));
  expect(within(notice).queryByTestId("run-step-asks")).toBeNull();
  for (const node of ["triage", "urgent"]) expect(document.querySelector(`[data-node="${node}"][data-state]:not([data-testid=node-run-panel] *)`)).not.toHaveAttribute("data-state", "waiting_for_person");
});

test("a press of Open the step is acted on once: going to the agent run and back does not open the step again (#416c P2-1)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { until: "waiting", advance: true });
  const workflowRun = fake.plantWorkflowRun({ workflowId, version: 1, script: e1Script("pact_none").slice(0, 4), advance: true });
  const { runId: stepRun } = fake.plantWaitingRun({ action: { subject: "Send the weekly report" } });
  Object.assign(fake.runs.get(stepRun)!.run, { parent_run_id: workflowRun, root_run_id: workflowRun, awaited: true, started_by: { kind: "run", id: workflowRun } });
  const state = fake.runs.get(workflowRun)!;
  for (const event of [...state.events, ...state.script.flatMap((entry) => entry.events)])
    if (typeof event.payload.child_run_id === "string" && event.payload.child_run_id.startsWith("run_child_stp_triage")) event.payload.child_run_id = stepRun;
  // The app draws every run's page in the same place (`RunPage` is not keyed by run): the page moves between runs.
  function Pages() {
    const [runId, setRunId] = useState(workflowRun);
    return (
      <>
        <button type="button" onClick={() => setRunId(runId === workflowRun ? stepRun : workflowRun)}>
          Switch run
        </button>
        <RunPage runId={runId} pollMs={POLL} />
      </>
    );
  }
  await renderSignedIn(fake, () => <Pages />);

  const asks = await screen.findByTestId("run-step-asks");
  await user.click(within(asks).getByRole("link", { name: "Open the step triage" }));
  await waitFor(() => expect(document.activeElement).toHaveAccessibleName(/triage/));
  // Back to the summary, then to the agent run and back to the workflow run.
  await user.click(screen.getByRole("button", { name: "Back to the run summary" }));
  await waitFor(() => expect(new URLSearchParams(window.location.search).get("step")).toBeNull());
  await user.click(screen.getByRole("button", { name: "Switch run" }));
  await waitFor(() => expect(screen.queryByTestId("run-step-asks")).toBeNull());
  await user.click(screen.getByRole("button", { name: "Switch run" }));
  await screen.findByTestId("run-step-asks");
  await waitFor(() => expect(document.querySelector('[data-node="triage"][data-state]:not([data-testid=node-run-panel] *)')).toHaveAttribute("data-state", "waiting_for_person"));
  // Nobody pressed it again: no step chosen, and focus is not taken to a step's heading.
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(new URLSearchParams(window.location.search).get("step")).toBeNull();
  expect(document.activeElement?.tagName ?? "").not.toMatch(/^H[1-6]$/);
});
