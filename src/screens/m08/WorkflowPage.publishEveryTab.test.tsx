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
