// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Add step before this person holds the lock (oaf-ui#153, finding W2 of #147's review) over `FakeApi`: the
 * kind waits for the draft only while Edit can still take the lock. A refused take, or leaving Edit, drops
 * it, so a draft that arrives later (Take over, a new visit to Edit) adds no step nobody asked for.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import WorkflowPage from "./WorkflowPage";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 20_000 });

// No viewer poll during the test: the page keeps believing the lock is free until its own take is refused.
const TIMING = { lockRenewMs: 40, lockPollMs: 60_000, saveDelayMs: 5 };

const sample: WorkflowGraph = {
  nodes: [
    { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
    { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { tool: "mail.send", to: "ops@example.test", subject: "Order synced", body: "Done" }, position: { x: 280, y: 0 }, mode: "per_item" },
  ],
  edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }],
};

type User = ReturnType<typeof userEvent.setup>;
const heading = (name: string) => screen.findByRole("heading", { level: 1, name }, { timeout: 5_000 });
async function addStep(user: User, kind: string) {
  await user.click(await screen.findByTestId("add-step", undefined, { timeout: 5_000 }));
  await user.click(within(await screen.findByTestId("add-step-list")).getByRole("button", { name: `Add ${kind}` }));
}
const editingSaved = () => waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
/** Every graph the draft saves sent, as node counts: a phantom step shows as a third node. */
const savedSizes = (fake: FakeApi, id: string) => (fake.workflows.saves.get(id) ?? []).map((g) => g.nodes.length);
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

function published(fake: FakeApi) {
  fake.me.role = "owner";
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  return wf;
}

test("Add step whose take is refused adds nothing when the lock comes later by Take over (#153)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...TIMING} />);
  await heading("Order sync");
  // Somebody opens the next version first; this page has not seen it yet.
  fake.workflows.plantLock(wf.id, "usr_2");
  await addStep(user, "Approval");
  expect(await screen.findByTestId("workflow-lock")).toHaveTextContent("Bruno Díaz is editing");

  await user.click(screen.getByRole("button", { name: "Take over" }));
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id));
  await editingSaved();
  await settle();
  expect(savedSizes(fake, wf.id).filter((n) => n > sample.nodes.length)).toEqual([]);
  expect(fake.workflows.row(wf.id)!.graph.nodes).toHaveLength(sample.nodes.length);
});

test("Add step whose take is refused adds nothing when the person comes back to Edit and takes the lock (#153)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  fake.failNext("POST", `/v1/workflows/${wf.id}/lock`, 409, "workflow.locked");
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...TIMING} lockPollMs={25} />);
  await heading("Order sync");
  await addStep(user, "Approval");
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${wf.id}/lock`, "POST")).toHaveLength(1));
  // Nobody holds it in the end: the poll offers it again.
  await waitFor(() => expect(screen.queryByTestId("workflow-lock")).toBeNull(), { timeout: 5_000 });

  // Away and back: Edit takes the lock again (once per visit), and the draft arrives.
  await user.click(screen.getByRole("tab", { name: "Run" }));
  await user.click(screen.getByRole("tab", { name: "Edit" }));
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id));
  await editingSaved();
  await settle();
  expect(savedSizes(fake, wf.id).filter((n) => n > sample.nodes.length)).toEqual([]);
  expect(fake.workflows.row(wf.id)!.graph.nodes).toHaveLength(sample.nodes.length);
});

test("Add step before the lock is held still adds the step once the take succeeds", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = published(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...TIMING} />);
  await heading("Order sync");
  await addStep(user, "Approval");
  await waitFor(() => expect(savedSizes(fake, wf.id).at(-1)).toBe(sample.nodes.length + 1), { timeout: 5_000 });
  expect(screen.queryByTestId("workflow-lock")).toBeNull();
});
