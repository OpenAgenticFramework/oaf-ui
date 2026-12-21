// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow page's quick wins (oaf-ui#107, on the canvas page since oaf-ui#114): Add a test inline in Edit's
 * Tests (no dialog; focus to its heading, Esc gives it back to "Add a test"; it can start from a run's input), the
 * runs of this workflow in the Runs tab, Publish off with its reason while the graph has problems, the versions as
 * stacked rows on a phone, and "Add a trigger" on an empty canvas.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { LEAD_ROUTING, plantIntakeRun, plantLeadRouting } from "../../api/fake.workflowSamples";
import type { GraphProblem, WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import { TestsPanel } from "./TestsPanel";
import WorkflowPage from "./WorkflowPage";
import { WorkflowRunsTab } from "./WorkflowRunsTab";
import { WorkflowVersions } from "./WorkflowVersions";
import type { Workflow } from "./workflows";

vi.setConfig({ testTimeout: 20_000 });

const FAST = { lockRenewMs: 60_000, lockPollMs: 60_000, saveDelayMs: 5 };
const width = window.innerWidth;
afterEach(() => {
  window.innerWidth = width;
  window.history.pushState(null, "", "/");
});

function leads(fake: FakeApi, problems: GraphProblem[] = []) {
  const ids = plantLeadRouting(fake);
  const workflow = { ...fake.workflows.row(ids.leads)!, lock: null, problems } as unknown as Workflow;
  return { ids, workflow };
}

test("Add a test opens inline, not in a dialog: focus to its heading, Esc closes it and gives the focus back", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { workflow } = leads(fake);
  await renderSignedIn(fake, () => <TestsPanel workflow={workflow} graph={LEAD_ROUTING} canRun canWrite canPublish={false} />);
  await user.click(await screen.findByRole("button", { name: "Add a test" }));
  const form = await screen.findByRole("region", { name: "Add a test" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(within(screen.getByTestId("workflow-tests")).getByTestId("add-workflow-test")).toBe(form);
  expect(within(form).getByRole("heading", { name: "Add a test" })).toHaveFocus();
  await user.click(within(form).getByLabelText("Name"));
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("region", { name: "Add a test" })).toBeNull());
  expect(screen.getByRole("button", { name: "Add a test" })).toHaveFocus();
});

test("Cancel closes the inline form too, and a saved test is listed", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { ids } = leads(fake);
  // On the page: the draft is taken on open, which a test write needs; the tests are a part of Edit.
  await renderSignedIn(fake, () => <WorkflowPage workflowId={ids.leads} {...FAST} />);
  await screen.findByTestId("save-status", {}, { timeout: 5_000 });
  await user.click(within(await screen.findByTestId("edit-root")).getByRole("button", { name: /^Tests/ }));
  await user.click(await screen.findByRole("button", { name: "Add a test" }));
  await user.click(within(await screen.findByRole("region", { name: "Add a test" })).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Add a test" })).toHaveFocus());

  await user.click(screen.getByRole("button", { name: "Add a test" }));
  const form = await screen.findByRole("region", { name: "Add a test" });
  await user.type(within(form).getByLabelText("Name"), "Keeps the lead");
  const fields = within(form).getByLabelText("Expected fields");
  await user.clear(fields);
  await user.click(fields);
  await user.paste('{"email": "ada@example.test"}');
  await user.click(within(form).getByRole("button", { name: "Save test" }));
  await waitFor(() => expect(screen.queryByRole("region", { name: "Add a test" })).toBeNull());
  expect(await screen.findByText("Keeps the lead")).toBeVisible();
  expect(fake.requestsTo(`/v1/workflows/${ids.leads}/tests`, "POST")).toHaveLength(1);
});

test("a test can start from a recent run of the workflow: its input is copied in", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { ids, workflow } = leads(fake);
  await renderSignedIn(fake, () => <TestsPanel workflow={workflow} graph={LEAD_ROUTING} canRun canWrite canPublish={false} />);
  await user.click(await screen.findByRole("button", { name: "Add a test" }));
  const form = await screen.findByRole("region", { name: "Add a test" });
  const from = await within(form).findByLabelText("Start from a run");
  const option = within(from).getAllByRole("option")[1] as HTMLOptionElement;
  await user.selectOptions(from, option.value);
  await waitFor(() => expect(JSON.parse((within(form).getByLabelText("Input") as HTMLTextAreaElement).value)).toEqual({ body: { subject: "Refund now" } }));
  expect(fake.requestsTo(`/v1/runs/${option.value}`, "GET").length).toBeGreaterThanOrEqual(1);
  expect(ids.lastRun).toBeTruthy();
});

test("Publish is off on a draft with graph problems, and says why", async () => {
  const fake = new FakeApi();
  const problem: GraphProblem = { code: "workflow.graph_invalid", reason: "settings_invalid", node_id: "notify", edge_index: null, message_key: "graph.settings_invalid", params: {} };
  const { workflow } = leads(fake, [problem]);
  await renderSignedIn(fake, () => <TestsPanel workflow={workflow} graph={LEAD_ROUTING} canRun canWrite canPublish />);
  const publish = await screen.findByRole("button", { name: "Publish" });
  await waitFor(() => expect(screen.getByTestId("publish-blocked")).toBeVisible());
  expect(publish).toBeDisabled();
  expect(publish).toHaveAccessibleDescription(/^1 problem stops it from running: /);
});

test("the runs of this workflow are listed, newest first, and only its own", async () => {
  const fake = new FakeApi();
  const { ids } = leads(fake);
  const newer = plantIntakeRun(fake, ids.leads, [{ name: "Cy" }]);
  await renderSignedIn(fake, () => <WorkflowRunsTab workflow={{ id: ids.leads }} />);
  const table = await screen.findByRole("table", { name: "Runs of this workflow" });
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows.map((r) => r.getAttribute("data-run-id"))).toEqual([newer, ids.lastRun]);
  expect(within(rows[0]).getByRole("link", { name: newer })).toHaveAttribute("href", `/runs/${newer}`);
  expect(within(rows[0]).getByText("Done")).toBeVisible();
  expect(within(rows[0]).getByText("Test")).toBeVisible();
  const asked = fake.requestsTo("/v1/runs", "GET");
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.every((r) => r.query.get("workflow_id") === ids.leads)).toBe(true);
});

test("a workflow with no runs says how one starts", async () => {
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Fresh", LEAD_ROUTING);
  await renderSignedIn(fake, () => <WorkflowRunsTab workflow={wf} />);
  expect(await screen.findByTestId("workflow-runs-empty")).toHaveTextContent("No runs yet");
});

test("the workflow page carries its runs in the Runs tab", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { ids } = leads(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={ids.leads} {...FAST} />);
  await user.click(await screen.findByRole("tab", { name: "Runs" }, { timeout: 5_000 }));
  const section = await screen.findByTestId("workflow-runs", {}, { timeout: 5_000 });
  expect(await within(section).findByRole("link", { name: ids.lastRun })).toBeVisible();
});

test("an empty canvas offers Add a trigger, and choosing one adds it", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Blank", { nodes: [], edges: [] } as WorkflowGraph);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  // The draft is taken on open (the read-only prompt is drawn first, then the editable one): once it
  // is, the trigger kinds are offered.
  const add = await screen.findByRole("button", { name: "Manual start" }, { timeout: 5_000 });
  expect(screen.getByRole("region", { name: "Add a trigger" })).toContainElement(add);
  await user.click(add);
  await waitFor(() => expect(screen.queryByRole("region", { name: "Add a trigger" })).toBeNull());
  await waitFor(() => expect((fake.workflows.row(wf.id)!.graph as unknown as WorkflowGraph).nodes.map((n) => n.kind.slug)).toEqual(["trigger.manual"]));
});

test("on a phone the versions are stacked rows, not a table", async () => {
  window.innerWidth = 390;
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Order sync", LEAD_ROUTING);
  fake.workflows.publishAsSomebody(wf.id);
  await renderSignedIn(fake, () => <WorkflowVersions workflow={fake.workflows.row(wf.id)!} />);
  const panel = await screen.findByTestId("workflow-versions", {}, { timeout: 5_000 });
  const list = await within(panel).findByRole("list", { name: "Versions" });
  expect(within(panel).queryByRole("table")).toBeNull();
  const [row] = within(list).getAllByRole("listitem");
  expect(row).toHaveTextContent("Version 1");
  expect(within(row).getByText("Live")).toBeVisible();
});

test("the Runs tab shows the loading bar, label and row skeletons while its first page is read, and the empty tile after", async () => {
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Fresh", LEAD_ROUTING);
  let answer: () => void = () => {};
  const gate = new Promise<void>((resolve) => (answer = resolve));
  fake.on("GET", "/v1/runs", async (req) => {
    await gate;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <WorkflowRunsTab workflow={wf} />);
  const loading = await screen.findByTestId("workflow-runs-loading");
  expect(loading).toHaveAttribute("aria-busy", "true");
  await waitFor(() => expect(within(loading).getByRole("status")).toHaveTextContent("Loading runs"));
  answer();
  const empty = await screen.findByTestId("workflow-runs-empty");
  expect(empty.querySelector("[data-feedback-tile]")).not.toBeNull();
  expect(screen.queryByTestId("workflow-runs-loading")).toBeNull();
});
