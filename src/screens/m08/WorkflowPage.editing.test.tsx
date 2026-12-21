// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Editing a draft on the workflow page (oaf-ui#24, moved onto the canvas page in oaf-ui#114) over `FakeApi`'s M08
 * operations, at fast lock, poll and save intervals (the same code the screen runs at 30 s, 2.5 s and 500 ms): the
 * lock's life, steps added with Add step and their settings saved, a save refused for the lock or for a stale
 * draft, losing the lock with or without unsaved changes, and a published workflow's webhook step.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import WorkflowPage from "./WorkflowPage";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 20_000 });

const FAST = { lockRenewMs: 40, lockPollMs: 25, saveDelayMs: 5 };

const sample: WorkflowGraph = {
  nodes: [
    { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
    { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Order synced" }, position: { x: 280, y: 0 }, mode: "per_item" },
  ],
  edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }],
};

function seed(fake: FakeApi, role: FakeApi["me"]["role"] = "owner") {
  fake.me.role = role;
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
}

type User = ReturnType<typeof userEvent.setup>;
// The first render of the canvas under jsdom is slow; a second is the default wait, not the budget.
const heading = (name: string) => screen.findByRole("heading", { level: 1, name }, { timeout: 5_000 });
/** The draft is open for editing: its save state is in the panel's head. */
const editing = () => waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
/** Opens Add step's list of kinds. */
async function addList(user: User) {
  await user.click(screen.getByTestId("add-step"));
  return screen.findByTestId("add-step-list");
}
async function addStep(user: User, kind: string) {
  await user.click(within(await addList(user)).getByRole("button", { name: `Add ${kind}` }));
}
/** Turns on "View as list", the canvas's keyboard and screen-reader twin. */
async function asList(user: User, name: string) {
  await user.click(screen.getByRole("switch", { name: "View as list" }));
  return screen.findByRole("region", { name: `Outline of ${name}` });
}
/** The head's line for somebody else's lock, once their name is known. */
const lockedBy = (name: string) => waitFor(() => expect(screen.getByTestId("workflow-lock")).toHaveTextContent(`${name} is editing`), { timeout: 5_000 });
const lastSave = (fake: FakeApi, id: string) => fake.workflows.saves.get(id)?.at(-1);

test("the lock is acquired on open, renewed, and released on close", async () => {
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  const { unmount } = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editing();
  expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id);
  await waitFor(() => expect(fake.workflows.lockCalls.renew).toBeGreaterThanOrEqual(2));
  unmount();
  await waitFor(() => expect(fake.workflows.lockCalls.release).toBeGreaterThanOrEqual(1));
  expect(fake.workflows.locks.has(wf.id)).toBe(false);
});

test("a step added with Add step and its settings reach updateWorkflowDraft", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editing();
  await addStep(user, "Approval");
  const panel = within(await screen.findByTestId("edit-step")).getByTestId("node-panel");
  expect(within(panel).getByRole("heading", { name: "approval (Approval)" })).toBeVisible();
  await user.type(within(panel).getByLabelText("Subject"), "Ship it");
  await user.type(within(panel).getByLabelText("Retries", { exact: true }), "{backspace}3");
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
  await waitFor(() => {
    const approval = lastSave(fake, wf.id)?.nodes.find((n) => n.id === "approval");
    expect(approval?.settings).toEqual({ subject: "Ship it" });
    expect(approval?.retry?.count).toBe(3);
  });
  // An emptied field is removed from the settings, not saved empty.
  await user.clear(within(panel).getByLabelText("Subject"));
  await waitFor(() => expect(lastSave(fake, wf.id)?.nodes.find((n) => n.id === "approval")?.settings).toEqual({}));
  // Every save named the revision the one before it returned.
  const tags = fake.requestsTo(`/v1/workflows/${wf.id}`, "PATCH").map((r) => r.headers.get("if-match"));
  expect(tags).toEqual(tags.map((_, i) => `"${i + 1}"`));
});

test("a save refused for the lock turns the page read-only, naming the holder", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake, "builder");
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} lockRenewMs={60_000} lockPollMs={25} saveDelayMs={5} />);
  await editing();
  const add = within(await addList(user)).getByRole("button", { name: "Add Filter" });
  // Somebody else holds it now (an admin took over): the next save is refused.
  fake.workflows.plantLock(wf.id, "usr_2");
  await user.click(add);
  await lockedBy("Bruno Díaz");
  expect(screen.queryByTestId("add-step")).toBeNull();
  // A builder is not offered the takeover.
  expect(screen.queryByRole("button", { name: "Take over" })).toBeNull();
});

test("a stale draft offers the newest version, and saving goes on from it", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editing();
  const add = within(await addList(user)).getByRole("button", { name: "Add Filter" });
  fake.workflows.saveAsHolder(wf.id, { ...sample, nodes: [...sample.nodes, { ...sample.nodes[1], id: "elsewhere" }] });
  await user.click(add);
  expect(await screen.findByText("The workflow changed since you opened it. Reload it.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Load the newest version" }));
  await editing();
  await addStep(user, "Sort");
  await waitFor(() => expect(lastSave(fake, wf.id)?.nodes.map((n) => n.id)).toEqual(["start", "notify", "elsewhere", "sort"]));
});

test("a member looking at a locked draft follows the holder's saves, and takes the lock once it lapses", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  fake.workflows.plantLock(wf.id, "usr_2");
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await lockedBy("Bruno Díaz");
  const outline = await asList(user, "Intake");
  fake.workflows.saveAsHolder(wf.id, { ...sample, nodes: [...sample.nodes, { ...sample.nodes[1], id: "archive" }] });
  await waitFor(() => expect(within(outline).getByRole("heading", { name: /archive/ })).toBeVisible());
  // The poll sends back the ETag it was last given (revision and lock), and moves on with it.
  const current = fake.workflows.tagOf(wf.id);
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${wf.id}`, "GET").at(-1)!.headers.get("if-none-match")).toBe(current));
  // A step opened while somebody else holds the lock cannot be changed.
  await user.click(within(outline).getByRole("button", { name: "Open step notify" }));
  expect(within(await screen.findByTestId("edit-step")).getByLabelText("Subject")).toHaveAttribute("readonly");
  // Their lock lapsing (no save) is seen: with Edit open, the lock is taken silently (decision 23).
  fake.workflows.locks.delete(wf.id);
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id));
  await waitFor(() => expect(screen.queryByTestId("workflow-lock")).toBeNull());
  expect(fake.workflows.lockCalls.takeover).toBe(0);
});

test("a viewer never asks for the lock and is offered no edit", async () => {
  const fake = new FakeApi();
  seed(fake, "viewer");
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Intake");
  expect(screen.queryByTestId("add-step")).toBeNull();
  expect(screen.queryByRole("tab", { name: "Edit" })).toBeNull();
  expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
  await new Promise((r) => setTimeout(r, 80));
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/lock`)).toEqual([]);
});

test("JSON that does not pass the kind's settings schema stays in the panel, with the problem, and is not saved", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editing();
  await addStep(user, "Approval");
  const panel = within(await screen.findByTestId("edit-step")).getByTestId("node-panel");
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
  let savesBefore = fake.workflows.saves.get(wf.id)?.length ?? 0;

  // A field's own JSON: recipients are distinct non-empty strings.
  const recipients = within(panel).getByLabelText("Who approves");
  await user.click(recipients);
  await user.paste('["ana", "ana"]');
  expect(within(panel).getByText(/This value has the same item twice\./)).toBeVisible();
  expect(recipients).toHaveValue('["ana", "ana"]');
  await new Promise((r) => setTimeout(r, 60));
  expect(fake.workflows.saves.get(wf.id)?.length ?? 0).toBe(savesBefore);

  // The whole settings object: a subject that is not text, and a key the kind does not take.
  await user.click(within(panel).getByRole("button", { name: "Edit the settings as JSON" }));
  const raw = within(panel).getByLabelText("Settings as JSON");
  await user.clear(raw);
  // Emptied, the raw editor means "no settings", which is a draft's to keep: that save is not the point.
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
  expect(savesBefore).toBeGreaterThan(0);
  savesBefore = fake.workflows.saves.get(wf.id)?.length ?? 0;
  await user.click(raw);
  await user.paste('{"subject": 5, "colour": "red"}');
  expect(within(panel).getByText(/\/subject must be text\. colour is not a setting this step takes\./)).toBeVisible();
  await new Promise((r) => setTimeout(r, 60));
  expect(fake.workflows.saves.get(wf.id)?.length ?? 0).toBe(savesBefore);

  // Fixed, it is saved.
  await user.clear(raw);
  await user.click(raw);
  await user.paste('{"subject": "Ship it", "recipients": ["ana", "bruno"]}');
  await waitFor(() =>
    expect(lastSave(fake, wf.id)?.nodes.find((n) => n.id === "approval")?.settings).toEqual({ subject: "Ship it", recipients: ["ana", "bruno"] }),
  );
});

test("a lock lost with changes not yet saved says they were discarded", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake, "builder");
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} lockRenewMs={60_000} lockPollMs={25} saveDelayMs={5} />);
  await editing();
  const add = within(await addList(user)).getByRole("button", { name: "Add Filter" });
  fake.workflows.plantLock(wf.id, "usr_2");
  await user.click(add);
  // Said at once, as a warning banner (feedback states: work was lost, nothing broke).
  const discarded = (await screen.findByText(/^You no longer hold the lock on this workflow, so your unsaved changes were discarded\./)).closest('[role="alert"]');
  expect(discarded).toHaveAttribute("data-tone", "warning");
  await lockedBy("Bruno Díaz");
  // The read-only canvas shows what was saved, not the discarded step.
  expect(within(await asList(user, "Intake")).queryByRole("heading", { name: /filter/ })).toBeNull();
});

test("a lock lost on renewal with everything saved says nothing was discarded", async () => {
  const fake = new FakeApi();
  seed(fake, "builder");
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editing();
  fake.workflows.plantLock(wf.id, "usr_2");
  await lockedBy("Bruno Díaz");
  expect(screen.queryByText(/your unsaved changes were discarded/)).toBeNull();
});

test("a renewal answered after the lock was lost never reopens editing", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake, "builder");
  const wf = fake.workflows.draft("Intake", sample);
  const lockPath = `/v1/workflows/${wf.id}/lock`;
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} lockRenewMs={30} lockPollMs={25} saveDelayMs={5} />);
  await editing();
  const add = within(await addList(user)).getByRole("button", { name: "Add Filter" });
  // The next renewal is held in flight, and will be answered as a success.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  let sent = false;
  fake.on("PUT", lockPath, async (req) => {
    sent = true;
    await held;
    return fake.answerUnheld(req);
  });
  await waitFor(() => expect(sent).toBe(true));
  // Meanwhile somebody else takes the lock, and a save is refused: the page goes read-only.
  fake.workflows.plantLock(wf.id, "usr_2");
  await user.click(add);
  await lockedBy("Bruno Díaz");
  // The held renewal now succeeds (the lock is this person's again on the server): too late to count.
  fake.workflows.plantLock(wf.id, fake.me.user_id);
  const renewals = fake.requestsTo(lockPath, "PUT").length;
  release();
  await waitFor(() => expect(fake.workflows.lockCalls.renew).toBeGreaterThanOrEqual(1));
  expect(fake.requestsTo(lockPath, "PUT").length).toBe(renewals);
  await new Promise((r) => setTimeout(r, 120));
  expect(screen.queryByTestId("save-status")).toBeNull();
});

test("a published workflow's webhook step gives its address, says it has no secret, and makes one shown once (oaf-ui#129)", async () => {
  const fake = new FakeApi();
  seed(fake);
  const hooked: WorkflowGraph = {
    nodes: [
      { id: "intake", kind: { slug: "trigger.webhook", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Got it" }, position: { x: 280, y: 0 }, mode: "per_item" },
    ],
    edges: [{ from_node: "intake", from_port: "main", to_node: "notify", to_port: "main" }],
  };
  const wf = fake.workflows.draft("Inbound", hooked);
  fake.workflows.publishAsSomebody(wf.id);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Inbound");
  await user.click(within(await asList(user, "Inbound")).getByRole("button", { name: "Open step intake" }));

  const hook = await within(await screen.findByTestId("edit-step")).findByTestId("workflow-webhook");
  const trigger = fake.triggers.find((tr) => tr.target.kind === "workflow" && tr.target.id === wf.id)!;
  expect(await within(hook).findByTestId("webhook-url")).toHaveTextContent(trigger.url!);
  expect(within(hook).getByTestId("webhook-credential")).toHaveTextContent("No signing secret yet: calls are refused until you create one.");
  // A missing secret is a warning with its triangle, not words alone; a secret that exists is success.
  expect(within(hook).getByTestId("webhook-credential")).toHaveAttribute("data-tone", "warning");
  await user.click(within(hook).getByRole("button", { name: "Create signing secret" }));
  const secret = (await within(hook).findByTestId("webhook-secret")) as HTMLInputElement;
  expect(secret.value).toBe(fake.webhookSecrets.get(trigger.id));
  expect(fake.requestsTo(`/v1/triggers/${trigger.id}/rotate-secret`, "POST")).toHaveLength(1);
  await waitFor(() => expect(within(hook).getByTestId("webhook-credential")).toHaveTextContent(/^A signing secret exists/));
  expect(within(hook).getByTestId("webhook-credential")).toHaveAttribute("data-tone", "success");
  expect(within(hook).getByRole("button", { name: "New signing secret" })).toBeVisible();
  await user.click(within(hook).getByRole("button", { name: "I've saved it" }));
  expect(within(hook).queryByTestId("webhook-secret")).toBeNull();
  expect(within(hook).getByTestId("webhook-curl").textContent).not.toContain(secret.value);
});

test("a secret made on one webhook step never shows on another (oaf-ui#129)", async () => {
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Two doors", {
    nodes: [
      { id: "front", kind: { slug: "trigger.webhook", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "back", kind: { slug: "trigger.webhook", version: 1 }, settings: {}, position: { x: 0, y: 200 }, mode: "all_items" },
      { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Got it" }, position: { x: 280, y: 0 }, mode: "per_item" },
    ],
    edges: [
      { from_node: "front", from_port: "main", to_node: "notify", to_port: "main" },
      { from_node: "back", from_port: "main", to_node: "notify", to_port: "main" },
    ],
  });
  fake.workflows.publishAsSomebody(wf.id);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Two doors");
  const outline = await asList(user, "Two doors");
  await user.click(within(outline).getByRole("button", { name: "Open step front" }));
  const front = fake.triggers.find((tr) => tr.spec_view.source_node_id === "front")!;
  const back = fake.triggers.find((tr) => tr.spec_view.source_node_id === "back")!;
  expect(await within(await screen.findByTestId("workflow-webhook")).findByTestId("webhook-url")).toHaveTextContent(front.url!);
  await user.click(within(screen.getByTestId("workflow-webhook")).getByRole("button", { name: "Create signing secret" }));
  const secret = ((await screen.findByTestId("webhook-secret")) as HTMLInputElement).value;

  // Straight to the other webhook step: its own address, no secret, and none in its example.
  await user.click(within(outline).getByRole("button", { name: "Open step back" }));
  expect(await within(screen.getByTestId("workflow-webhook")).findByTestId("webhook-url")).toHaveTextContent(back.url!);
  expect(screen.queryByTestId("webhook-secret")).toBeNull();
  expect(screen.getByTestId("webhook-curl").textContent).not.toContain(secret);
});

test("the list view starts off, viewing and editing, and a step opens from the diagram and from the list (oaf-ui#169)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  fake.workflows.publishAsSomebody(wf.id);
  const { container } = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Intake");
  const toggle = () => screen.getByRole("switch", { name: "View as list" });
  expect(toggle()).not.toBeChecked();
  expect(screen.queryByRole("region", { name: "Outline of Intake" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Open step start" })).toBeNull();

  await user.click(screen.getByRole("tab", { name: "Edit" }));
  await editing();
  expect(toggle()).not.toBeChecked();
  expect(screen.queryByRole("region", { name: "Outline of Intake" })).toBeNull();

  await waitFor(() => expect(container.querySelector('.react-flow__node[data-id="start"]')).not.toBeNull());
  // Editing, one click opens the step (a drag that ends on it does not).
  const start = container.querySelector('.react-flow__node[data-id="start"]')!;
  fireEvent.pointerDown(start);
  fireEvent.click(start);
  expect(await within(await screen.findByTestId("edit-step")).findByRole("heading", { name: /^start / })).toBeVisible();
  const list = await asList(user, "Intake");
  await user.click(within(list).getByRole("button", { name: "Open step notify" }));
  expect(within(screen.getByTestId("node-panel")).getByRole("heading", { name: /^notify / })).toBeVisible();
});

test("Enter on a focused step of the diagram opens it, and focus goes into the panel (test pass, WF-3)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  fake.workflows.publishAsSomebody(wf.id);
  const { container } = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Intake");
  await user.click(screen.getByRole("tab", { name: "Edit" }));
  await editing();
  await waitFor(() => expect(container.querySelector('.react-flow__node[data-id="start"]')).not.toBeNull());
  const start = container.querySelector<HTMLElement>('.react-flow__node[data-id="start"]')!;
  start.focus();
  await user.keyboard("{Enter}");
  const panel = await screen.findByTestId("edit-step");
  expect(await within(panel).findByRole("heading", { name: /^start / })).toBeVisible();
  await waitFor(() => expect(panel.contains(document.activeElement)).toBe(true));
});

test("Space on a focused step of the diagram opens it, and focus goes into the panel (test pass, WF-3)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  fake.workflows.publishAsSomebody(wf.id);
  const { container } = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Intake");
  await user.click(screen.getByRole("tab", { name: "Edit" }));
  await editing();
  await waitFor(() => expect(container.querySelector('.react-flow__node[data-id="start"]')).not.toBeNull());
  const start = container.querySelector<HTMLElement>('.react-flow__node[data-id="start"]')!;
  start.focus();
  await user.keyboard(" ");
  const panel = await screen.findByTestId("edit-step");
  expect(await within(panel).findByRole("heading", { name: /^start / })).toBeVisible();
  await waitFor(() => expect(panel.contains(document.activeElement)).toBe(true));
});

test("Add step's search that matches nothing says so and offers Clear search, which brings every kind back and the focus to the search", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await editing();
  const list = await addList(user);
  const search = within(list).getByRole("searchbox");
  await user.type(search, "zzzz");
  expect(within(list).getByRole("status")).toHaveTextContent('No step matches "zzzz".');
  await user.click(within(list).getByRole("button", { name: "Clear search" }));
  expect(search).toHaveValue("");
  expect(search).toHaveFocus();
  expect(within(list).queryByRole("button", { name: "Clear search" })).toBeNull();
  expect(within(list).getAllByRole("button", { name: /^Add / }).length).toBeGreaterThan(0);
});
