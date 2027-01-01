// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Publish on every tab of the workflow page (oaf-ui#173) over `FakeApi`: while nobody holds the edit lock, the
 * head's Publish on Run or Versions takes the lock (publishing needs it), opens the publish step, and gives the lock
 * back when the step is cancelled; a publish gives it back by itself. Somebody else's lock keeps its line, with no
 * Publish, and a lock somebody else takes first opens nothing. A step whose agent is not published says so.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { errorResponse, FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import WorkflowPage from "./WorkflowPage";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 20_000 });

const FAST = { lockRenewMs: 40, lockPollMs: 25, saveDelayMs: 5 };

const START = { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" } as const;
const NOTIFY = { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { tool: "mail.send", to: "ops@example.test", subject: "Order synced", body: "Done" }, position: { x: 280, y: 0 }, mode: "per_item" } as const;
const sample: WorkflowGraph = { nodes: [START, NOTIFY], edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }] };
/** The next version's change: a second manual start, a change with no graph problem. */
const changed: WorkflowGraph = { ...sample, nodes: [...sample.nodes, { ...START, id: "again", position: { x: 0, y: 160 } }] };

/** Published as v1, then changed by somebody who has left: unpublished changes, and nobody holds the lock. */
function publishedWithChanges(fake: FakeApi) {
  fake.me.role = "owner";
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  fake.workflows.saveAsHolder(wf.id, changed);
  fake.workflows.locks.delete(wf.id);
  return wf;
}

const heading = () => screen.findByRole("heading", { level: 1, name: "Order sync" }, { timeout: 5_000 });
const headPublish = () => within(screen.getByTestId("publish-with-tests")).getByRole("button", { name: "Publish" });
const lockTakes = (fake: FakeApi, id: string) => fake.requestsTo(`/v1/workflows/${id}/lock`, "POST").length;

test("on Run with nobody holding the lock, Publish takes the lock, and Cancel gives it back with nothing published", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = publishedWithChanges(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading();
  expect(screen.getByRole("tab", { name: "Run", selected: true })).toBeVisible();
  expect(await screen.findByTestId("unpublished-changes")).toHaveTextContent("Unpublished");
  // Opening the page takes nothing: the lock is asked for only when Publish is pressed.
  expect(lockTakes(fake, wf.id)).toBe(0);

  await user.click(await waitFor(headPublish));
  const step = await screen.findByRole("dialog", { name: "Publish Order sync" });
  expect(lockTakes(fake, wf.id)).toBe(1);
  expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id);
  // The tab stays Run: the step opens over it (the page behind a modal step is hidden from the tree).
  expect(screen.getByRole("tab", { name: "Run", selected: true, hidden: true })).toBeInTheDocument();

  await user.click(within(step).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)).toBeUndefined());
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/publish`, "POST")).toHaveLength(0);
  // Publish is still offered, and the focus is back on it.
  await waitFor(() => expect(headPublish()).toHaveFocus());
  expect(fake.workflows.row(wf.id)!.published_version).toBe(1);
});

test("on Versions, Publish takes the lock, publishes version 2 and gives the lock back", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = publishedWithChanges(fake);
  window.history.pushState(null, "", `/workflows/${wf.id}?tab=versions`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading();
  expect(screen.getByRole("tab", { name: "Versions", selected: true })).toBeVisible();

  await user.click(await waitFor(headPublish));
  const step = await screen.findByRole("dialog", { name: "Publish Order sync" });
  await user.click(within(step).getByRole("button", { name: "Publish" }));
  await waitFor(() => expect(fake.workflows.row(wf.id)!.published_version).toBe(2));
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/publish`, "POST")).toHaveLength(1);
  await waitFor(() => expect(screen.getByTestId("workflow-status")).toHaveTextContent("Published v2"));
  await waitFor(() => expect(screen.queryByTestId("unpublished-changes")).toBeNull());
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)).toBeUndefined());
  expect(screen.getByRole("tab", { name: "Versions", selected: true })).toBeVisible();
});

test("somebody else's lock keeps its line and Take over, with no Publish on Run", async () => {
  const fake = new FakeApi();
  const wf = publishedWithChanges(fake);
  fake.workflows.plantLock(wf.id, "usr_2");
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading();
  await waitFor(() => expect(screen.getByTestId("workflow-lock")).toHaveTextContent("Bruno Díaz is editing"), { timeout: 5_000 });
  expect(screen.getByRole("button", { name: "Take over" })).toBeVisible();
  expect(screen.queryByTestId("publish-with-tests")).toBeNull();
  expect(lockTakes(fake, wf.id)).toBe(0);
});

test("a lock somebody else took first opens nothing: the lock line takes Publish's place", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = publishedWithChanges(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading();
  const publish = await waitFor(headPublish);
  // Bruno opened Edit a moment before the press: the take is refused with him as the holder.
  fake.on("POST", `/v1/workflows/${wf.id}/lock`, () => {
    fake.workflows.plantLock(wf.id, "usr_2");
    return errorResponse(409, "workflow.locked", {}, { holder: "usr_2" });
  });
  await user.click(publish);
  await waitFor(() => expect(screen.getByTestId("workflow-lock")).toHaveTextContent("Bruno Díaz is editing"), { timeout: 5_000 });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByTestId("publish-with-tests")).toBeNull();
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/publish`, "POST")).toHaveLength(0);
  expect(fake.workflows.locks.get(wf.id)?.holder).toBe("usr_2");
});

test("a person who may not edit gets no Publish on Run", async () => {
  const fake = new FakeApi();
  const wf = publishedWithChanges(fake);
  fake.me.role = "viewer";
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading();
  expect(await screen.findByTestId("unpublished-changes")).toBeVisible();
  expect(screen.queryByTestId("publish-with-tests")).toBeNull();
});

test("a step whose agent is not published says so; a published agent's step does not", async () => {
  const fake = new FakeApi();
  fake.me.role = "owner";
  const draftAgent = fake.draftAgent("Report writer");
  const liveAgent = fake.draftAgent("Inbox triage");
  fake.publishDraft(liveAgent.id);
  const step = (id: string, agentId: string, x: number) => ({ id, kind: { slug: "agent.published", version: 1 }, settings: { agent_id: agentId }, position: { x, y: 0 }, mode: "per_item" as const });
  const graph: WorkflowGraph = {
    nodes: [START, step("triage", liveAgent.id, 280), step("write", draftAgent.id, 560)],
    edges: [
      { from_node: "start", from_port: "main", to_node: "triage", to_port: "main" },
      { from_node: "triage", from_port: "main", to_node: "write", to_port: "main" },
    ],
  };
  const wf = fake.workflows.draft("Order sync", graph);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading();
  const flags = await screen.findAllByTestId("agent-unpublished-flag", {}, { timeout: 5_000 });
  expect(flags).toHaveLength(1);
  expect(flags[0]).toHaveTextContent("Agent not published");
  // It is the meta of the step that calls the unpublished agent.
  expect(flags[0].closest(".react-flow__node")).toHaveAttribute("data-id", "write");
});

// ---- review of #404 ------------------------------------------------------------------------------------------

test("a published workflow with nothing to publish has no second head row (review P1-1)", async () => {
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  const { container } = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading();
  await waitFor(() => expect(screen.getByTestId("workflow-status")).toHaveTextContent("Published v1"));
  expect(screen.queryByTestId("unpublished-changes")).toBeNull();
  expect(container.querySelector(".oaf-panel-head__below")).toBeNull();
  expect(screen.queryByTestId("publish-with-tests")).toBeNull();
});

test("Edit chosen while Publish's take is on its way keeps Edit's lock: a later Cancel in Edit gives nothing back (review P2-1)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = publishedWithChanges(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading();
  const publish = await waitFor(headPublish);
  // The first take answers late: the person has moved to Edit by then.
  fake.on("POST", `/v1/workflows/${wf.id}/lock`, async (req) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    return fake.answerUnheld(req);
  });
  await user.click(publish);
  await user.click(screen.getByRole("tab", { name: "Edit" }));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
  await new Promise((resolve) => setTimeout(resolve, 500));
  // The press on Run opened nothing once Edit was chosen.
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(headPublish());
  const step = await screen.findByRole("dialog", { name: "Publish Order sync" });
  await user.click(within(step).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id);
  expect(screen.getByTestId("save-status")).toBeVisible();
  expect(screen.getByRole("tab", { name: "Edit", selected: true })).toBeVisible();
});

test("the lock lost while the publish step is open: the step goes and the focus is on the page's heading (review P2-2)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = publishedWithChanges(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading();
  await user.click(await waitFor(headPublish));
  await screen.findByRole("dialog", { name: "Publish Order sync" });
  // An admin takes over: the next renewal is refused.
  fake.workflows.plantLock(wf.id, "usr_2");
  await waitFor(() => expect(screen.getByTestId("workflow-lock")).toHaveTextContent("Bruno Díaz is editing"), { timeout: 5_000 });
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Order sync" })).toHaveFocus());
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/publish`, "POST")).toHaveLength(0);
});

test("Esc gives the lock back, and so does Cancel after a refused publish (review P3-1)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = publishedWithChanges(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading();
  await user.click(await waitFor(headPublish));
  await screen.findByRole("dialog", { name: "Publish Order sync" });
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)).toBeUndefined());

  fake.on("POST", `/v1/workflows/${wf.id}/publish`, () => errorResponse(409, "workflow.reference_not_published"));
  await user.click(await waitFor(headPublish));
  const step = await screen.findByRole("dialog", { name: "Publish Order sync" });
  await user.click(within(step).getByRole("button", { name: "Publish" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${wf.id}/publish`, "POST")).toHaveLength(1));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)).toBeUndefined());
  expect(fake.workflows.row(wf.id)!.published_version).toBe(1);
});

test("on the canvas the step's meta is its description, so Agent not published is heard with the step (review P2-3)", async () => {
  const fake = new FakeApi();
  fake.me.role = "owner";
  const draftAgent = fake.draftAgent("Report writer");
  const graph: WorkflowGraph = {
    nodes: [START, { id: "write", kind: { slug: "agent.published", version: 1 }, settings: { agent_id: draftAgent.id }, position: { x: 280, y: 0 }, mode: "per_item" }],
    edges: [{ from_node: "start", from_port: "main", to_node: "write", to_port: "main" }],
  };
  const wf = fake.workflows.draft("Order sync", graph);
  const { container } = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading();
  await screen.findByTestId("agent-unpublished-flag", {}, { timeout: 5_000 });
  const node = container.querySelector<HTMLElement>(".react-flow__node[data-id='write']")!;
  // jsdom draws the flow unmeasured (hidden), which the description computation skips: read what it points at.
  const described = (node.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? "");
  expect(described.join(" ")).toContain("Agent not published");
  // React Flow's own keyboard instructions are still part of it.
  expect(node.getAttribute("aria-describedby")).toMatch(/^react-flow__node-desc-/);
  expect(document.getElementById(node.getAttribute("aria-describedby")!.split(" ")[0])).not.toBeNull();
});

/** A draft open for editing, with the lock renewing slowly so the page only learns it lapsed from the publish itself. */
async function editingDraft(fake: FakeApi) {
  fake.me.role = "owner";
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  const wf = fake.workflows.draft("Order sync", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} lockRenewMs={60_000} lockPollMs={25} saveDelayMs={5} />);
  await heading();
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
  return wf;
}

/** The focus is on the notice, and stays there: nothing that closes the step takes it back (oaf-ui#55, review P1-1). */
async function noticeHasFocus() {
  const notice = await screen.findByTestId("publish-lock-lost");
  await waitFor(() => expect(notice).toHaveFocus());
  // The dialog's own close and the page's fallbacks run a turn later: they must leave it alone.
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(notice).toHaveFocus();
  return notice;
}

async function confirmPublish(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await waitFor(headPublish));
  const step = await screen.findByRole("dialog", { name: "Publish Order sync" });
  await user.click(within(step).getByRole("button", { name: "Publish" }));
}

test("a publish refused because the lock lapsed closes the step and says what happened, instead of 'Something went wrong' (oaf-ui#55)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = await editingDraft(fake);
  // The lease ran out while the editor sat open: nobody holds the lock, and the service refuses the publish.
  fake.workflows.locks.delete(wf.id);
  fake.on("POST", `/v1/workflows/${wf.id}/publish`, () => errorResponse(409, "workflow.lock_not_held"));
  await confirmPublish(user);

  const notice = await noticeHasFocus();
  expect(notice).toHaveTextContent("Nothing was published: your editing session ended.");
  expect(notice).toHaveAttribute("role", "alert");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText(/Something went wrong/)).toBeNull();
  expect(screen.queryByText("Open the workflow for editing first.")).toBeNull();
  // Nobody holds it: never a "someone is editing" line.
  expect(screen.queryByTestId("workflow-lock")).toBeNull();

  // The Edit tab takes the lock again by itself; the notice stays, so the person knows the publish did not happen.
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id), { timeout: 5_000 });
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
  expect(screen.getByTestId("publish-lock-lost")).toHaveTextContent("You are editing again. Publish once more.");

  // Publishing again drops the notice and sends the request.
  fake.on("POST", `/v1/workflows/${wf.id}/publish`, () => errorResponse(409, "workflow.reference_not_published"));
  await confirmPublish(user);
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${wf.id}/publish`, "POST")).toHaveLength(2));
  expect(screen.queryByTestId("publish-lock-lost")).toBeNull();
});

test("a publish refused for a lapsed lock outside Edit offers Edit again, which takes the lock (oaf-ui#55)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = publishedWithChanges(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} lockRenewMs={60_000} lockPollMs={25} saveDelayMs={5} />);
  await heading();
  fake.on("POST", `/v1/workflows/${wf.id}/publish`, () => {
    // The lease lapsed between the take and the publish.
    fake.workflows.locks.delete(wf.id);
    return errorResponse(409, "workflow.lock_not_held");
  });
  await user.click(await waitFor(headPublish));
  const step = await screen.findByRole("dialog", { name: "Publish Order sync" });
  await user.click(within(step).getByRole("button", { name: "Publish" }));

  const notice = await noticeHasFocus();
  expect(notice).toHaveTextContent("Nothing was published: your editing session ended.");
  expect(notice).toHaveTextContent("Choose Edit again, then publish.");
  expect(screen.queryByText(/Something went wrong/)).toBeNull();
  expect(screen.queryByTestId("workflow-lock")).toBeNull();
  expect(screen.getByRole("tab", { name: "Run", selected: true })).toBeVisible();
  // Nothing holds the lock yet: Edit again goes to the Edit tab, which takes it and is the one to give it back.
  expect(fake.workflows.locks.get(wf.id)).toBeUndefined();
  await user.click(within(notice).getByRole("button", { name: "Edit again" }));
  await waitFor(() => expect(screen.getByRole("tab", { name: "Edit", selected: true })).toBeVisible());
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
  expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id);
  expect(screen.getByTestId("publish-lock-lost")).toHaveTextContent("You are editing again. Publish once more.");
  // The focus stays on the notice, which is still there.
  expect(screen.getByTestId("publish-lock-lost")).toHaveFocus();
});

test("a publish refused because somebody else took the lock says so and names who (oaf-ui#55)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = await editingDraft(fake);
  fake.workflows.plantLock(wf.id, "usr_2");
  fake.on("POST", `/v1/workflows/${wf.id}/publish`, () => errorResponse(409, "workflow.locked", {}, { holder: "usr_2" }));
  await confirmPublish(user);

  const notice = await noticeHasFocus();
  expect(notice).toHaveTextContent("Nothing was published: someone else started editing.");
  expect(notice).toHaveTextContent("Publish once they are done.");
  expect(within(notice).queryByRole("button", { name: "Edit again" })).toBeNull();
  await waitFor(() => expect(screen.getByTestId("workflow-lock")).toHaveTextContent("Bruno Díaz is editing"), { timeout: 5_000 });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText(/Something went wrong/)).toBeNull();
});
