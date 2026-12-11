// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow builder (oaf-ui#28) over `FakeApi`, whose assistant builds a workflow from the first
 * message, asks for a test and then for publish through pending actions, and records each change in
 * the undo log.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import WorkflowBuilder, { WorkflowBuildStart, workflowOf } from "./WorkflowBuilder";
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

/** Starts a build from `sentence` and answers the conversation the start page opened. */
async function startBuild(fake: FakeApi, sentence: string): Promise<string> {
  const user = userEvent.setup();
  const { unmount } = await renderSignedIn(fake, () => <WorkflowBuildStart />);
  await user.type(await screen.findByLabelText("Describe the workflow in one sentence"), sentence);
  await user.click(screen.getByRole("button", { name: "Start building" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/build\/asc_/));
  unmount();
  return decodeURIComponent(window.location.pathname.split("/").at(-1)!);
}

const lines = () => screen.queryAllByTestId("builder-log-line");
/**
 * Every call the log accounts for, in order: a line of repeated calls stands for each of them.
 * By path, because no event on the stream names the operation (oaf-ui#57).
 */
const shownPaths = () => lines().flatMap((l) => (l.dataset.paths ?? "").split(" ").filter(Boolean));

test("the start page opens a build_workflow conversation and sends the sentence as its first message", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  expect(fake.requestsTo("/v1/assistant/conversations", "POST").map((r) => r.body)).toEqual([{ mode: "build_workflow" }]);
  expect(fake.requestsTo(`/v1/assistant/conversations/${id}/messages`, "POST").map((r) => r.body)).toEqual([{ text: "Answer open support tickets." }]);
});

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
  await waitFor(() => expect(shownPaths()).toHaveLength(fake.workflowAssistant.calls.length));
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

test("a workflow mode the service refuses is said in plain words, and what was typed stays", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowBuildStart />);
  await user.type(await screen.findByLabelText("Describe the workflow in one sentence"), "Sort the inbox.");
  await user.click(screen.getByRole("button", { name: "Start building" }));
  expect(await screen.findByText("The assistant can't do that yet.")).toBeVisible();
  expect(screen.getByLabelText("Describe the workflow in one sentence")).toHaveValue("Sort the inbox.");
});

test("every log line is one API call the assistant made, in order, and the run waits on the test request", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  await waitFor(() => expect(shownPaths()).toHaveLength(fake.workflowAssistant.calls.length));
  expect(shownPaths()).toEqual(fake.workflowAssistant.calls.map((c) => c.path));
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
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  await user.click(within(await screen.findByTestId("approval-card")).getByRole("button", { name: "Approve" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Approve" }));
  await waitFor(() => expect(fake.workflowAssistant.calls.map((c) => c.operation)).toContain("startWorkflowTestRun"));
  const publish = await screen.findByRole("region", { name: /^Publish / });
  expect(within(publish).getByTestId("approval-diff").textContent).toContain("Adds the step intake (Webhook)");
  const wf = fake.workflowAssistant.workflowOf(id)!;
  expect(fake.workflows.row(wf)!.state).toBe("draft");
  await user.click(within(publish).getByRole("button", { name: "Approve" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Approve" }));
  await waitFor(() => expect(fake.workflows.row(wf)!.state).toBe("published"));
  await waitFor(() => expect(shownPaths()).toHaveLength(fake.workflowAssistant.calls.length));
  expect(await screen.findByText("Published as version 1.")).toBeVisible();
});

test("the assistant's last change can be undone; an earlier one reads changed since", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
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
  await user.click(await screen.findByRole("button", { name: "Add Wait" }, { timeout: 5_000 }));
  // An edit made through the drawn graph (the opened step's panel), not only the palette's add.
  const panel = await screen.findByTestId("node-panel");
  await user.type(within(panel).getByLabelText("Retries", { exact: true }), "{backspace}3");
  const wf = fake.workflowAssistant.workflowOf(id)!;
  await waitFor(() => expect(fake.workflows.saves.get(wf)?.at(-1)?.nodes.find((n) => n.id === "wait")?.retry?.count).toBe(3));
  const saved = fake.workflows.saves.get(wf)!.at(-1)!;
  // The assistant's nodes were drawn by dagre and nobody moved them: they keep the API's position.
  for (const node of ["intake", "keep_open", "reply"]) expect(saved.nodes.find((n) => n.id === node)!.position).toEqual({ x: 0, y: 0 });
});

test("a request asked before a hand edit is stale: no Approve, and Ask again asks about the draft as it is now", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  const first = await screen.findByTestId("approval-card");
  const firstId = first.dataset.action!;
  await user.click(await screen.findByRole("button", { name: "Add Wait" }, { timeout: 5_000 }));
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
  await user.click(within(again).getByRole("button", { name: "Approve" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Approve" }));
  const publish = await screen.findByRole("region", { name: /^Publish / });
  expect(within(publish).getByTestId("approval-diff").textContent).toContain("Adds the step wait (Wait)");
  await user.click(within(publish).getByRole("button", { name: "Approve" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Approve" }));
  const wf = fake.workflowAssistant.workflowOf(id)!;
  await waitFor(() => expect(fake.workflows.row(wf)!.state).toBe("published"));
  expect(fake.workflows.versions.get(wf)!.at(-1)!.frozen.nodes.map((n) => n.id)).toContain("wait");
});

test("approving a request the draft has moved past is refused, and nothing is published", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const wf = fake.workflowAssistant.workflowOf(id)!;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} />);
  await user.click(within(await screen.findByTestId("approval-card")).getByRole("button", { name: "Approve" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Approve" }));
  const publish = await screen.findByRole("region", { name: /^Publish / });
  await user.click(within(publish).getByRole("button", { name: "Approve" }));
  const dialog = await screen.findByRole("dialog");
  // Somebody saves the draft behind the screen while the person is confirming: the race the
  // screen cannot see, so the service's refusal is what holds.
  fake.workflows.saveAsHolder(wf, { ...graphOf(fake, id), edges: [] });
  await user.click(within(dialog).getByRole("button", { name: "Approve" }));
  expect(await within(dialog).findByText("This changed since it was approved. Ask for a new confirmation.")).toBeVisible();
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
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={id} pollMs={30} gatePollMs={50} />);
  await user.click(within(await screen.findByTestId("approval-card")).getByRole("button", { name: "Approve" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Approve" }));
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
  expect(await screen.findByRole("heading", { name: "Answer open support tickets", level: 2 }, { timeout: 5_000 })).toBeVisible();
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
  expect(await screen.findByText("The workflow appears here as soon as the assistant starts it.")).toBeVisible();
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
  expect(await screen.findByText("The workflow appears here as soon as the assistant starts it.")).toBeVisible();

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
