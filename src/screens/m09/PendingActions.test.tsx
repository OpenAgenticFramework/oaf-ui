// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Needs you (oaf-ui#10, #108, #137): the inbox and one request's own page, as the mockup
 * `needs-you.html` draws them. Approve and Reject answer at once, with no dialog.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { errorResponse, FakeApi } from "../../api/fake";
import { robotFeatures } from "../../ds/avatar";
import { i18n } from "../../i18n";
import { plantE1Run } from "../../api/fake.workflowRuns";
import { markupOf, renderSignedIn } from "../harness";
import PendingActions, { PendingActionPage, isOwnAction } from "./PendingActions";

function seeded() {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Report bot" });
  fake.plantPendingAction({ id: "pact_closed", subject: "Old one", status: "rejected", created_by_kind: "session", created_by_subject: "usr_2" });
  const { runId, actionId } = fake.plantWaitingRun({
    agentId: agent.id,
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

test("the list opens on what needs you: the subject, its kind, what waits by name, who asked, the deadline and one word for its state", async () => {
  const { fake, runId } = seeded();
  await renderSignedIn(fake, () => <PendingActions />);

  const table = await screen.findByRole("table", { name: "Requests" });
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows).toHaveLength(1);
  const row = rows[0];
  expect(within(row).getByRole("link", { name: "Send the weekly report" })).toHaveAttribute("href", expect.stringMatching(/^\/runs\/pending\//));
  expect(within(row).getByTestId("pending-meta")).toHaveTextContent("Tool approval");
  // What waits on it is named, never by its run's id.
  await waitFor(() => expect(within(row).getByTestId("pending-what")).toHaveTextContent("Report bot"));
  expect(within(row).getByTestId("pending-creator")).toHaveTextContent("Asked by its run");
  expect(within(row).getByRole("link", { name: "Open its run: Report bot" })).toHaveAttribute("href", `/runs/${runId}`);
  expect(row).not.toHaveTextContent(runId);
  expect(within(row).getByTestId("pending-deadline")).toHaveTextContent(", then rejected");
  expect(row.querySelector("[data-pending-status]")).toHaveTextContent("Needs you");

  // The filter says how many wait; the header says it in words.
  expect(screen.getByRole("radio", { name: "Needs you (1)" })).toBeChecked();
  expect(screen.getByTestId("pending-count")).toHaveTextContent("1 waiting on someone");
  expect(fake.requestsTo("/v1/pending-actions", "GET").at(-1)?.query.get("status")).toBe("open");
  expect(screen.queryByText("Old one")).toBeNull();
});

test("a request held by a workflow run opens it on the canvas (oaf-ui#139); an agent's run keeps the run page", async () => {
  const { fake, runId } = seeded();
  const wf = plantE1Run(fake, { until: "waiting", advance: true });
  await renderSignedIn(fake, () => <PendingActions />);

  const table = await screen.findByRole("table", { name: "Requests" });
  const workflowRow = (await within(table).findByRole("link", { name: "Approve the urgent ticket" })).closest("tr")!;
  const canvas = await within(workflowRow).findByRole("link", { name: /Open on the canvas/ });
  expect(canvas).toHaveAttribute("href", `/workflows/${wf.workflowId}?tab=runs&run=${wf.runId}`);
  expect(within(workflowRow).queryByRole("link", { name: /Open its run/ })).toBeNull();

  const agentRow = (await within(table).findByRole("link", { name: "Send the weekly report" })).closest("tr")!;
  expect(await within(agentRow).findByRole("link", { name: "Open its run: Report bot" })).toHaveAttribute("href", `/runs/${runId}`);
  // The workflow's own read is the answer to "may they open it": the lists of everything readable are not read for a link.
  expect(fake.requestsTo("/v1/workflows", "GET")).toHaveLength(0);
  expect(fake.requestsTo("/v1/agents", "GET")).toHaveLength(0);
});

test("a workflow the person cannot read keeps 'Open its run' on the run page", async () => {
  const fake = new FakeApi();
  const wf = plantE1Run(fake, { until: "waiting", advance: true });
  fake.failNext("GET", `/v1/workflows/${wf.workflowId}`, 403, "auth.forbidden");
  await renderSignedIn(fake, () => <PendingActions />);
  const table = await screen.findByRole("table", { name: "Requests" });
  const row = (await within(table).findByRole("link", { name: "Approve the urgent ticket" })).closest("tr")!;
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${wf.workflowId}`, "GET")).toHaveLength(1));
  const link = await within(row).findByRole("link", { name: /Open its run/ });
  expect(link).toHaveAttribute("href", `/runs/${wf.runId}`);
  expect(within(row).queryByRole("link", { name: /Open on the canvas/ })).toBeNull();
});

test("the canvas link of a request reads in Spanish", async () => {
  const fake = new FakeApi();
  const wf = plantE1Run(fake, { until: "waiting", advance: true });
  await i18n.changeLanguage("es");
  try {
    await renderSignedIn(fake, () => <PendingActions />);
    const link = await screen.findByRole("link", { name: /Abrir en el lienzo/ });
    expect(link).toHaveAttribute("href", `/workflows/${wf.workflowId}?tab=runs&run=${wf.runId}`);
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("a workflow's request page says Open on the canvas too, and goes to the run on its workflow", async () => {
  const fake = new FakeApi();
  const wf = plantE1Run(fake, { until: "waiting", advance: true });
  await renderSignedIn(fake, () => <PendingActionPage actionId={wf.actionId} />);
  const held = await screen.findByTestId("pending-run");
  const link = await within(held).findByRole("link", { name: "Open on the canvas" });
  expect(link).toHaveAttribute("href", `/workflows/${wf.workflowId}?tab=runs&run=${wf.runId}`);
});

test("All shows answered requests too, each with who answered and its state", async () => {
  const { fake } = seeded();
  fake.members.push({ user_id: "usr_3", membership_id: "mem_10", name: "Carla Ruiz", email: "carla@example.test", role: "builder", language: "es" });
  fake.plantPendingAction({ id: "pact_ok", subject: "Publish it", status: "approved", answered_by: { kind: "user", id: "usr_3" }, answered_by_kind: "session" });
  fake.plantPendingAction({ id: "pact_late", subject: "Too late", status: "expired", answered_by_kind: "deadline" });
  await renderSignedIn(fake, () => <PendingActions />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("radio", { name: "All" }));
  const table = await screen.findByRole("table", { name: "Requests" });
  const rowOf = async (name: string) => (await within(table).findByRole("link", { name })).closest("tr")!;
  // "All" asks for every status; the open page is still read for the count.
  await waitFor(() => expect(fake.requestsTo("/v1/pending-actions", "GET").some((r) => r.query.get("status") === null)).toBe(true));
  const approved = await rowOf("Publish it");
  await waitFor(() => expect(approved).toHaveTextContent("Approved by Carla Ruiz."));
  expect(approved.querySelector("[data-pending-status]")).toHaveTextContent("Approved");
  expect(await rowOf("Too late")).toHaveTextContent("It passed its deadline.");
  expect((await rowOf("Too late")).querySelector("[data-pending-status]")).toHaveTextContent("Expired");
  // An answered request has no "Open its run": nothing waits on it any more.
  expect(within(approved).queryByRole("link", { name: /Open its run/ })).toBeNull();
});

test("nothing waiting says so, and offers the answered ones", async () => {
  const fake = new FakeApi();
  fake.plantPendingAction({ id: "pact_closed", subject: "Old one", status: "rejected" });
  await renderSignedIn(fake, () => <PendingActions />);
  const user = userEvent.setup();

  expect(await screen.findByRole("heading", { name: "Nothing is waiting on you" })).toBeVisible();
  // The runs pages' one width (LAYOUT.md "Page widths"); the empty box keeps the reading width inside it.
  expect(document.querySelector("[data-page]")).toHaveAttribute("data-width", "wide");
  expect(screen.getByRole("heading", { name: "Nothing is waiting on you" }).closest("[data-card-grid-empty]")).not.toBeNull();
  await user.click(screen.getByRole("button", { name: "See answered requests" }));
  expect(await screen.findByRole("link", { name: "Old one" })).toBeVisible();
  expect(screen.getByRole("radio", { name: "All" })).toBeChecked();
});

test("approve_pending_action_with_comment_resumes_run: Approve answers at once, no dialog", async () => {
  const { fake, actionId, runId } = seeded();
  await renderSignedIn(fake, () => <PendingActionPage actionId={actionId} />);
  const user = userEvent.setup();

  expect(await screen.findByRole("heading", { level: 1, name: "Send the weekly report" })).toBeVisible();
  expect(document.querySelector("[data-page]")).toHaveAttribute("data-width", "wide");
  expect(screen.getByTestId("pending-deadline")).toHaveTextContent("If nobody does, it is rejected.");
  // The run it holds, by name, with its id to quote and the way to it.
  const held = screen.getByTestId("pending-run");
  await waitFor(() => expect(within(held).getByTestId("pending-run-title")).toHaveTextContent("Report bot"));
  expect(within(held).getByTestId("run-id")).toHaveTextContent(runId);
  expect(within(held).getByRole("link", { name: "Open its run" })).toHaveAttribute("href", `/runs/${runId}`);
  await waitFor(() => expect(screen.getByTestId("pending-what")).toHaveAttribute("href", expect.stringMatching(/^\/agents\//)));

  await user.click(screen.getByText("Add a comment"));
  await user.type(screen.getByLabelText("Comment (optional)"), "Looks right.");
  await user.click(screen.getByRole("button", { name: "Approve" }));
  expect(screen.queryByRole("dialog")).toBeNull();

  await waitFor(() => expect(fake.requestsTo(`/v1/pending-actions/${actionId}/approve`)).toHaveLength(1));
  expect(fake.requestsTo(`/v1/pending-actions/${actionId}/approve`)[0].body).toEqual({ comment: "Looks right." });
  expect(await screen.findByRole("status")).toHaveTextContent("Approved. The run it was holding goes on.");
  expect(screen.getByTestId("pending-comment")).toHaveTextContent("Looks right.");
  // One word for the state, now that it is answered; nothing more to press.
  await waitFor(() => expect(document.querySelector("[data-pending-status]")).toHaveTextContent("Approved"));
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  // The run it held goes on: its next events are the answer and its success.
  const { data } = await fake
    .fetch(new Request(`${fake.baseUrl}/v1/runs/${runId}/events?after=1.5`, { headers: { authorization: `Bearer ${fake.lastToken}` } }))
    .then(async (r) => ({ data: (await r.json()) as { items: { type: string }[] } }));
  expect(data.items.map((e) => e.type)).toContain("run.pending_action.approved");
});

test("own_pending_action_cannot_be_answered: a banner says who can, and nothing is offered", async () => {
  const fake = new FakeApi();
  const id = fake.plantPendingAction({ kind: "workflow_approval", subject: "Publish it", created_by_kind: "session", created_by_subject: fake.me.user_id });
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);

  expect(await screen.findByTestId("pending-self-note")).toHaveTextContent("You cannot answer a request you made");
  expect(screen.getByTestId("pending-self-note")).toHaveTextContent("Somebody else in this workspace has to.");
  expect(screen.getByRole("button", { name: "Copy link" })).toBeVisible();
  expect(screen.getByTestId("pending-creator")).toHaveTextContent("Asked by you");
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
});

test("a self-answer the service refuses anyway is shown by its key", async () => {
  // Another credential of the same person: the screen cannot tell, the service can.
  const fake = new FakeApi();
  const id = fake.plantPendingAction({ kind: "workflow_approval", subject: "Publish it", created_by_kind: "api_key", created_by_subject: "key_9" });
  fake.failNext("POST", `/v1/pending-actions/${id}/reject`, 403, "pending_action.self_answer");
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Reject" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("You cannot answer a pending action you created.");
});

test("second_answer_shows_already_answered", async () => {
  const { fake, actionId } = seeded();
  await renderSignedIn(fake, () => <PendingActionPage actionId={actionId} />);
  const user = userEvent.setup();

  const reject = await screen.findByRole("button", { name: "Reject" });
  // Somebody else gets there first.
  fake.answerAsSomebodyElse(actionId, "approve");
  await user.click(reject);

  expect(await screen.findByRole("alert")).toHaveTextContent("This pending action has already been answered.");
  // The page catches up: it was approved, by somebody else.
  await waitFor(() => expect(screen.getByTestId("pending-answer")).toHaveTextContent("usr_other"));
  expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
});

test("a form is answered with its values, not a yes or no", async () => {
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
});

test("a request that is not there says it in the shared words, not with the service's message", async () => {
  await renderSignedIn(new FakeApi(), () => <PendingActionPage actionId="pact_nope" />);
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("We can't find this request, or you can't open it");
  expect(screen.queryByText("Pending action not found.")).toBeNull();
});

test("a request this person may not open reads exactly as one that does not exist", async () => {
  const pages: string[] = [];
  const titles: string[] = [];
  for (const [status, code] of [
    [404, "pending_action.not_found"],
    [403, "auth.forbidden"],
  ] as const) {
    const fake = new FakeApi();
    fake.on(
      "GET",
      "/v1/pending-actions/pact_x",
      () => new Response(JSON.stringify({ error: { code, message: "x", message_key: `errors.${code}`, details: {}, request_id: "req_1" } }), { status, headers: { "content-type": "application/json" } }),
      Infinity,
    );
    const view = await renderSignedIn(fake, () => <PendingActionPage actionId="pact_x" />);
    const page = await screen.findByTestId("definition-unavailable");
    expect(within(page).getByRole("heading", { level: 1 })).toHaveTextContent("We can't find this request, or you can't open it");
    expect(screen.getByRole("link", { name: "Needs you" })).toHaveAttribute("href", "/runs/pending");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(view.container).not.toHaveTextContent("pact_x");
    pages.push(markupOf(view.container));
    titles.push(document.title);
    view.unmount();
  }
  expect(pages[1]).toBe(pages[0]);
  expect(titles[1]).toBe(titles[0]);
  expect(titles[0]).toBe("We can't find this request, or you can't open it - OpenAgenticFramework");
});

test("a request page in Spanish says the same in Spanish, whichever refusal came", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = new FakeApi();
    fake.failNext("GET", "/v1/pending-actions/pact_y", 404, "pending_action.not_found");
    await renderSignedIn(fake, () => <PendingActionPage actionId="pact_y" />);
    const page = await screen.findByTestId("definition-unavailable");
    expect(within(page).getByRole("heading", { level: 1 })).toHaveTextContent("No encontramos esta solicitud, o no puedes abrirla");
    expect(screen.getByRole("link", { name: "Te necesita" })).toHaveAttribute("href", "/runs/pending");
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("a refusal that says nothing about existence still shows its message on the request page", async () => {
  const fake = new FakeApi();
  fake.failNext("GET", "/v1/pending-actions/pact_z", 500, "platform.internal");
  await renderSignedIn(fake, () => <PendingActionPage actionId="pact_z" />);
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.queryByTestId("definition-unavailable")).toBeNull();
});

// "Answer it" stays visible for everyone, because the service gives no flag that says who may answer.
// When it refuses (403, `auth.forbidden`) the page says what to do, in place (oaf-ui, UX redesign P3-5).
for (const decision of ["Approve", "Reject"] as const) {
  test(`a_refused_${decision.toLowerCase()}_(403_auth.forbidden)_says_who_can_answer_instead_of_the_generic_error`, async () => {
    const fake = new FakeApi();
    const id = fake.plantPendingAction({ kind: "workflow_approval", subject: "Publish it", created_by_kind: "session", created_by_subject: "usr_9" });
    fake.failNext("POST", `/v1/pending-actions/${id}/${decision.toLowerCase()}`, 403, "auth.forbidden");
    await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: decision }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("You can't answer this one. Ask the person who started the run or an admin.");
    expect(alert).not.toHaveTextContent("You do not have permission");
    // The message is announced and holds the focus; the answer buttons stay, enabled.
    await waitFor(() => expect(alert).toHaveFocus());
    expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();
  });
}

test("a_refused_answer_that_is_not_a_403_keeps_the_general_message", async () => {
  const fake = new FakeApi();
  const id = fake.plantPendingAction({ kind: "workflow_approval", subject: "Publish it", created_by_kind: "session", created_by_subject: "usr_9" });
  fake.failNext("POST", `/v1/pending-actions/${id}/approve`, 500, "platform.internal");
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Approve" }));
  const alert = await screen.findByRole("alert");
  expect(alert).not.toHaveTextContent("You can't answer this one");
  expect(screen.queryByTestId("answer-forbidden")).toBeNull();
  expect(alert).not.toHaveFocus();
});

test("a_403_that_is_not_auth.forbidden_keeps_its_own_message", async () => {
  const fake = new FakeApi();
  const id = fake.plantPendingAction({ kind: "workflow_approval", subject: "Publish it", created_by_kind: "api_key", created_by_subject: "key_9" });
  fake.failNext("POST", `/v1/pending-actions/${id}/approve`, 403, "pending_action.self_answer");
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Approve" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("You cannot answer a pending action you created.");
  expect(screen.queryByTestId("answer-forbidden")).toBeNull();
});

test("a_refused_answer_says_who_can_answer_in_spanish", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = new FakeApi();
    const id = fake.plantPendingAction({ kind: "workflow_approval", subject: "Publish it", created_by_kind: "session", created_by_subject: "usr_9" });
    fake.failNext("POST", `/v1/pending-actions/${id}/approve`, 403, "auth.forbidden");
    await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Aprobar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No puedes responder esta. Pídele a quien inició la ejecución o a un administrador.");
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("a_refused_form_answer_(403_auth.forbidden)_says_who_can_answer_and_keeps_what_was_typed", async () => {
  const fake = new FakeApi();
  const id = fake.plantPendingAction({ kind: "form", subject: "Fill this in", form_schema: { type: "object", properties: { note: { type: "string", title: "Note" } }, required: ["note"] } });
  fake.failNext("POST", `/v1/pending-actions/${id}/submit`, 403, "auth.forbidden");
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText("Note (required)"), "all good");
  await user.click(screen.getByRole("button", { name: "Send answer" }));
  expect(await screen.findByTestId("answer-forbidden")).toHaveTextContent("You can't answer this one. Ask the person who started the run or an admin.");
  expect(screen.getByLabelText("Note (required)")).toHaveValue("all good");
});

test("while the first page is read the inbox shows the loading bar, label and skeleton, busy, then the rows", async () => {
  const { fake } = seeded();
  let answer: () => void = () => {};
  const gate = new Promise<void>((resolve) => (answer = resolve));
  // Both reads of the page (the shown list and the open count) wait for the gate.
  fake.on(
    "GET",
    "/v1/pending-actions",
    async (req) => {
      await gate;
      return fake.answerUnheld(req);
    },
    2,
  );
  await renderSignedIn(fake, () => <PendingActions />);
  const loading = screen.getByTestId("pending-loading");
  await waitFor(() => expect(within(loading).getByRole("status")).toHaveTextContent("Loading requests"));
  // Its status is spoken: not inside the busy placeholder.
  expect(within(loading).getByRole("status").closest("[aria-busy]")).toBeNull();
  expect(loading.querySelector("[aria-busy=true]")).not.toBeNull();
  expect(loading.querySelectorAll("[data-skeleton]")).toHaveLength(3);
  answer();
  expect(await screen.findByRole("table", { name: "Requests" })).toBeVisible();
  expect(screen.queryByTestId("pending-loading")).toBeNull();
  // The open request's word is the solid Needs you pill.
  expect(document.querySelector("[data-pending-status] [data-state]")).toHaveClass("bg-needs-you");
});

test("a request held by an agent the person may not read names it in words with its robot, never generic words or its id, and links nowhere", async () => {
  const { fake, actionId } = seeded();
  const agentId = fake.agents[0].id;
  fake.on("GET", `/v1/agents/${agentId}`, () => errorResponse(404, "agent.not_found"), 20);
  const { unmount } = await renderSignedIn(fake, () => <PendingActions />);
  const row = within(await screen.findByRole("table", { name: "Requests" })).getAllByRole("row")[1];
  await waitFor(() => expect(within(row).getByTestId("pending-what")).toHaveTextContent("An agent you can't see"));
  // Its robot, from the robot lookup (the empty tile until it answers).
  await waitFor(() => expect(within(row).getByTestId("agent-avatar")).toHaveAttribute("data-hue", String(robotFeatures(fake.agents[0].avatar_seed).hue)));
  expect(within(row).getByTestId("agent-avatar-robot")).toBeInTheDocument();
  expect(row).not.toHaveTextContent("Agent run");
  expect(row).not.toHaveTextContent(agentId);
  unmount();

  await renderSignedIn(fake, () => <PendingActionPage actionId={actionId} />);
  await screen.findByRole("heading", { level: 1, name: "Send the weekly report" });
  await waitFor(() => expect(screen.getByTestId("pending-what")).toHaveTextContent("An agent you can't see"));
  expect(screen.getByTestId("pending-what").tagName).not.toBe("A");
  expect(screen.getByTestId("pending-run-title")).not.toHaveTextContent("Agent run");
});
