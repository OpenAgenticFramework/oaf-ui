// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The mapping, samples and tests panels inside the workflow editor (oaf-ui#25): their writes keep the
 * draft in step with the server (a pending save goes first; a write that moves the revision is read
 * back), publish names the revision of what is on screen, and failures are shown where they happen.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { LEAD_ROUTING, plantLeadRouting } from "../../api/fake.workflowSamples";
import { renderSignedIn } from "../harness";
import { EdgeMappingPanel } from "./EdgeMappingPanel";
import { SamplesPanel } from "./SamplesPanel";
import { TestsPanel } from "./TestsPanel";
import WorkflowEditor from "./WorkflowEditor";
import type { Workflow } from "./workflows";

vi.setConfig({ testTimeout: 20_000 });

const palette = () => screen.findByRole("navigation", { name: "Add a step" }, { timeout: 5_000 });

test("a draft's page carries Test run and Publish above the canvas, not twice (OpenAgenticFramework#643)", async () => {
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Intake", LEAD_ROUTING);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} lockRenewMs={60_000} lockPollMs={60_000} />);
  await palette();
  const top = await screen.findByTestId("workflow-draft-actions");
  expect(within(top).getByRole("button", { name: "Test run" })).toBeVisible();
  expect(within(top).getByRole("button", { name: "Publish" })).toBeVisible();
  const tests = screen.getByTestId("workflow-tests");
  expect(within(tests).queryByRole("button", { name: "Test run" })).toBeNull();
  expect(within(tests).queryByRole("button", { name: "Publish" })).toBeNull();
});

/** LEAD_ROUTING with its message step's required settings, so the graph has no problem and can be published. */
const PUBLISHABLE = {
  ...LEAD_ROUTING,
  nodes: LEAD_ROUTING.nodes.map((n) => (n.id === "notify" ? { ...n, settings: { tool: "mail.send", to: "ops@example.test", subject: "New lead", body: "A lead" } } : n)),
};

test("Publish saves the pending change first and names the revision that save returned", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Intake", PUBLISHABLE);
  // A save delay far past the test: without the flush, the change would still be pending at publish.
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} lockRenewMs={60_000} lockPollMs={60_000} saveDelayMs={600_000} />);
  // A second trigger: a step with no problem, so Publish stays on (an unconnected step would turn it off).
  await user.click(within(await palette()).getByRole("button", { name: "Add Manual start" }));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saving"));
  await user.click(within(screen.getByTestId("workflow-draft-actions")).getByRole("button", { name: "Publish" }));
  await waitFor(() => expect(fake.workflows.versions.get(wf.id)).toHaveLength(1));
  // The version holds the step added just before Publish, and publish named the saved revision.
  expect(fake.workflows.versions.get(wf.id)![0].frozen.nodes.map((n) => n.id)).toContain("manual");
  const save = fake.requestsTo(`/v1/workflows/${wf.id}`, "PATCH");
  expect(save).toHaveLength(1);
  const publish = fake.requestsTo(`/v1/workflows/${wf.id}/publish`, "POST");
  expect(publish.map((r) => r.headers.get("if-match"))).toEqual(['"2"']);
  expect(fake.requests.indexOf(save[0])).toBeLessThan(fake.requests.indexOf(publish[0]));
});

test("a test made from a sample moves the revision, and the next draft save names the new one", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={ids.leads} lockRenewMs={60_000} lockPollMs={60_000} saveDelayMs={5} />);
  await palette();
  await user.click(screen.getByRole("button", { name: "Show steps as a list" }));
  await user.click(screen.getByRole("button", { name: "Open step intake" }));
  const samples = await screen.findByTestId("samples-panel");
  await user.click((await within(samples).findAllByRole("button", { name: "Make a test" }))[0]);
  await within(samples).findByText(/Test ".*" added\./);
  const moved = fake.workflows.row(ids.leads)!.revision;
  // Read back after the write: the workflow was fetched again at the new revision.
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${ids.leads}`, "GET").length).toBeGreaterThanOrEqual(2));
  await user.click(within(await palette()).getByRole("button", { name: "Add Filter" }));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"));
  const saves = fake.requestsTo(`/v1/workflows/${ids.leads}`, "PATCH");
  expect(saves.at(-1)?.headers.get("if-match")).toBe(`"${moved}"`);
});

test("Publish stays off until results load; a failed read is shown with Try again", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  fake.failNext("GET", `/v1/workflows/${ids.leads}/tests/results`, 503, "service.unavailable");
  const workflow = { ...fake.workflows.row(ids.leads)!, lock: null, problems: [] } as unknown as Workflow;
  await renderSignedIn(fake, () => <TestsPanel workflow={workflow} graph={LEAD_ROUTING} canRun canWrite canPublish />);
  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
  expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
  await user.click(retry);
  await waitFor(() => expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled());
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});

test("a request that gets no answer is shown in the samples and tests panels", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  const workflow = { ...fake.workflows.row(ids.leads)!, lock: null, problems: [] } as unknown as Workflow;
  await renderSignedIn(fake, () => (
    <>
      <SamplesPanel workflowId={ids.leads} nodeId="intake" canPin canMakeTest={false} />
      <TestsPanel workflow={workflow} graph={LEAD_ROUTING} canRun canWrite canPublish={false} />
    </>
  ));
  const samples = await screen.findByTestId("samples-panel");
  const unpin = (await within(samples).findAllByRole("button", { name: /^Unpin/ }))[0];
  const tests = screen.getByTestId("workflow-tests");
  const remove = await within(tests).findByRole("button", { name: "Delete Routes Ada" });
  fake.setNetworkDown(true);
  await user.click(unpin);
  expect(await within(samples).findByRole("alert")).toBeVisible();
  await user.click(remove);
  expect(await within(tests).findByRole("alert")).toBeVisible();
});

test("a preview refused at a position marks it in the expression box", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  const graph = { ...LEAD_ROUTING, edges: [{ ...LEAD_ROUTING.edges[0], mapping: { fields: { phone: "{{ item.contact.phone }}" } } }] };
  await renderSignedIn(fake, () => <EdgeMappingPanel workflowId={ids.leads} graph={graph} index={0} editable onChange={() => undefined} onClose={() => undefined} previewDelayMs={10} />);
  // The last run: Ada has a phone, Ben does not. The check (over both) passes; item 2's preview does not.
  const source = await screen.findByLabelText("Data to map from");
  await waitFor(() => expect(within(source).getAllByRole("option").length).toBe(3));
  await user.selectOptions(source, `run:${ids.lastRun}:intake`);
  const item = screen.getByLabelText("Item");
  await user.clear(item);
  await user.type(item, "2");
  const row = screen.getByTestId("mapping-row");
  await waitFor(() => {
    const marked = [...within(row).getByTestId("expression-highlight").querySelectorAll("[data-problem]")].map((e) => e.textContent).join("");
    expect(marked).toBe("item.contact.phone");
  });
  expect(row).not.toHaveAttribute("data-broken");
});

test("the workflow's secrets list follows what the saved draft names, after the save and never before", async () => {
  // Review round 2 (coordinator): the service reads the SAVED draft, so a list keyed on the local
  // graph refetched at the edit, read the old draft and then stayed stale after the save.
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.tools.push({ tool_id: "http.get", name: "http.get", description: "", effect: "read", source: "builtin", schema_version: 1, connection_kind: null, general: false });
  const key = fake.connections.plant({ name: "Weather API", kind: "http_api_key", assignment_required: true, limits: [{ method: "GET", path: "/v1/forecast", query_keys: [] }] });
  const wf = fake.workflows.draft("Forecast", {
    nodes: [
      { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "fetch", kind: { slug: "tool.call", version: 1 }, settings: { tool: { tool_id: "http.get", schema_version: 1 }, connection_id: key.id, args: { fields: {} } }, position: { x: 280, y: 0 }, mode: "per_item" },
    ],
    edges: [{ from_node: "start", from_port: "main", to_node: "fetch", to_port: "main" }],
  });
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} lockRenewMs={60_000} lockPollMs={60_000} saveDelayMs={5} />);
  await palette();
  const section = await screen.findByRole("region", { name: "Secrets and connections it may use" });
  await waitFor(() => expect(within(section).getAllByRole("listitem").map((li) => li.textContent)).toEqual([expect.stringContaining("Weather API")]));
  await user.click(screen.getByRole("button", { name: "Show steps as a list" }));
  await user.click(within(screen.getByRole("region", { name: "Outline of Forecast" })).getByRole("button", { name: "Open step fetch" }));
  await user.selectOptions(await screen.findByLabelText<HTMLSelectElement>("Connection"), "None");
  // Saved without the connection; then, and only from the saved draft, the list says it uses none.
  await waitFor(() => expect(fake.workflows.saves.get(wf.id)?.at(-1)?.nodes?.find((n) => n.id === "fetch")?.settings).not.toHaveProperty("connection_id"));
  expect(await within(section).findByText("This workflow uses no secret or connection that you can see.")).toBeVisible();
});
