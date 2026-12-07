// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow editor (oaf-ui#24) over `FakeApi`'s M08 operations, at fast lock, poll and save
 * intervals: the same code the screen runs at 30 s, 2.5 s and 500 ms.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import WorkflowEditor from "./WorkflowEditor";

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

// The first render of the canvas under jsdom is slow; a second is the default wait, not the budget.
const palette = () => screen.findByRole("navigation", { name: "Add a step" }, { timeout: 5_000 });
/** Opens the list of steps, which starts closed, as a person does. */
async function openSteps(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole("button", { name: "Show steps as a list" }, { timeout: 5_000 }));
  return screen.getByRole("region", { name: `Outline of ${name}` });
}
const lastSave = (fake: FakeApi, id: string) => fake.workflows.saves.get(id)?.at(-1);

test("the lock is acquired on open, renewed, and released on close", async () => {
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  const { unmount } = await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await palette();
  expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id);
  await waitFor(() => expect(fake.workflows.lockCalls.renew).toBeGreaterThanOrEqual(2));
  unmount();
  await waitFor(() => expect(fake.workflows.lockCalls.release).toBeGreaterThanOrEqual(1));
  expect(fake.workflows.locks.has(wf.id)).toBe(false);
});

test("a step added from the palette and its settings reach updateWorkflowDraft", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await user.click(within(await palette()).getByRole("button", { name: "Add Approval" }));
  const panel = await screen.findByTestId("node-panel");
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

test("a save refused for the lock turns the editor read-only, naming the holder", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake, "builder");
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} lockRenewMs={60_000} lockPollMs={25} saveDelayMs={5} />);
  const add = within(await palette()).getByRole("button", { name: "Add Filter" });
  // Somebody else holds it now (an admin took over): the next save is refused.
  fake.workflows.plantLock(wf.id, "usr_2");
  await user.click(add);
  expect(await screen.findByText(/Bruno Díaz is editing/)).toBeVisible();
  expect(screen.queryByRole("navigation", { name: "Add a step" })).toBeNull();
  // A builder is not offered the takeover.
  expect(screen.queryByRole("button", { name: "Take over editing" })).toBeNull();
});

test("a stale draft offers the newest version, and saving goes on from it", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const add = within(await palette()).getByRole("button", { name: "Add Filter" });
  fake.workflows.saveAsHolder(wf.id, { ...sample, nodes: [...sample.nodes, { ...sample.nodes[1], id: "elsewhere" }] });
  await user.click(add);
  expect(await screen.findByText("The workflow changed since you opened it. Reload it.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Load the newest version" }));
  await user.click(within(await palette()).getByRole("button", { name: "Add Sort" }));
  await waitFor(() => expect(lastSave(fake, wf.id)?.nodes.map((n) => n.id)).toEqual(["start", "notify", "elsewhere", "sort"]));
});

test("a viewer of a locked draft follows the holder's saves; an admin may take it over", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  fake.workflows.plantLock(wf.id, "usr_2");
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  expect(await screen.findByText(/Bruno Díaz is editing/)).toBeVisible();
  const outline = await openSteps(user, "Intake");
  fake.workflows.saveAsHolder(wf.id, { ...sample, nodes: [...sample.nodes, { ...sample.nodes[1], id: "archive" }] });
  await waitFor(() => expect(within(outline).getByRole("heading", { name: /archive/ })).toBeVisible());
  // The poll sends back the ETag it was last given (revision and lock), and moves on with it.
  const current = fake.workflows.tagOf(wf.id);
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${wf.id}`, "GET").at(-1)!.headers.get("if-none-match")).toBe(current));
  // A step opened while somebody else holds the lock cannot be changed.
  await user.click(within(outline).getByRole("button", { name: "Open step notify" }));
  expect(within(screen.getByTestId("node-panel")).getByLabelText("Subject")).toHaveAttribute("readonly");
  // Their lock lapsing (no save) is seen, and so is it being taken again.
  fake.workflows.locks.delete(wf.id);
  expect(await screen.findByText("Nobody is editing this workflow now. Choose Edit to make changes.")).toBeVisible();
  fake.workflows.plantLock(wf.id, "usr_2");
  expect(await screen.findByText(/Bruno Díaz is editing/)).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Take over editing" }));
  await palette();
  expect(fake.workflows.lockCalls.takeover).toBe(1);
  expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id);
});

test("a viewer never asks for the lock and is offered no edit", async () => {
  const fake = new FakeApi();
  seed(fake, "viewer");
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  expect(await screen.findByText("You can view this workflow but not change it.")).toBeVisible();
  expect(screen.queryByRole("navigation", { name: "Add a step" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Copy" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  await new Promise((r) => setTimeout(r, 80));
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/lock`)).toEqual([]);
});

test("a published workflow opens viewed and asks for no lock until Edit next version", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  expect(await screen.findByText(/This workflow is published and its live version keeps serving/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Edit next version" })).toBeVisible();
  await user.click(within(await openSteps(user, "Order sync")).getByRole("button", { name: "Open step notify" }));
  const panel = screen.getByTestId("node-panel");
  expect(within(panel).getByLabelText("Subject")).toHaveAttribute("readonly");
  expect(within(panel).getByLabelText("If it fails")).toBeDisabled();
  expect(screen.queryByRole("navigation", { name: "Add a step" })).toBeNull();
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/lock`)).toEqual([]);
});

test("JSON that does not pass the kind's settings schema stays in the panel, with the problem, and is not saved", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await user.click(within(await palette()).getByRole("button", { name: "Add Approval" }));
  const panel = await screen.findByTestId("node-panel");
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
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} lockRenewMs={60_000} lockPollMs={25} saveDelayMs={5} />);
  const add = within(await palette()).getByRole("button", { name: "Add Filter" });
  fake.workflows.plantLock(wf.id, "usr_2");
  await user.click(add);
  expect(await screen.findByRole("alert")).toHaveTextContent("You no longer hold the lock on this workflow, so your unsaved changes were discarded.");
  expect(await screen.findByText(/Bruno Díaz is editing/)).toBeVisible();
  // The read-only canvas shows what was saved, not the discarded step.
  expect(within(await openSteps(user, "Intake")).queryByRole("heading", { name: /filter/ })).toBeNull();
});

test("a lock lost on renewal with everything saved says nothing was discarded", async () => {
  const fake = new FakeApi();
  seed(fake, "builder");
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await palette();
  fake.workflows.plantLock(wf.id, "usr_2");
  expect(await screen.findByText(/Bruno Díaz is editing/)).toBeVisible();
  expect(screen.queryByText(/your unsaved changes were discarded/)).toBeNull();
});

test("a renewal answered after the lock was lost never reopens editing", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake, "builder");
  const wf = fake.workflows.draft("Intake", sample);
  const lockPath = `/v1/workflows/${wf.id}/lock`;
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} lockRenewMs={30} lockPollMs={25} saveDelayMs={5} />);
  const add = within(await palette()).getByRole("button", { name: "Add Filter" });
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
  // Meanwhile somebody else takes the lock, and a save is refused: the editor goes read-only.
  fake.workflows.plantLock(wf.id, "usr_2");
  await user.click(add);
  expect(await screen.findByText(/Bruno Díaz is editing/)).toBeVisible();
  // The held renewal now succeeds (the lock is this person's again on the server): too late to count.
  fake.workflows.plantLock(wf.id, fake.me.user_id);
  const renewals = fake.requestsTo(lockPath, "PUT").length;
  release();
  await waitFor(() => expect(fake.workflows.lockCalls.renew).toBeGreaterThanOrEqual(1));
  expect(fake.requestsTo(lockPath, "PUT").length).toBe(renewals);
  await new Promise((r) => setTimeout(r, 120));
  expect(screen.queryByRole("navigation", { name: "Add a step" })).toBeNull();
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
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  await user.click(within(await openSteps(user, "Inbound")).getByRole("button", { name: "Open step intake" }));

  const hook = await screen.findByTestId("workflow-webhook");
  const trigger = fake.triggers.find((tr) => tr.target.kind === "workflow" && tr.target.id === wf.id)!;
  expect(await within(hook).findByTestId("webhook-url")).toHaveTextContent(trigger.url!);
  expect(within(hook).getByTestId("webhook-credential")).toHaveTextContent("No signing secret yet: calls are refused until you create one.");
  await user.click(within(hook).getByRole("button", { name: "Create signing secret" }));
  const secret = (await within(hook).findByTestId("webhook-secret")) as HTMLInputElement;
  expect(secret.value).toBe(fake.webhookSecrets.get(trigger.id));
  expect(fake.requestsTo(`/v1/triggers/${trigger.id}/rotate-secret`, "POST")).toHaveLength(1);
  await waitFor(() => expect(within(hook).getByTestId("webhook-credential")).toHaveTextContent(/^A signing secret exists/));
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
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const outline = await openSteps(user, "Two doors");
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

test("the steps list starts closed, viewing and editing, and a step's panel opens from the diagram and from the list (oaf-ui#169)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  fake.workflows.publishAsSomebody(wf.id);
  const { container } = await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const show = () => screen.findByRole("button", { name: "Show steps as a list" }, { timeout: 5_000 });
  expect(await show()).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("region", { name: "Outline of Intake" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Open step start" })).toBeNull();

  await user.click(screen.getByRole("button", { name: "Edit next version" }));
  await palette();
  expect(await show()).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("region", { name: "Outline of Intake" })).toBeNull();

  await waitFor(() => expect(container.querySelector('.react-flow__node[data-id="start"]')).not.toBeNull());
  // Editing, a double click: one click selects the step to move it.
  fireEvent.doubleClick(container.querySelector('.react-flow__node[data-id="start"]')!);
  expect(await within(await screen.findByTestId("node-panel")).findByRole("heading", { name: /^start / })).toBeVisible();
  const list = await openSteps(user, "Intake");
  await user.click(within(list).getByRole("button", { name: "Open step notify" }));
  expect(within(screen.getByTestId("node-panel")).getByRole("heading", { name: /^notify / })).toBeVisible();
});
