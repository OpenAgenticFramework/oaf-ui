// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The assistant's publish card for a draft with no passing latest test (OpenAgenticFramework#628): it
 * says why, offers no Approve, and offers the person their own publish with a reason.
 */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import type { PendingAction } from "../m09/PendingActions";
import { testGateOf, type Workflow } from "../m08/workflows";
import { ApprovalCard } from "./ApprovalCard";

const publish = {
  id: "pa_1",
  kind: "assistant_change",
  status: "open",
  subject: "Publish this workflow: Digest",
  description: null,
  change_diff: null,
  confirms: { operation_id: "publishWorkflow", target_kind: "workflow", target_id: "wf_1", revision: 3 },
} as unknown as PendingAction;

test("the publish card of a draft whose latest test failed offers Publish anyway, never Approve", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const publishAnyway = vi.fn(async () => 2);
  const gate = testGateOf({ last_test: { run_id: "run_bad", outcome: "failed", finished_at: "" } } as unknown as Workflow);
  await renderSignedIn(fake, () => <ApprovalCard action={publish} gate={gate} onPublishAnyway={publishAnyway} onAnswered={() => undefined} />);
  const card = await screen.findByTestId("approval-card");
  const shown = within(card).getByTestId("approval-test-gate");
  expect(shown).toHaveTextContent("Last test failed.");
  expect(within(shown).getByRole("link", { name: "See the test run" })).toHaveAttribute("href", "/runs/run_bad");
  expect(within(card).getByRole("button", { name: "Approve" })).toBeDisabled();
  await user.click(within(card).getByRole("button", { name: "Publish anyway" }));
  expect(await within(card).findByText("Give a reason to publish anyway.")).toBeVisible();
  expect(publishAnyway).not.toHaveBeenCalled();
  await user.type(within(card).getByLabelText("Why publish with failing tests?"), "Checked by hand");
  await user.click(within(card).getByRole("button", { name: "Publish anyway" }));
  expect(publishAnyway).toHaveBeenCalledWith("Checked by hand");
  // Published once: the card says so and offers it no more.
  expect(await within(card).findByTestId("approval-published")).toHaveTextContent("Published as version 2.");
  expect(within(card).queryByRole("button", { name: "Publish anyway" })).toBeNull();
});

test("a draft with no completed test says so; one whose latest test passed keeps the card as it was", async () => {
  const fake = new FakeApi();
  const none = testGateOf({ last_test: null } as unknown as Workflow);
  expect(none).toEqual({ reason: "no_passing_test" });
  const view = await renderSignedIn(fake, () => <ApprovalCard action={publish} gate={none} onAnswered={() => undefined} />);
  expect(within(await screen.findByTestId("approval-card")).getByTestId("approval-test-gate")).toHaveTextContent("No passing test of this version yet.");
  view.unmount();
  const passed = testGateOf({ last_test: { run_id: "run_ok", outcome: "passed", finished_at: "" } } as unknown as Workflow);
  expect(passed).toBeNull();
  await renderSignedIn(fake, () => <ApprovalCard action={publish} gate={passed} onAnswered={() => undefined} />);
  const card = await screen.findByTestId("approval-card");
  expect(within(card).queryByTestId("approval-test-gate")).toBeNull();
  expect(within(card).getByRole("button", { name: "Approve" })).toBeEnabled();
});

test("a change-risk card reads as the agent's name and its fields in words, the platform's text behind details (OpenAgenticFramework#646)", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "News Item Classifier" });
  const action = {
    ...publish,
    confirms: null,
    kind: "tool_approval",
    subject: "Approve agents.update_draft",
    description: `The assistant wants to call agents.update_draft on ${agent.id}, which has been published. It changes: examples, input_schema (widens what it can do or reach), output_schema, prompt. Approve to let this change be written to its next version; reject to refuse it.`,
  } as unknown as PendingAction;
  await renderSignedIn(fake, () => <ApprovalCard action={action} onAnswered={() => undefined} />);
  // The card sits under the page's h1 with no h2 between: its title is an h2, so no level is skipped (oaf-ui#167).
  expect(await screen.findByRole("heading", { level: 2, name: "Change News Item Classifier (published)" })).toBeVisible();
  const card = screen.getByTestId("approval-card");
  expect(card).toHaveTextContent("It changes: examples, input fields (widens what it can do or reach), answer format, instructions.");
  expect(within(card).getByText("Show details")).toBeVisible();
});

test("a gated publish card does not show the assistant's 'Latest test run' line as if it were enough, and says how to get out without overriding (OpenAgenticFramework#779)", async () => {
  const fake = new FakeApi();
  const asked = {
    ...publish,
    description: "Publish this workflow at revision 17.\n\nLatest test run: run_01a23f3bcae67386bac8794b24d6fc05, succeeded, ended 2026-12-04T04:08:27Z.",
  } as unknown as PendingAction;
  const gate = testGateOf({ last_test: null } as unknown as Workflow);
  const view = await renderSignedIn(fake, () => <ApprovalCard action={asked} gate={gate} onAnswered={() => undefined} />);
  const card = await screen.findByTestId("approval-card");
  const shown = within(card).getByTestId("approval-description");
  expect(shown).toHaveTextContent("Publish this workflow at revision 17.");
  expect(shown).not.toHaveTextContent("Latest test run");
  const gateText = within(card).getByTestId("approval-test-gate");
  expect(gateText).toHaveTextContent("No passing test of this version yet.");
  expect(gateText).toHaveTextContent("To have the assistant test it first, reject this request and ask it to.");
  expect(within(card).getByRole("button", { name: "Reject" })).toBeEnabled();
  view.unmount();
  // Without a gate the line is the card's own news, in words (oaf-ui#141): see the next test.
  await renderSignedIn(fake, () => <ApprovalCard action={asked} gate={null} onAnswered={() => undefined} />);
  expect(await screen.findByTestId("approval-latest-test")).toHaveTextContent("Done");
});

test("a publish card says its latest test run in words: its status, how long ago it ended and a link, never the raw id or ISO date (oaf-ui#141, A7)", async () => {
  const fake = new FakeApi();
  const ended = new Date(Date.now() - 5 * 60_000).toISOString().replace("Z", "282Z");
  const asked = {
    ...publish,
    description: `Publish this agent at revision 2.\n\nLatest test run: run_01a27bde845973f6a6e72cb17b5081b8, succeeded, ended ${ended}.`,
  } as unknown as PendingAction;
  await renderSignedIn(fake, () => <ApprovalCard action={asked} gate={null} onAnswered={() => undefined} />);
  const card = await screen.findByTestId("approval-card");
  const line = within(card).getByTestId("approval-latest-test");
  expect(line).toHaveTextContent("Latest test run, ended 5 min. ago:");
  expect(line).toHaveTextContent("Done");
  expect(within(line).getByRole("link", { name: "Open the test run" })).toHaveAttribute("href", "/runs/run_01a27bde845973f6a6e72cb17b5081b8");
  // The full date is the time's title; the id and the ISO text are not in the card's words.
  expect(line.querySelector("time")).toHaveAttribute("dateTime", ended);
  const shown = within(card).getByTestId("approval-description");
  expect(shown).toHaveTextContent("Publish this agent at revision 2.");
  for (const p of [...card.querySelectorAll(":scope > p"), shown]) {
    expect(p.textContent).not.toContain("run_01a27bde");
    expect(p.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
  }
});

test("a test line in another form is shown as the assistant wrote it", async () => {
  const fake = new FakeApi();
  const asked = { ...publish, description: "Publish this agent at revision 2.\n\nLatest test run: none yet." } as unknown as PendingAction;
  await renderSignedIn(fake, () => <ApprovalCard action={asked} gate={null} onAnswered={() => undefined} />);
  expect(await screen.findByTestId("approval-card")).toHaveTextContent("Latest test run: none yet.");
  expect(screen.queryByTestId("approval-latest-test")).toBeNull();
});

test("answered in one step: Approve answers on the card, the comment folded in it, and the external effects listed (#120)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const id = fake.plantPendingAction({ kind: "assistant_change", subject: "Publish this workflow: Digest", tool_id: "workflows.request_publish" });
  const action = fake.pendingActions.find((a) => a.id === id)! as unknown as PendingAction;
  const answered = vi.fn();
  await renderSignedIn(fake, () => <ApprovalCard action={action} effects={["Will be able to send messages through Acme mail"]} onAnswered={answered} />);
  const card = await screen.findByTestId("approval-card");
  expect(within(within(card).getByTestId("approval-effects")).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Will be able to send messages through Acme mail"]);
  await user.click(within(card).getByText("Why it asks, and add a comment"));
  await user.type(within(card).getByLabelText("Comment (optional)"), "Start next week");
  await user.click(within(card).getByRole("button", { name: "Approve" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  await vi.waitFor(() => expect(answered).toHaveBeenCalled());
  expect(fake.requestsTo(`/v1/pending-actions/${id}/approve`, "POST").map((r) => r.body)).toEqual([{ comment: "Start next week" }]);
});

test("an Approve the service refuses (403 auth.forbidden) says who can answer instead, and the card stays", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const id = fake.plantPendingAction({ kind: "assistant_change", subject: "Publish this workflow: Digest", tool_id: "workflows.request_publish" });
  const action = fake.pendingActions.find((a) => a.id === id)! as unknown as PendingAction;
  fake.failNext("POST", `/v1/pending-actions/${id}/approve`, 403, "auth.forbidden");
  const answered = vi.fn();
  await renderSignedIn(fake, () => <ApprovalCard action={action} onAnswered={answered} />);
  const card = await screen.findByTestId("approval-card");
  await user.click(within(card).getByRole("button", { name: "Approve" }));
  expect(await within(card).findByRole("alert")).toHaveTextContent("You can't answer this one. Ask the person who started the run or an admin.");
  expect(answered).not.toHaveBeenCalled();
  expect(within(card).getByRole("button", { name: "Approve" })).toBeEnabled();
});

test("the card waits in the Needs you look and its warnings are amber, never danger red (F-035, F-041)", async () => {
  const fake = new FakeApi();
  const gate = testGateOf({ last_test: null } as unknown as Workflow);
  await renderSignedIn(fake, () => <ApprovalCard action={publish} gate={gate} onAnswered={() => undefined} />);
  const card = await screen.findByTestId("approval-card");
  const waiting = within(card).getByTestId("approval-waiting");
  // The solid Needs you pill (its slow ring stops once seen), then the words.
  const pill = waiting.querySelector('[data-state="waiting_for_person"]');
  expect(pill).toHaveTextContent("Needs you");
  expect(pill).toHaveClass("bg-needs-you", "text-fg-on-needs-you", "fb-ring-attention");
  // The tests gate is a warning: its icon in the warning tone, tilting once.
  const icon = within(card).getByTestId("approval-test-gate").querySelector("svg");
  expect(icon).toHaveClass("text-warning", "fb-tilt-once");
  expect(icon).not.toHaveClass("text-danger");
});

test("a tool approval worded by the platform reads as the step in words; the tool id stays behind details", async () => {
  // The platform's own words for a tool approval (M09's ledger), as an install's assistant test saw them.
  const ask = {
    id: "pa_tool",
    kind: "tool_approval",
    status: "open",
    subject: "Approve agents.create",
    description: "The run wants to call agents.create, which writes or acts. Approve to let the call happen; reject to refuse it.",
    change_diff: null,
    confirms: null,
    tool_id: "agents.create",
  } as unknown as PendingAction;
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <ApprovalCard action={ask} onAnswered={() => undefined} />);
  const card = await screen.findByTestId("approval-card");
  expect(within(card).getByRole("heading", { level: 2 })).toHaveTextContent(/^Create the agent$/);
  expect(within(card).getByTestId("approval-description")).toHaveTextContent("The assistant asks before it takes this step, because it writes or acts. Approve to let it happen; reject to refuse it.");
  // The id is read nowhere but in the platform's own text, folded under details.
  const details = within(card).getByText("Show details").closest("details")!;
  expect(details).not.toHaveAttribute("open");
  expect(details).toHaveTextContent("The run wants to call agents.create");
  details.remove();
  expect(card).not.toHaveTextContent("agents.create");
});
