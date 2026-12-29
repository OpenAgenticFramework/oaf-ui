// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * "Needs you", answered where the run is (oaf-ui#108): in the run's card (Run, Chat, Test) and in the
 * published chat's turn, with the same answer the pending action's own page gives; people by name.
 * Approve and Reject answer at once, with no dialog (oaf-ui#137).
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { errorResponse, FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "../m06/AgentProfile";
import "../m06/agentPageTest";
import { LiveRunCard } from "./LiveRun";
import PendingActions, { PendingActionPage } from "./PendingActions";

const POLL = 5;

test("a_waiting_run_is_approved_in_its_card_at_once_and_the_answer_stays_while_it_goes_on", async () => {
  const fake = new FakeApi();
  const { runId, actionId } = fake.plantWaitingRun({ action: { subject: "Send the weekly report", description: "To 12 people.", deadline: "2026-11-30T17:00:00.000Z", deadline_outcome: "reject" } });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={POLL} />);
  const user = userEvent.setup();

  const inline = await screen.findByTestId("pending-inline");
  expect(inline).toHaveAttribute("data-action", actionId);
  expect(within(inline).getByRole("heading", { name: "Send the weekly report" })).toBeVisible();
  expect(inline).toHaveTextContent("To 12 people.");
  expect(within(inline).getByTestId("pending-deadline")).toHaveTextContent("then rejected");
  expect(within(inline).getByText("Needs you")).toBeVisible();

  // The optional comment is folded under "Add a comment"; Approve answers at once, no dialog asks again.
  await user.click(within(inline).getByText("Add a comment"));
  await user.type(within(inline).getByLabelText("Comment (optional)"), "Go ahead.");
  await user.click(within(inline).getByRole("button", { name: "Approve" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(fake.requestsTo(`/v1/pending-actions/${actionId}/approve`)).toHaveLength(1));
  expect(fake.requestsTo(`/v1/pending-actions/${actionId}/approve`)[0].body).toEqual({ comment: "Go ahead." });

  // The run goes on to Done in the same card, and what was answered stays in view.
  await waitFor(() => expect(screen.getByTestId("live-run").querySelector("[data-run-status]")).toHaveAttribute("data-run-status", "succeeded"), { timeout: 5000 });
  const answered = screen.getByTestId("pending-inline");
  expect(answered).toHaveAttribute("data-pending-status", "approved");
  expect(within(answered).getByRole("status")).toHaveTextContent("Approved. The run it was holding goes on.");
  expect(within(answered).getByTestId("pending-comment")).toHaveTextContent("Go ahead.");
  expect(within(answered).queryByRole("button", { name: "Approve" })).toBeNull();
});

test("a_form_is_answered_in_the_card_with_its_values_and_no_second_confirm", async () => {
  const fake = new FakeApi();
  const { runId, actionId } = fake.plantWaitingRun({
    action: {
      kind: "form",
      subject: "Which plan?",
      form_schema: { type: "object", properties: { plan: { type: "string", title: "Plan" } }, required: ["plan"] },
    },
  });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={POLL} />);
  const user = userEvent.setup();

  const inline = await screen.findByTestId("pending-inline");
  await user.type(within(inline).getByLabelText("Plan (required)"), "Pro");
  await user.click(within(inline).getByRole("button", { name: "Send answer" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/pending-actions/${actionId}/submit`)).toHaveLength(1));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(fake.requestsTo(`/v1/pending-actions/${actionId}/submit`)[0].body).toMatchObject({ values: { plan: "Pro" } });
});

test("a_run_waiting_on_nothing_to_answer_shows_no_request", async () => {
  const fake = new FakeApi();
  const { runId } = fake.plantWaitingRun();
  // The request was withdrawn behind the screen: nothing is open for this run.
  fake.pendingActions.forEach((a) => (a.status = "cancelled"));
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(fake.requestsTo("/v1/pending-actions", "GET").length).toBeGreaterThan(0));
  expect(screen.queryByTestId("pending-inline")).toBeNull();
});

test("the_published_chat_answers_what_its_run_asks_in_the_turn", async () => {
  const fake = new FakeApi();
  fake.runOutcome = "waits";
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  fake.on("POST", "/v1/runs", async (req) => {
    const res = await fake.answerUnheld(req);
    const runId = [...fake.runs.keys()].at(-1)!;
    fake.plantPendingAction({ run_id: runId, created_by_run: runId, subject: "Send the refund" });
    return res;
  });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} lockRenewMs={40} lockPollMs={25} pollMs={POLL} />);
  const user = userEvent.setup();
  const box = (await screen.findByLabelText("Your message")) as HTMLTextAreaElement;
  await waitFor(() => expect(box.disabled).toBe(false));
  await user.type(box, "Refund order 12");
  await user.click(screen.getByRole("button", { name: "Send" }));

  const turn = await screen.findByTestId("chat-in-flight");
  const inline = await within(turn).findByTestId("pending-inline", {}, { timeout: 5000 });
  expect(within(inline).getByRole("heading", { name: "Send the refund" })).toBeVisible();
  await user.click(within(inline).getByRole("button", { name: "Reject" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  const rejected = fake.pendingActions.find((a) => a.subject === "Send the refund")!;
  await waitFor(() => expect(rejected.status).toBe("rejected"));
  expect(fake.requestsTo(`/v1/pending-actions/${rejected.id}/reject`)).toHaveLength(1);
}, 15_000);

test("people_read_by_name_in_the_list_and_on_the_page", async () => {
  const fake = new FakeApi();
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  fake.members.push({ user_id: "usr_3", membership_id: "mem_10", name: "Carla Ruiz", email: "carla@example.test", role: "builder", language: "es" });
  fake.plantPendingAction({ id: "pact_b", kind: "workflow_approval", subject: "Delete old exports", created_by_kind: "session", created_by_subject: "usr_2" });
  fake.plantPendingAction({
    id: "pact_done",
    kind: "workflow_approval",
    subject: "Send last week's summary",
    created_by_kind: "session",
    created_by_subject: "usr_2",
    status: "approved",
    answered_by: { kind: "user", id: "usr_3" },
    answered_by_kind: "session",
    answered_at: "2026-11-12T10:00:00.000Z",
  });
  const list = await renderSignedIn(fake, () => <PendingActions />);
  const table = await screen.findByRole("table", { name: "Requests" });
  const row = (await within(table).findByRole("link", { name: "Delete old exports" })).closest("tr")!;
  await waitFor(() => expect(row).toHaveTextContent("Bruno Díaz"));
  expect(row).not.toHaveTextContent("usr_2");
  list.unmount();

  await renderSignedIn(fake, () => <PendingActionPage actionId="pact_done" />);
  await waitFor(() => expect(screen.getByTestId("pending-creator")).toHaveTextContent("Bruno Díaz"));
  await waitFor(() => expect(screen.getByTestId("pending-answer")).toHaveTextContent("Carla Ruiz"));
});

test("a_name_that_cannot_be_read_falls_back_to_the_id", async () => {
  const fake = new FakeApi();
  fake.on("GET", "/v1/members", async () => new Response(JSON.stringify({ error: { code: "auth.forbidden", message: "no", message_key: "errors.auth.forbidden", details: {}, request_id: "r" } }), { status: 403 }));
  fake.plantPendingAction({ id: "pact_b", kind: "workflow_approval", subject: "Delete old exports", created_by_kind: "session", created_by_subject: "usr_2" });
  await renderSignedIn(fake, () => <PendingActionPage actionId="pact_b" />);
  await waitFor(() => expect(screen.getByTestId("pending-creator")).toHaveTextContent("usr_2"));
});

for (const [status, code] of [
  [404, "pending_action.not_found"],
  [403, "auth.forbidden"],
] as const) {
  test(`a_request_the_card_cannot_open_(${code})_says_so_in_the_same_words_either_way`, async () => {
    const fake = new FakeApi();
    const { runId, actionId } = fake.plantWaitingRun({ action: { subject: "Send the weekly report" } });
    fake.on("GET", `/v1/pending-actions/${actionId}`, () => errorResponse(status, code), Infinity);
    await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={POLL} />);
    const line = await screen.findByTestId("pending-unavailable", {}, { timeout: 5000 });
    expect(line).toHaveTextContent("We can't find this request, or you can't open it");
    expect(screen.getByTestId("live-run")).not.toHaveTextContent(code);
    expect(screen.queryByRole("alert")).toBeNull();
  });
}

test("a_refused_answer_in_the_card_(403_auth.forbidden)_says_who_can_answer_and_the_buttons_stay", async () => {
  const fake = new FakeApi();
  const { runId, actionId } = fake.plantWaitingRun({ action: { subject: "Send the weekly report" } });
  fake.failNext("POST", `/v1/pending-actions/${actionId}/approve`, 403, "auth.forbidden");
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={POLL} />);
  const user = userEvent.setup();

  const inline = await screen.findByTestId("pending-inline");
  await user.click(within(inline).getByRole("button", { name: "Approve" }));
  const alert = await within(inline).findByRole("alert");
  expect(alert).toHaveTextContent("You can't answer this one. Ask the person who started the run or an admin.");
  await waitFor(() => expect(alert).toHaveFocus());
  expect(within(inline).getByRole("button", { name: "Approve" })).toBeEnabled();
});

// ---- feedback states (approved 2026-12-20, F-028) ----------------------------------------------------

test("approve_is_busy_while_the_answer_is_on_its_way_and_reject_says_why_it_waits_then_the_check_draws_in", async () => {
  const fake = new FakeApi();
  const { runId, actionId } = fake.plantWaitingRun({ action: { subject: "Send the weekly report" } });
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", `/v1/pending-actions/${actionId}/approve`, async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={POLL} />);
  const user = userEvent.setup();
  const inline = await screen.findByTestId("pending-inline");
  // Open, in the Needs you look: the strong neutral edge and the solid pill.
  expect(inline).toHaveClass("border-border-strong");
  const approve = within(inline).getByRole("button", { name: "Approve" });
  await user.click(approve);
  await waitFor(() => expect(approve).toHaveAttribute("aria-busy", "true"));
  expect(approve).toHaveTextContent("Sending");
  expect(approve).toHaveFocus();
  // The other answer waits and says why when pressed; nothing is sent twice.
  const reject = within(inline).getByRole("button", { name: "Reject" });
  expect(reject).toHaveAttribute("aria-disabled", "true");
  expect(reject).toHaveAccessibleDescription("Wait until the current action finishes.");
  await user.click(reject);
  expect(fake.requestsTo(`/v1/pending-actions/${actionId}/reject`)).toHaveLength(0);
  release();
  const said = (await within(screen.getByTestId("pending-inline")).findByText("Approved. The run it was holding goes on.")).closest('[role="status"]')!;
  // A success the person just made: the success tone, its check drawn in.
  expect(said).toHaveAttribute("data-tone", "success");
  expect(said.querySelector("svg")).toHaveClass("fb-draw", "text-success");
  expect(fake.requestsTo(`/v1/pending-actions/${actionId}/approve`)).toHaveLength(1);
});

test("a_request_page_says_loading_the_request_after_a_moment_and_an_approval_made_elsewhere_reads_in_the_success_tone", async () => {
  const fake = new FakeApi();
  const id = fake.plantPendingAction({ subject: "Send the weekly report", status: "approved", answered_by: { kind: "user", id: "usr_2" }, answered_at: "2026-12-20T10:00:00.000Z" });
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on(
    "GET",
    `/v1/pending-actions/${id}`,
    async (req) => {
      await held;
      return fake.answerUnheld(req);
    },
    100,
  );
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const loading = await screen.findByTestId("pending-loading");
  await waitFor(() => expect(within(loading).getByRole("status")).toHaveTextContent("Loading the request"));
  // Its status is spoken: not inside the busy placeholder.
  expect(within(loading).getByRole("status").closest("[aria-busy]")).toBeNull();
  expect(loading.querySelector("[aria-busy=true]")).not.toBeNull();
  release();
  const answer = await screen.findByTestId("pending-answer");
  expect(answer.querySelector("svg")).toHaveClass("text-success");
});
