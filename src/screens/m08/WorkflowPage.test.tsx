// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow page as a canvas page (oaf-ui#114) over `FakeApi`: one right panel whose head is the page header,
 * tabs Run · Edit · Runs · Versions (Run and Runs for whoever only uses it), the Edit tab's parts and a step
 * opened as a view of it, the lock taken silently when Edit opens, and somebody else's lock in the head.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { markupOf, renderSignedIn } from "../harness";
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

const tabs = () => screen.getAllByRole("tab").map((tab) => tab.textContent?.trim());
const heading = (name: string) => screen.findByRole("heading", { level: 1, name }, { timeout: 5_000 });
/** Turns on "View as list", the canvas's keyboard and screen-reader twin. */
async function asList(user: ReturnType<typeof userEvent.setup>, name: string) {
  // Diagram | List, a segmented choice on the toolbar, not a switch (oaf-ui#466).
  const showAs = screen.getByRole("radiogroup", { name: "Show the workflow as" });
  expect(within(showAs).getByRole("radio", { name: "Diagram" })).toBeChecked();
  expect(screen.queryByRole("switch")).toBeNull();
  await user.click(within(showAs).getByRole("radio", { name: "View as list" }));
  return screen.findByRole("region", { name: `Outline of ${name}` });
}

test("a draft opens as a canvas page: the panel's head is the h1, four tabs, Edit first, and no palette or back link", async () => {
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Intake");
  expect(tabs()).toEqual(["Run", "Edit", "Runs", "Versions"]);
  expect(screen.getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("Draft")).toBeVisible();
  // The parts of the workflow are the Edit tab's root; the steps are on the canvas.
  const root = await screen.findByTestId("edit-root");
  expect(within(root).getByRole("button", { name: /^Tests/ })).toBeVisible();
  expect(within(root).getByRole("button", { name: /^Settings/ })).toBeVisible();
  expect(screen.queryByRole("navigation", { name: "Add a step" })).toBeNull();
  expect(screen.queryByRole("link", { name: "All workflows" })).toBeNull();
  // The draft is taken on open, and its save state is the head's second row.
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
  expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id);
});

test("whoever only uses the workflow sees Run and Runs, never asks for the lock, and has no ⋯", async () => {
  const fake = new FakeApi();
  seed(fake, "viewer");
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Intake");
  expect(tabs()).toEqual(["Run", "Runs"]);
  expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
  await new Promise((r) => setTimeout(r, 80));
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/lock`)).toEqual([]);
});

test("a step opened from the list opens its settings as a view of Edit, and Back to Edit returns to the parts", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Intake");
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
  const outline = await asList(user, "Intake");
  await user.click(within(outline).getByRole("button", { name: "Open step notify" }));
  const step = await screen.findByTestId("edit-step");
  const subject = within(step).getByLabelText("Subject");
  expect(subject).not.toHaveAttribute("readonly");
  await user.clear(subject);
  await user.type(subject, "Shipped");
  await waitFor(() => expect(fake.workflows.saves.get(wf.id)?.at(-1)?.nodes.find((n) => n.id === "notify")?.settings).toEqual({ subject: "Shipped" }));
  await user.click(within(step).getByRole("button", { name: "Back to Edit" }));
  expect(await screen.findByTestId("edit-root")).toBeVisible();
});

test("a published workflow opens on Run with no lock; opening Edit takes it silently and edits the next version", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Order sync");
  expect(screen.getByRole("tab", { name: "Run" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByTestId("workflow-status")).toHaveTextContent("Published v1");
  expect(screen.queryByRole("button", { name: /Edit next version/ })).toBeNull();
  await new Promise((r) => setTimeout(r, 80));
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/lock`)).toEqual([]);

  await user.click(screen.getByRole("tab", { name: "Edit" }));
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id));
  expect(await screen.findByText("Editing the next version")).toBeVisible();
  const outline = await asList(user, "Order sync");
  await user.click(within(outline).getByRole("button", { name: "Open step notify" }));
  expect(within(await screen.findByTestId("edit-step")).getByLabelText("Subject")).not.toHaveAttribute("readonly");
});

test("somebody else's lock is one line in the head with Take over, and Edit says why it is read-only", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  fake.workflows.plantLock(wf.id, "usr_2");
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Intake");
  expect(await screen.findByTestId("workflow-lock")).toHaveTextContent("Bruno Díaz is editing");
  expect(await screen.findByTestId("edit-locked")).toHaveTextContent("Bruno Díaz is editing. You can look");
  // Their saves are followed while looking.
  const outline = await asList(user, "Intake");
  fake.workflows.saveAsHolder(wf.id, { ...sample, nodes: [...sample.nodes, { ...sample.nodes[1], id: "archive" }] });
  await waitFor(() => expect(within(outline).getByRole("heading", { name: /archive/ })).toBeVisible());
  await user.click(within(outline).getByRole("button", { name: "Open step notify" }));
  expect(within(await screen.findByTestId("edit-step")).getByLabelText("Subject")).toHaveAttribute("readonly");

  await user.click(screen.getByRole("button", { name: "Take over" }));
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id));
  expect(fake.workflows.lockCalls.takeover).toBe(1);
  await waitFor(() => expect(screen.queryByTestId("workflow-lock")).toBeNull());
});

test("Take over is busy while it is on its way, so a second press takes over once", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  fake.workflows.plantLock(wf.id, "usr_2");
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("POST", `/v1/workflows/${wf.id}/lock/takeover`, async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Intake");
  await user.click(await screen.findByRole("button", { name: "Take over" }));
  const busy = await screen.findByRole("button", { name: /Taking over/ });
  expect(busy).toHaveAttribute("aria-busy", "true");
  await user.click(busy);
  release();
  await waitFor(() => expect(screen.queryByTestId("workflow-lock")).toBeNull());
  expect(fake.workflows.lockCalls.takeover).toBe(1);
});

test("⋯ carries the actions that are not the primary: Unpublish on a published workflow, Delete apart", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Order sync");
  await user.click(screen.getByRole("button", { name: "More actions" }));
  const items = (await screen.findAllByRole("menuitem")).map((i) => i.textContent);
  expect(items).toEqual(expect.arrayContaining(["Export", "Copy", "Unpublish", "Delete"]));
  await user.click(screen.getByRole("menuitem", { name: "Unpublish" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Unpublish" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${wf.id}/stop`, "POST")).toHaveLength(1));
});

test("Add step searches the kinds by group, adds after the selected step joined to it, and opens it in Edit", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", { nodes: [sample.nodes[0]], edges: [] });
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Intake");
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
  // Select the trigger: open it from the list, then come back.
  const outline = await asList(user, "Intake");
  await user.click(within(outline).getByRole("button", { name: "Open step start" }));
  await user.click(within(await screen.findByTestId("edit-step")).getByRole("button", { name: "Back to Edit" }));

  await user.click(screen.getByTestId("add-step"));
  const list = await screen.findByTestId("add-step-list");
  await user.type(within(list).getByRole("searchbox", { name: "Search steps" }), "zzz-nothing");
  expect(within(list).getByRole("status")).toHaveTextContent('No step matches "zzz-nothing".');
  await user.clear(within(list).getByRole("searchbox", { name: "Search steps" }));
  await user.type(within(list).getByRole("searchbox", { name: "Search steps" }), "message");
  await user.click(within(list).getByRole("button", { name: /^Add .*message/i }));

  // It opens in Edit, and the save joins it after the selected trigger.
  expect(await screen.findByTestId("edit-step")).toBeVisible();
  await waitFor(() => {
    const saved = fake.workflows.saves.get(wf.id)?.at(-1);
    expect(saved?.nodes).toHaveLength(2);
    expect(saved?.edges).toEqual([{ from_node: "start", from_port: "main", to_node: saved?.nodes[1].id, to_port: "main" }]);
  });
});

test("on a published workflow, Add step takes the next version's lock first and then adds", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Order sync");
  await user.click(await screen.findByRole("button", { name: "Add step" }));
  const list = await screen.findByTestId("add-step-list");
  await user.type(within(list).getByRole("searchbox", { name: "Search steps" }), "message");
  await user.click(within(list).getByRole("button", { name: /^Add .*message/i }));
  await waitFor(() => expect(fake.workflows.locks.get(wf.id)?.holder).toBe(fake.me.user_id));
  expect(await screen.findByTestId("edit-step", {}, { timeout: 5_000 })).toBeVisible();
  await waitFor(() => expect(fake.workflows.saves.get(wf.id)?.at(-1)?.nodes).toHaveLength(3));
});

test("paused: every live trigger off shows Paused in the head, a ribbon flag, and Start triggers in Run; the ⋯ menu offers it too", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  // A webhook start has a trigger row to pause (a manual start has none).
  const hooked: WorkflowGraph = { ...sample, nodes: [{ ...sample.nodes[0], kind: { slug: "trigger.webhook", version: 1 } }, sample.nodes[1]] };
  const wf = fake.workflows.draft("Order sync", hooked);
  fake.workflows.publishAsSomebody(wf.id);
  for (const tr of fake.triggers) if (tr.target.id === wf.id) tr.enabled = false;
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Order sync");
  expect(await screen.findByTestId("paused-badge")).toHaveTextContent("Paused");
  const notice = await screen.findByTestId("paused-notice");
  // In the warning tone, as the Paused badge (oaf-ui#134).
  expect(notice).toHaveAttribute("data-tone", "warning");
  expect(notice).toHaveTextContent("Triggers are paused");
  await user.click(screen.getByRole("button", { name: "More actions" }));
  expect(await screen.findByRole("menuitem", { name: /Start triggers/ })).toBeVisible();
  await user.keyboard("{Escape}");
  await user.click(within(notice).getByRole("button", { name: "Start triggers" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${wf.id}/triggers/start`, "POST").map((r) => r.body)).toEqual([{ version: 1 }]));
  await waitFor(() => expect(screen.queryByTestId("paused-badge")).toBeNull());
  // Running again: the menu offers Pause triggers, which stops them and keeps it published.
  await user.click(screen.getByRole("button", { name: "More actions" }));
  await user.click(await screen.findByRole("menuitem", { name: /Pause triggers/ }));
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${wf.id}/triggers/stop`, "POST")).toHaveLength(1));
  expect(await screen.findByTestId("paused-badge")).toBeVisible();
});

test("Edit › Settings saves field by field: a field on leaving it, a choice at once, and never a field with a problem", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  seed(fake);
  const wf = fake.workflows.draft("Intake", sample);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  await heading("Intake");
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
  await user.click(within(screen.getByTestId("edit-root")).getByRole("button", { name: /^Settings/ }));
  const panel = await screen.findByTestId("workflow-settings");
  expect(within(panel).queryByRole("button", { name: /Save/ })).toBeNull();
  const patches = () => fake.requestsTo(`/v1/workflows/${wf.id}`, "PATCH").filter((r) => (r.body as { settings?: unknown }).settings !== undefined);

  const limit = within(panel).getByLabelText(/Time limit for one run/);
  await user.clear(limit);
  await user.type(limit, "abc");
  await user.tab();
  await new Promise((r) => setTimeout(r, 50));
  expect(patches()).toHaveLength(0);
  await user.clear(limit);
  await user.type(limit, "600");
  await user.tab();
  await waitFor(() => expect(patches()).toHaveLength(1));
  expect((patches()[0].body as { settings: { max_run_time_s: number } }).settings.max_run_time_s).toBe(600);
  await waitFor(() => expect(within(panel).getByTestId("settings-autosave")).toHaveTextContent("Settings saved."));

  await user.click(within(panel).getByRole("checkbox", { name: /Keep only a summary/ }));
  await waitFor(() => expect(patches()).toHaveLength(2));
  expect((patches()[1].body as { settings: { summary_only: boolean } }).settings.summary_only).toBe(true);
});

test("a workflow this person may not open reads exactly as one that does not exist", async () => {
  const screens: string[] = [];
  for (const [status, code] of [
    [404, "workflow.not_found"],
    [403, "auth.forbidden"],
  ] as const) {
    const fake = new FakeApi();
    const body = { error: { code, message: "x", message_key: `errors.${code}`, details: {}, request_id: "req_1" } };
    fake.on("GET", "/v1/workflows/wf_x", () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }), Infinity);
    const view = await renderSignedIn(fake, () => <WorkflowPage workflowId="wf_x" {...FAST} />);
    const page = await screen.findByTestId("definition-unavailable");
    expect(within(page).getByRole("heading", { level: 1 })).toHaveTextContent("We can't find this workflow, or you can't open it");
    expect(screen.getByRole("link", { name: "All workflows" })).toHaveAttribute("href", "/workflows");
    expect(screen.queryByRole("alert")).toBeNull();
    screens.push(markupOf(view.container));
    view.unmount();
  }
  expect(screens[1]).toBe(screens[0]);
});
