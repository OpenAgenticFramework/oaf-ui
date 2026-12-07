// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import PendingActions, { PendingActionPage, isOwnAction } from "./PendingActions";

function seeded() {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Report bot" });
  fake.plantPendingAction({ id: "pact_closed", subject: "Old one", status: "rejected", created_by_kind: "session", created_by_subject: "usr_2" });
  const { runId, actionId } = fake.plantWaitingRun({
    action: { subject: "Send the weekly report", deadline: "2026-11-30T17:00:00.000Z", deadline_outcome: "reject" },
  });
  return { fake, runId, actionId };
}

test("the creator rule: only a person's own action is theirs, never a run's", () => {
  const base = { created_by_subject: "usr_1" } as const;
  expect(isOwnAction({ ...base, created_by_kind: "session" } as never, { user_id: "usr_1" })).toBe(true);
  expect(isOwnAction({ ...base, created_by_kind: "api_key" } as never, { user_id: "usr_1" })).toBe(true);
  expect(isOwnAction({ ...base, created_by_kind: "session" } as never, { user_id: "usr_2" })).toBe(false);
  // A run-created action has no person as its creator, even one whose id happens to be there.
  expect(isOwnAction({ ...base, created_by_kind: "run" } as never, { user_id: "usr_1" })).toBe(false);
});

test("the list opens on open actions, with kind, subject, run, deadline and its outcome, and creator", async () => {
  const { fake, runId } = seeded();
  await renderSignedIn(fake, () => <PendingActions />);

  const table = await screen.findByRole("table", { name: "Pending actions" });
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows).toHaveLength(1);
  const row = rows[0];
  expect(within(row).getByRole("link", { name: "Send the weekly report" })).toBeVisible();
  expect(row).toHaveTextContent("Tool approval");
  expect(within(row).getByRole("link", { name: runId })).toHaveAttribute("href", `/runs/${runId}`);
  expect(within(row).getByTestId("pending-deadline")).toHaveTextContent("then rejected");
  expect(row).toHaveTextContent("A run");
  expect(row).toHaveTextContent("Open");
  expect(fake.requestsTo("/v1/pending-actions", "GET").at(-1)?.query.get("status")).toBe("open");
  expect(screen.queryByText("Old one")).toBeNull();
});

test("approve_pending_action_with_comment_resumes_run", async () => {
  const { fake, actionId, runId } = seeded();
  await renderSignedIn(fake, () => <PendingActionPage actionId={actionId} />);
  const user = userEvent.setup();

  // A run-created action: the person who started the run may answer it.
  await user.click(await screen.findByRole("button", { name: "Approve" }));
  const dialog = await screen.findByRole("dialog", { name: "Approve this?" });
  // Nothing is sent until the dialog is confirmed.
  expect(fake.requestsTo(`/v1/pending-actions/${actionId}/approve`)).toHaveLength(0);
  await user.type(within(dialog).getByLabelText("Comment (optional)"), "Looks right.");
  await user.click(within(dialog).getByRole("button", { name: "Approve" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo(`/v1/pending-actions/${actionId}/approve`)[0].body).toEqual({ comment: "Looks right." });
  expect(await screen.findByRole("status")).toHaveTextContent("Approved. The run it was holding goes on.");
  expect(screen.getByTestId("pending-comment")).toHaveTextContent("Looks right.");
  // The run it held goes on: its next events are the answer and its success.
  const { data } = await fake.fetch(new Request(`${fake.baseUrl}/v1/runs/${runId}/events?after=1.5`, { headers: { authorization: `Bearer ${fake.lastToken}` } })).then(async (r) => ({ data: (await r.json()) as { items: { type: string }[] } }));
  expect(data.items.map((e) => e.type)).toContain("run.pending_action.approved");
});

test("own_pending_action_cannot_be_answered", async () => {
  const fake = new FakeApi();
  const id = fake.plantPendingAction({ kind: "workflow_approval", subject: "Publish it", created_by_kind: "session", created_by_subject: fake.me.user_id });
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);

  expect(await screen.findByTestId("pending-self-note")).toHaveTextContent("You cannot answer a pending action you created.");
  expect(screen.getByTestId("pending-creator")).toHaveTextContent("You");
  expect(screen.getByRole("button", { name: "Approve" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Reject" })).toBeDisabled();
});

test("a self-answer the service refuses anyway is shown by its key", async () => {
  // Another credential of the same person: the screen cannot tell, the service can.
  const fake = new FakeApi();
  const id = fake.plantPendingAction({ kind: "workflow_approval", subject: "Publish it", created_by_kind: "api_key", created_by_subject: "key_9" });
  fake.failNext("POST", `/v1/pending-actions/${id}/reject`, 403, "pending_action.self_answer");
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Reject" }));
  const dialog = await screen.findByRole("dialog", { name: "Reject this?" });
  await user.click(within(dialog).getByRole("button", { name: "Reject" }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("You cannot answer a pending action you created.");
});

test("second_answer_shows_already_answered", async () => {
  const { fake, actionId } = seeded();
  await renderSignedIn(fake, () => <PendingActionPage actionId={actionId} />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Reject" }));
  const dialog = await screen.findByRole("dialog", { name: "Reject this?" });
  // Somebody else gets there first.
  fake.answerAsSomebodyElse(actionId, "approve");
  await user.click(within(dialog).getByRole("button", { name: "Reject" }));

  expect(await within(dialog).findByRole("alert")).toHaveTextContent("This pending action has already been answered.");
  // The page behind it catches up: it was approved, by somebody else.
  await waitFor(() => expect(screen.getByTestId("pending-answer")).toHaveTextContent("usr_other"));
  await user.click(within(dialog).getByRole("button", { name: "Got it" }));
  expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
});

test("a form is answered with its values, not a yes or no, and a failed read is shown", async () => {
  const fake = new FakeApi();
  const id = fake.plantPendingAction({ kind: "form", subject: "Fill this in", form_schema: { type: "object", properties: { note: { type: "string", title: "Note" } }, required: ["note"] } });
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();
  const note = await screen.findByLabelText("Note (required)");
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  await user.type(note, "All good");
  await user.click(screen.getByRole("button", { name: "Send answer" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Sent. The workflow it was holding goes on.");
  expect(fake.formSubmissions).toEqual([{ actionId: id, values: { note: "All good" } }]);
  expect(fake.requestsTo(`/v1/pending-actions/${id}/submit`, "POST")).toHaveLength(1);

  const missing = new FakeApi();
  await renderSignedIn(missing, () => <PendingActionPage actionId="pact_nope" />);
  expect(await screen.findByText("Pending action not found.")).toBeVisible();
});
