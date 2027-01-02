// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow builder (oaf-ui#28; the canvas with one panel, oaf-ui#120) over `FakeApi`, whose assistant
 * builds a workflow from the first message, asks for a test and then for publish through pending actions,
 * and records each change in the undo log. A request is answered once, on its card: no confirm dialog.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import NewWorkflowDialog from "../m08/NewWorkflowDialog";
import { headingOrderProblems } from "./headingOrder";
import WorkflowBuilder, { workflowOf } from "./WorkflowBuilder";
import type { WorkflowGraph } from "../../ds/canvas/graph";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 30_000 });

function builderFake(): FakeApi {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.onboardingProfile().completed = true;
  fake.enableWorkflowAssistant();
  return fake;
}

/**
 * Starts a build from `sentence` the way a person does now, in New workflow's "With the assistant"
 * (oaf-ui#121; the start page is gone), and answers the conversation it opened.
 */
async function startBuild(fake: FakeApi, sentence: string): Promise<string> {
  const user = userEvent.setup();
  const { unmount } = await renderSignedIn(fake, () => <NewWorkflowDialog onClose={() => {}} initialWay="assistant" />);
  const dialog = await screen.findByRole("dialog");
  await waitFor(() => expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeChecked());
  await user.type(within(dialog).getByRole("textbox", { name: /^Describe the workflow in one sentence/ }), sentence);
  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/build\/asc_/));
  unmount();
  return decodeURIComponent(window.location.pathname.split("/").at(-1)!);
}

const lines = () => screen.queryAllByTestId("builder-log-line");
/** Opens a tab of the builder's one panel. */
const openTab = async (name: "Assistant" | "Edit" | "Steps" | "History") => {
  await userEvent.setup().click(within(await screen.findByRole("region", { name: "Builder panel" }, { timeout: 5_000 })).getByRole("tab", { name }));
};
/** Approves or rejects a card: one click, on the card, with no dialog after it (decision 8). */
async function answer(card: HTMLElement, decision: "Approve" | "Reject") {
  await userEvent.setup().click(within(card).getByRole("button", { name: decision }));
  expect(screen.queryByRole("dialog")).toBeNull();
}
/** The last-step line has caught up with every call the assistant made. */
const caughtUp = (fake: FakeApi) => waitFor(() => expect(screen.getByTestId("builder-last-step")).toHaveTextContent(`${fake.workflowAssistant.calls.length} actions`));
/**
 * Every call the log accounts for, in order: a line of repeated calls stands for each of them.
 * By path, because no event on the stream names the operation (oaf-ui#57).
 */
const shownPaths = () => lines().flatMap((l) => (l.dataset.paths ?? "").split(" ").filter(Boolean));

test("a long turn stored only when it ends: the first message shows at once, and the reply lands on its own (oaf-ui#123)", async () => {
  const fake = builderFake();
  // The engine stores the turn, the person's message included, only when it ends: 4 s here, which
  // outlasts every read the log's movement gives the chat.
  fake.assistantTurnMs = 4_000;
  const id = await startBuild(fake, "Answer open support tickets.");
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  const chat = await screen.findByRole("region", { name: "Conversation with the assistant" });
  // At once, before anything is stored: the message as typed. The turn already asked for a test, so
  // once that is read the chat says what it waits for, not that it is working.
  expect(await within(chat).findByText("Answer open support tickets.")).toBeVisible();
  expect(await within(chat).findByTestId("waiting-for-you")).toBeVisible();
  expect(within(chat).queryByText("The assistant is working…")).toBeNull();
  await caughtUp(fake);
  expect(within(chat).queryByText(/^I built "/)).toBeNull();
  // Then the reply, with nothing done by the person, and the message once.
  expect(await within(chat).findByText(/^I built "/, {}, { timeout: 10_000 })).toBeVisible();
  expect(within(chat).getAllByText("Answer open support tickets.")).toHaveLength(1);
  expect(within(chat).queryByTestId("assistant-sent")).toBeNull();
});

test("the first message stays on top, above the steps stored before it (oaf-ui#123)", async () => {
  const fake = builderFake();
  fake.assistantTurnMs = 3_000;
  fake.assistantStoresCallsFirst = true;
  const id = await startBuild(fake, "Answer open support tickets.");
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  const chat = await screen.findByRole("region", { name: "Conversation with the assistant" });
  const first = async () => (await within(chat).findAllByRole("listitem"))[0];
  // The steps are listed at once; the sentence is above them.
  await within(chat).findAllByTestId("assistant-steps");
  expect(await first()).toHaveTextContent("Answer open support tickets.");
  // Once the turn is stored, behind its steps, the message is still shown first, and once.
  expect(await within(chat).findByText(/^I built "/, {}, { timeout: 8_000 })).toBeVisible();
  expect(within(chat).queryByTestId("assistant-sent")).toBeNull();
  expect(await first()).toHaveTextContent("Answer open support tickets.");
  expect((await first()).dataset.role).toBe("user");
  expect(within(chat).getAllByText("Answer open support tickets.")).toHaveLength(1);
});

test("every log line is one API call the assistant made, in order, and the run waits on the test request", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  // The log is the panel's Steps tab; the last-step line opens it.
  await caughtUp(fake);
  await userEvent.setup().click(screen.getByTestId("builder-last-step"));
  await waitFor(() => expect(shownPaths()).toHaveLength(fake.workflowAssistant.calls.length));
  expect(shownPaths()).toEqual(fake.workflowAssistant.calls.map((c) => c.path));
  await openTab("Assistant");
  // Create, list kinds, three steps, two connections, then the request.
  expect(fake.workflowAssistant.calls.map((c) => c.tool)).toEqual([
    "workflows.create",
    "node_kinds.list",
    "workflows.add_node",
    "workflows.add_node",
    "workflows.connect_nodes",
    "workflows.add_node",
    "workflows.connect_nodes",
    "workflows.request_test_run",
  ]);
  const card = await screen.findByTestId("approval-card");
  expect(within(card).getByText("Waiting for you to approve or reject")).toBeVisible();
  expect(within(card).getByTestId("approval-diff").textContent).toContain("Adds the step intake (Webhook)");
  // Nothing ran: no confirmed call until a person approves.
  expect(fake.workflowAssistant.calls.some((c) => c.operation === "startWorkflowTestRun")).toBe(false);
});

test("the test runs only after approval, then publish waits for its own approval with the version's diff", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  await answer(await screen.findByTestId("approval-card"), "Approve");
  await waitFor(() => expect(fake.workflowAssistant.calls.map((c) => c.operation)).toContain("startWorkflowTestRun"));
  const publish = await screen.findByRole("region", { name: /^Publish / });
  expect(within(publish).getByTestId("approval-diff").textContent).toContain("Adds the step intake (Webhook)");
  const wf = fake.workflowAssistant.workflowOf(id)!;
  expect(fake.workflows.row(wf)!.state).toBe("draft");
  // Publish asks once, on the card: one click, and the approval names no comment it was not given.
  await answer(publish, "Approve");
  await waitFor(() => expect(fake.workflows.row(wf)!.state).toBe("published"));
  expect(fake.requestsTo(`/v1/pending-actions/${publish.dataset.action}/approve`, "POST").map((r) => r.body)).toEqual([{ comment: null }]);
  await caughtUp(fake);
  expect(await screen.findByText("Published as version 1.")).toBeVisible();
});

test("the assistant's last change can be undone; an earlier one reads changed since", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  await openTab("Steps");
  // Newest first: only the newest is still undoable; the rest were overtaken by the next change.
  // The newest of those keeps its row; the earlier ones are one (OpenAgenticFramework#646).
  const shown = () => screen.queryAllByTestId("builder-change").length + screen.queryAllByTestId("builder-change-group").reduce((n, g) => n + Number(g.dataset.count), 0);
  await waitFor(() => expect(shown()).toBe(fake.workflowAssistant.changes.length));
  const rows = screen.getAllByTestId("builder-change");
  expect(within(rows[1]).getByText("Changed since — can't undo")).toBeVisible();
  const earlier = fake.workflowAssistant.changes.length - 2;
  if (earlier >= 2) {
    const group = screen.getByTestId("builder-change-group");
    expect(group).toHaveTextContent(`${earlier} earlier changes`);
    expect(within(group).getByText("Changed since — can't undo")).toBeVisible();
    expect(within(group).getByRole("button", { name: "Ask the assistant to change them" })).toBeVisible();
  }
  const wf = fake.workflowAssistant.workflowOf(id)!;
  expect(fake.workflows.row(wf)!.graph.edges).toHaveLength(2);
  await user.click(within(rows[0]).getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(fake.workflows.row(wf)!.graph.edges).toHaveLength(1));
  await waitFor(() => expect(within(screen.getAllByTestId("builder-change")[0]).getByText("Undone")).toBeVisible());
});

test("which workflow: a change conversation's target, else the one its createWorkflow made", () => {
  const change = (operation_id: string, target_id: string, state: "applied" | "undone" = "applied") =>
    ({ id: target_id + operation_id, conversation_id: "c", created_at: "", operation_id, request_id: "r", reversing_call: null, revision_after: 1, state, target_id, target_kind: "workflow", undoable: true }) as const;
  expect(workflowOf({ mode: "change_workflow", target_id: "wf_t" }, [change("createWorkflow", "wf_x")])).toBe("wf_t");
  // Newest first: the oldest create is the build's.
  expect(workflowOf({ mode: "build_workflow", target_id: null }, [change("updateWorkflowDraft", "wf_b"), change("createWorkflow", "wf_b"), change("createWorkflow", "wf_a")])).toBe("wf_a");
  expect(workflowOf({ mode: "build_workflow", target_id: null }, [change("createWorkflow", "wf_a", "undone")])).toBeNull();
});

const graphOf = (fake: FakeApi, id: string) => fake.workflows.row(fake.workflowAssistant.workflowOf(id)!)!.graph as unknown as WorkflowGraph;

test("a hand edit saves only the positions the API returned or the person set, never the drawn layout", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  // Hand edits wait while a request does (#624): say no to the test first.
  await answer(await screen.findByTestId("approval-card"), "Reject");
  await waitFor(() => expect(screen.getByTestId("builder-canvas")).toHaveAttribute("data-busy", "no"), { timeout: 5_000 });
  await waitFor(() => expect(screen.getByTestId("add-step")).toBeEnabled(), { timeout: 5_000 });
  await user.click(screen.getByTestId("add-step"));
  await user.click(await screen.findByRole("button", { name: "Add Wait" }));
  // An edit made through the drawn graph (the opened step's settings in Edit), not only the add.
  const panel = await screen.findByTestId("node-panel");
  await user.type(within(panel).getByLabelText("Retries", { exact: true }), "{backspace}3");
  const wf = fake.workflowAssistant.workflowOf(id)!;
  await waitFor(() => expect(fake.workflows.saves.get(wf)?.at(-1)?.nodes.find((n) => n.id === "wait")?.retry?.count).toBe(3));
  const saved = fake.workflows.saves.get(wf)!.at(-1)!;
  // The assistant's nodes were drawn by dagre and nobody moved them: they keep the API's position.
  for (const node of ["intake", "keep_open", "reply"]) expect(saved.nodes.find((n) => n.id === node)!.position).toEqual({ x: 0, y: 0 });
});

test("a request asked before the draft moved is stale: no Approve, and Ask again asks about the draft as it is now", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const user = userEvent.setup();
  const wf = fake.workflowAssistant.workflowOf(id)!;
  const conversation = fake.assistantConversations.find((c) => c.id === id)!;
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  const first = await screen.findByTestId("approval-card");
  const firstId = first.dataset.action!;
  // The draft moves behind the screen (the workflow page in another tab), and the builder reads it again when
  // the assistant next reads it.
  fake.workflows.saveAsHolder(wf, { ...graphOf(fake, id), nodes: [...graphOf(fake, id).nodes, { id: "wait", kind: { slug: "logic.wait", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" }] });
  fake.runEmits(conversation.run_id, "run.tool_call.completed", { tool_id: "workflows.get", output: null, error: null });
  expect(await within(first).findByText(/The workflow changed since this was asked/)).toBeVisible();
  expect(within(first).getByRole("button", { name: "Approve" })).toBeDisabled();
  await user.click(within(first).getByRole("button", { name: "Ask again" }));
  await waitFor(() => expect(fake.pendingActions.find((a) => a.id === firstId)!.status).toBe("cancelled"));
  const again = await waitFor(() => {
    const card = screen.getByTestId("approval-card");
    expect(card.dataset.action).not.toBe(firstId);
    return card;
  });
  expect(within(again).queryByTestId("approval-stale")).toBeNull();
  await answer(again, "Approve");
  const publish = await screen.findByRole("region", { name: /^Publish / });
  expect(within(publish).getByTestId("approval-diff").textContent).toContain("Adds the step wait (Wait)");
  await answer(publish, "Approve");
  await waitFor(() => expect(fake.workflows.row(wf)!.state).toBe("published"));
  expect(fake.workflows.versions.get(wf)!.at(-1)!.frozen.nodes.map((n) => n.id)).toContain("wait");
});

test("approving a request the draft has moved past is refused, and nothing is published", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const wf = fake.workflowAssistant.workflowOf(id)!;
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} gatePollMs={50} />);
  await answer(await screen.findByTestId("approval-card"), "Approve");
  const publish = await screen.findByRole("region", { name: /^Publish / });
  // Once the screen has read the test's result, Approve is offered (#779).
  await waitFor(() => expect(within(publish).getByRole("button", { name: "Approve" })).toBeEnabled(), { timeout: 5_000 });
  // Somebody saves the draft behind the screen just before the person approves: the race the screen cannot
  // see, so the service's refusal is what holds, said on the card itself. In one step: a poll between the
  // save and the press would show the screen the change, and it would no longer offer Approve.
  const approve = within(publish).getByRole("button", { name: "Approve" });
  fake.workflows.saveAsHolder(wf, { ...graphOf(fake, id), edges: [] });
  fireEvent.click(approve);
  expect(await within(publish).findByText("This changed since it was approved. Ask for a new confirmation.")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(fake.workflows.row(wf)!.state).toBe("draft");
  expect(fake.workflowAssistant.calls.map((c) => c.operation)).not.toContain("publishWorkflow");
  expect(fake.pendingActions.find((a) => a.id === publish.dataset.action)!.status).toBe("open");
});

test("a publish card asked before the screen saw its test pass gains Approve once the platform reports it (OpenAgenticFramework#779)", async () => {
  // Live on the beta tester: the screen read the workflow while its test was running (no
  // `last_test`), the test then passed without moving the revision, and nothing read the workflow
  // again, so the card said "No passing test" for a draft publish would have accepted.
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const wf = fake.workflowAssistant.workflowOf(id)!;
  fake.workflows.lastTests.set(wf, null);
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} gatePollMs={50} />);
  await answer(await screen.findByTestId("approval-card"), "Approve");
  const publish = await screen.findByRole("region", { name: /^Publish / });
  expect(await within(publish).findByTestId("approval-test-gate")).toHaveTextContent("No passing test of this version yet.");
  expect(within(publish).getByRole("button", { name: "Approve" })).toBeDisabled();
  const revision = fake.workflows.row(wf)!.revision;
  fake.workflows.lastTests.set(wf, { run_id: "run_ok", outcome: "passed", finished_at: "2026-12-04T04:08:27Z" });
  await waitFor(() => expect(within(publish).queryByTestId("approval-test-gate")).toBeNull(), { timeout: 3_000 });
  expect(within(publish).getByRole("button", { name: "Approve" })).toBeEnabled();
  expect(fake.workflows.row(wf)!.revision).toBe(revision);
});

test("the build's workflow is found when its createWorkflow is past the first page of changes", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const last = fake.workflowAssistant.changes.at(-1)!;
  // A long build: 250 later changes put the create on the second page, newest first.
  for (let i = 0; i < 250; i++) fake.workflowAssistant.changes.push({ ...last, id: `chg_more_${i}`, state: "superseded" });
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  // The panel's head is the page header: the workflow's name is the h1.
  expect(await screen.findByRole("heading", { name: "Answer open support tickets", level: 1 }, { timeout: 5_000 })).toBeInTheDocument();
  const reads = fake.requestsTo("/v1/assistant/changes", "GET");
  expect(reads.some((r) => r.query.get("cursor") !== null)).toBe(true);
});

/** A `build_workflow` conversation the fake's assistant has not acted on: nothing in its log yet. */
async function quietBuild(fake: FakeApi): Promise<{ id: string; run_id: string }> {
  const opened = await fake.fetch(
    new Request(`${fake.baseUrl}/v1/assistant/conversations`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${fake.mintToken()}` },
      body: JSON.stringify({ mode: "build_workflow" }),
    }),
  );
  return (await opened.json()) as { id: string; run_id: string };
}

test("a request the run makes shows on its pending-action event, though no tool call completed beside it", async () => {
  // oaf-ui#116: `workflows.create` waits for approval *before* its call, so the log never moves; the
  // open requests were read once and the card showed only after a reload. The timer is out of reach
  // here, so only the event can bring the card.
  const fake = builderFake();
  const conversation = await quietBuild(fake);
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={conversation.id} pollMs={10} pendingPollMs={600_000} />);
  expect(await screen.findByText("The workflow takes shape here")).toBeVisible();
  expect(screen.queryByTestId("approval-card")).toBeNull();

  const actionId = fake.plantPendingAction({ run_id: conversation.run_id, created_by_run: conversation.run_id, subject: "Create the workflow Ticket answers", tool_id: "workflows.create" });
  fake.runEmits(conversation.run_id, "run.pending_action.created", { kind: "tool_approval", pending_action_id: actionId });
  const card = await screen.findByTestId("approval-card", {}, { timeout: 2_000 });
  expect(within(card).getByText("Create the workflow Ticket answers")).toBeVisible();
});

test("a request the run makes shows on the timer while the run waits, with no event read yet", async () => {
  const fake = builderFake();
  const conversation = await quietBuild(fake);
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={conversation.id} pollMs={600_000} pendingPollMs={20} />);
  expect(await screen.findByText("The workflow takes shape here")).toBeVisible();

  fake.plantPendingAction({ run_id: conversation.run_id, created_by_run: conversation.run_id, subject: "Create the workflow Ticket answers", tool_id: "workflows.create" });
  const card = await screen.findByTestId("approval-card", {}, { timeout: 2_000 });
  expect(within(card).getByText("Create the workflow Ticket answers")).toBeVisible();
});

test("the person's first message reads as what they wrote, without the run's input glued in front", async () => {
  // oaf-ui#116: the first turn is stored as the run input followed by the message envelope.
  const fake = builderFake();
  const conversation = await quietBuild(fake);
  const said = "When a webhook receives a ticket, answer it.";
  const glued = `{"mode": "build_workflow", "model": {"provider": "openai", "id": "m"}, "target_id": null}{"kind": "message", "text": ${JSON.stringify(said)}}`;
  fake.turnsOf(conversation.id).push({
    id: "atn_first",
    conversation_id: conversation.id,
    seq: 1,
    created_at: "2026-11-27T00:00:00Z",
    message: { role: "user", parts: [{ type: "text", text: glued }] },
  } as ReturnType<FakeApi["turnsOf"]>[number]);
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={conversation.id} pollMs={10} />);
  expect(await screen.findByText(said)).toBeVisible();
  expect(screen.queryByText(/build_workflow/)).toBeNull();
});

test("a workflow build's connection request is the account set-up, never an approval card (#667)", async () => {
  const fake = builderFake();
  const conversation = await quietBuild(fake);
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={conversation.id} pollMs={30} pendingPollMs={30} />);
  fake.plantPendingAction({
    kind: "form",
    run_id: conversation.run_id,
    created_by_run: conversation.run_id,
    subject: "Connect an account: gmail",
    form_schema: { type: "object", properties: {}, additionalProperties: false, "x-oaf-connection-kind": "gmail" },
  });
  expect(await screen.findByTestId("inline-connection-setup")).toBeVisible();
  expect(screen.queryByTestId("approval-card")).toBeNull();
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
});

test("a workflow build's connection card skips no heading level under the panel's h1 (oaf-ui#167)", async () => {
  const fake = builderFake();
  const conversation = await quietBuild(fake);
  const view = await renderSignedIn(fake, () => <WorkflowBuilder conversationId={conversation.id} pollMs={30} pendingPollMs={30} />);
  fake.plantPendingAction({
    kind: "form",
    run_id: conversation.run_id,
    created_by_run: conversation.run_id,
    subject: "Connect an account: gmail",
    form_schema: { type: "object", properties: {}, additionalProperties: false, "x-oaf-connection-kind": "gmail" },
  });
  const setup = await screen.findByTestId("inline-connection-setup");
  expect(within(setup).getByRole("heading", { level: 2, name: "Connect an account" })).toBeVisible();
  expect(await headingOrderProblems(view.container)).toEqual([]);
});

test("one canvas and one panel, Assistant · Edit · Steps · History: no columns, and the request above the box (#120)", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  const panel = await screen.findByRole("region", { name: "Builder panel" });
  expect(within(panel).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Assistant", "Edit", "Steps", "History"]);
  expect(screen.queryByTestId("split-panes")).toBeNull();
  expect(screen.queryByTestId("workflow-editor")).toBeNull();
  // The head is the page header: the name, Draft and Needs you while the card waits.
  expect(await within(panel).findByRole("heading", { name: "Answer open support tickets", level: 1 })).toBeInTheDocument();
  expect(within(panel).getByTestId("workflow-status")).toHaveTextContent("Draft");
  expect(await within(panel).findByTestId("needs-you")).toHaveTextContent("Needs you");
  // The card sits between the conversation and the box, and Publish steps aside for its Approve.
  const pinned = await within(panel).findByTestId("builder-requests");
  expect(within(pinned).getByTestId("approval-card")).toBeVisible();
  expect(screen.queryByTestId("builder-publish")).toBeNull();
});

test("each step the assistant added says New on the canvas until it is published", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  const canvas = await screen.findByTestId("builder-canvas");
  await waitFor(() => expect(within(canvas).getAllByTestId("step-new")).toHaveLength(3), { timeout: 5_000 });
  // The list says New on the same steps, on the side of each row (oaf-ui#134). Diagram | List is a segmented choice
  // on the toolbar, as on M08 and the agent page, not a switch (oaf-ui#466).
  expect(within(screen.getByRole("radiogroup", { name: "Show the workflow as" })).getByRole("radio", { name: "Diagram" })).toBeChecked();
  const list = screen.getByRole("radio", { name: "View as list" });
  fireEvent.click(list);
  const outline = await screen.findByRole("list", { name: "Steps" });
  expect(within(outline).getAllByTestId("step-new")).toHaveLength(3);
  for (const badge of within(outline).getAllByTestId("step-new")) expect(badge.closest('[data-testid="outline-meta"]')).not.toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "Diagram" }));
  await answer(await screen.findByTestId("approval-card"), "Approve");
  await answer(await screen.findByRole("region", { name: /^Publish / }), "Approve");
  const wf = fake.workflowAssistant.workflowOf(id)!;
  await waitFor(() => expect(fake.workflows.row(wf)!.state).toBe("published"));
  await waitFor(() => expect(within(canvas).queryAllByTestId("step-new")).toHaveLength(0), { timeout: 5_000 });
  expect(within(screen.getByRole("region", { name: "Builder panel" })).getByTestId("workflow-status")).toHaveTextContent("Published v1");
});

test("a step on the canvas opens its settings in Edit, the workflow page's own Edit tab", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  await openTab("Edit");
  const edit = screen.getByTestId("builder-edit");
  expect(await within(edit).findByTestId("edit-root")).toBeInTheDocument();
  // Held while the card waits (#624): the reason is said over it.
  expect(within(edit).getByTestId("busy-panel")).toHaveAttribute("data-busy", "approval");
  await openTab("Assistant");
  const intake = await waitFor(() => {
    const el = document.querySelector<HTMLElement>('.react-flow__node[data-id="intake"]');
    expect(el).not.toBeNull();
    return el!;
  });
  fireEvent.click(intake);
  expect(within(screen.getByRole("region", { name: "Builder panel" })).getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-selected", "true");
  expect(await within(edit).findByTestId("edit-step")).toBeInTheDocument();
});

test("Steps: what the assistant did, each step it changed shown on the canvas from its line", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  await caughtUp(fake);
  await user.click(screen.getByTestId("builder-last-step"));
  const steps = await screen.findByTestId("builder-steps");
  await waitFor(() => expect(document.activeElement).toBe(within(steps).getByRole("heading", { name: "What the assistant did" })));
  // Adding the step and connecting to it both name it.
  const show = await within(steps).findAllByRole("button", { name: /^Show on canvas ?: reply$/ });
  expect(show.length).toBeGreaterThan(0);
  await user.click(show[0]);
  await waitFor(() => expect(document.querySelector('.react-flow__node[data-id="reply"]')).toHaveClass("selected"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("Publish in the head asks the assistant, so publishing comes back as a card", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  await answer(await screen.findByTestId("approval-card"), "Reject");
  const publish = await screen.findByTestId("builder-publish", {}, { timeout: 5_000 });
  await waitFor(() => expect(publish).toBeEnabled(), { timeout: 5_000 });
  await user.click(publish);
  await waitFor(() => expect(fake.requestsTo(`/v1/assistant/conversations/${id}/messages`, "POST").at(-1)?.body).toEqual({ text: "Please publish this workflow." }));
  expect(fake.workflows.row(fake.workflowAssistant.workflowOf(id)!)!.state).toBe("draft");
});

test("History lists the conversations about this workflow", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  await caughtUp(fake);
  await openTab("History");
  const history = await screen.findByTestId("builder-history");
  expect(within(history).getByText("Your conversations with the assistant about this workflow, newest first. Open one to read it or to go on from it.")).toBeVisible();
  await waitFor(() => expect(within(history).getAllByTestId("builder-history-row").map((r) => r.dataset.conversation)).toEqual([id]));
  expect(within(history).getByText("This conversation")).toBeVisible();
});
