// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The mapping, samples and tests panels (oaf-ui#25) over `FakeApi`'s M08 samples, tests and
 * expression operations, on "Lead routing" (`plantLeadRouting`).
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { LEAD_ROUTING, plantLeadRouting } from "../../api/fake.workflowSamples";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import { EdgeMappingPanel } from "./EdgeMappingPanel";
import { SamplesPanel } from "./SamplesPanel";
import { TestsPanel } from "./TestsPanel";
import type { Workflow } from "./workflows";

vi.setConfig({ testTimeout: 20_000 });

/** What a preview or check body may carry: an expression, a scope, ids and an index. Never an item. */
const REFERENCE_KEYS = new Set(["expression", "scope", "run_id", "node_id", "sample_id", "item_index"]);

function panel(fake: FakeApi, workflowId: string, onChange = vi.fn(), graph: WorkflowGraph = LEAD_ROUTING) {
  return renderSignedIn(fake, () => <EdgeMappingPanel workflowId={workflowId} graph={graph} index={0} editable onChange={onChange} onClose={() => undefined} previewDelayMs={20} />);
}

test("test_mapping_flags_field_missing_from_current_sample, and re-checks when the sample changes", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  await panel(fake, ids.leads);
  // The newest sample no longer has `email`: the field is marked, with the selector's position.
  const row = await screen.findByTestId("mapping-row");
  await waitFor(() => expect(row).toHaveAttribute("data-broken", "true"));
  expect(within(row).getByTestId("mapping-problem")).toHaveTextContent('"email" is not in the current sample');
  const marked = [...within(row).getByTestId("expression-highlight").querySelectorAll("[data-problem]")].map((e) => e.textContent).join("");
  expect(marked).toBe("item.email");
  // Every check named the sample by id, and only by id.
  const checks = fake.workflowSamples.expressionBodies.filter((b) => b.path.endsWith("check"));
  expect(checks.at(-1)?.body).toEqual({ expression: "{{ item.email }}", sample_id: ids.currentSample });
  // The older sample still has it: switching re-checks, and the mark goes.
  await user.selectOptions(screen.getByLabelText("Data to map from"), screen.getByRole("option", { name: /Pinned sample …\w+ \(1 item\)/, selected: false }));
  await waitFor(() => expect(screen.getByTestId("mapping-row")).not.toHaveAttribute("data-broken"));
  expect(fake.workflowSamples.expressionBodies.filter((b) => b.path.endsWith("check")).at(-1)?.body).toEqual({ expression: "{{ item.email }}", sample_id: ids.oldSample });
});

test("a list or an object picked, for a field or as a new one, is written whole, and so is its default (oaf-ui#272)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  const onChange = vi.fn();
  await panel(fake, ids.leads, onChange);
  const row = await screen.findByTestId("mapping-row");
  const pick = within(row).getByLabelText("Pick a field");
  await waitFor(() => expect(pick).toBeEnabled());
  const object = (within(pick).getAllByRole("option") as HTMLOptionElement[]).find((o) => /^contact \(/.test(o.textContent ?? ""))!;
  await user.selectOptions(pick, object);
  const fields = () => (onChange.mock.lastCall![0] as WorkflowGraph).edges[0].mapping?.fields;
  expect(fields()).toEqual({ email: "item.contact" });
  await user.click(within(row).getByRole("button", { name: "Use a default when missing" }));
  expect(fields()).toEqual({ email: "item.?contact.orValue({})" });
  await user.selectOptions(screen.getByLabelText("Add a field from the data"), object.textContent!);
  expect(fields()).toEqual({ email: "item.?contact.orValue({})", contact: "item.contact" });
});

test("test_picker_writes_holed_field_reference, and the default form", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  const onChange = vi.fn();
  await panel(fake, ids.leads, onChange);
  const row = await screen.findByTestId("mapping-row");
  await waitFor(() => expect(within(row).getByLabelText("Pick a field")).toBeEnabled());
  await user.selectOptions(within(row).getByLabelText("Pick a field"), "contact.email (text)");
  const graph = () => onChange.mock.lastCall![0] as WorkflowGraph;
  expect(graph().edges[0].mapping).toEqual({ fields: { email: "{{ item.contact.email }}" } });
  await user.type(within(row).getByLabelText("Default when missing"), "nobody");
  await user.click(within(row).getByRole("button", { name: "Use a default when missing" }));
  expect(graph().edges[0].mapping).toEqual({ fields: { email: '{{ item.?contact.?email.orValue("nobody") }}' } });
  // Renamed: the key changes, the value stays; an invalid name is not written.
  const name = within(row).getByLabelText("Field name");
  await user.clear(name);
  await user.type(name, "1bad");
  expect(Object.keys(graph().edges[0].mapping!.fields)).not.toContain("1bad");
  await user.clear(name);
  await user.type(name, "contact_email");
  expect(Object.keys(graph().edges[0].mapping!.fields)).toEqual(["contact_email"]);
  // The last field removed: items pass unchanged.
  await user.click(within(row).getByRole("button", { name: "Remove contact_email" }));
  expect(graph().edges[0].mapping).toBeNull();
});

test("test_preview_sends_reference_not_item_data, once per pause in typing", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  await panel(fake, ids.leads);
  const box = await screen.findByLabelText("Value of email");
  await user.clear(box);
  await user.type(box, "{{{{ item.name }}");
  await waitFor(() => expect(screen.getByTestId("mapping-preview-value")).toHaveTextContent('"Ada"'));
  const previews = fake.workflowSamples.expressionBodies.filter((b) => b.path.endsWith("preview"));
  expect(previews.length).toBeGreaterThan(0);
  // Typed faster than the debounce: far fewer previews than keystrokes.
  expect(previews.length).toBeLessThan(5);
  for (const p of previews) {
    expect(Object.keys(p.body as object).every((k) => REFERENCE_KEYS.has(k))).toBe(true);
    expect(JSON.stringify(p.body)).not.toContain("ada@example.test");
  }
  expect(previews.at(-1)?.body).toEqual({ expression: "{{ item.name }}", scope: "item", item_index: 0, sample_id: ids.currentSample });
});

test("completion offers the sample's field names after item.", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  const onChange = vi.fn();
  await panel(fake, ids.leads, onChange);
  const box = await screen.findByLabelText("Value of email");
  await waitFor(() => expect(within(screen.getByTestId("mapping-row")).getByLabelText("Pick a field")).toBeEnabled());
  await user.clear(box);
  await user.type(box, "item.co");
  const list = screen.getByRole("listbox", { name: "Field names" });
  expect(within(list).getAllByRole("option").map((o) => o.textContent)).toEqual(["contact"]);
  await user.keyboard("{Enter}");
  expect((onChange.mock.lastCall![0] as WorkflowGraph).edges[0].mapping).toEqual({ fields: { email: "item.contact" } });
});

test("test_summary_only_run_offers_no_pin", async () => {
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  await renderSignedIn(fake, () => <SamplesPanel workflowId={ids.quiet} nodeId="intake" canPin canMakeTest />);
  const pin = await screen.findByTestId("pin-from-run");
  expect(pin).toHaveTextContent("The last run kept only its summary");
  expect(within(screen.getByTestId("samples-panel")).queryByRole("button", { name: /Pin/ })).toBeNull();
});

test("a step's output pins from the last run, and test_sample_to_test_in_one_click", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  fake.workflows.locks.set(ids.leads, { holder: fake.me.user_id, acquired_at: "", renewed_at: "", expires_at: new Date(Date.now() + 60_000).toISOString() });
  await renderSignedIn(fake, () => <SamplesPanel workflowId={ids.leads} nodeId="intake" canPin canMakeTest />);
  await user.click(await screen.findByRole("button", { name: "Pin 2 items from the last run" }));
  await waitFor(() => expect(screen.getAllByTestId("pinned-sample")).toHaveLength(3));
  const pinned = fake.workflowSamples.samples.at(-1)!;
  expect(pinned).toMatchObject({ source_run_id: ids.lastRun, node_id: "intake", item_count: 2 });
  const before = fake.workflowSamples.tests.length;
  await user.click(within(screen.getAllByTestId("pinned-sample")[0]).getByRole("button", { name: "Make a test" }));
  await screen.findByText(/Test ".*" added\./);
  expect(fake.workflowSamples.tests).toHaveLength(before + 1);
  const made = fake.workflowSamples.tests.at(-1)!;
  expect(made.node_id).toBe("intake");
  expect(made.assertions).toEqual(pinned.items!.map((fields) => ({ type: "exact_fields", fields })));
  expect(fake.requestsTo(`/v1/workflows/${ids.leads}/samples/${pinned.id}/to-test`, "POST")).toHaveLength(1);
});

test("tests run, report, and publish with failing tests asks for a reason and sends it", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  fake.workflows.locks.set(ids.leads, { holder: fake.me.user_id, acquired_at: "", renewed_at: "", expires_at: new Date(Date.now() + 60_000).toISOString() });
  const row = fake.workflows.row(ids.leads)!;
  const revision = row.revision;
  const workflow = { ...row, lock: null, problems: [] } as unknown as Workflow;
  await renderSignedIn(fake, () => <TestsPanel workflow={workflow} graph={LEAD_ROUTING} canRun canWrite canPublish pollMs={20} />);
  const saved = await screen.findByTestId("workflow-test");
  expect(within(saved).getByTestId("workflow-test-result")).toHaveTextContent("Failed");
  // Inside a test, its assertions (the glossary's word, not "Checks").
  expect(within(saved).getByRole("list", { name: /^Assertions of / })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Publish" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Publish" }));
  await screen.findByText("The workflow's tests did not pass, so it was not published.");
  await user.click(screen.getByRole("button", { name: "Publish anyway" }));
  expect(await screen.findByText("Give a reason to publish anyway.")).toBeVisible();
  await user.type(screen.getByLabelText("Why publish with failing tests?"), "Upstream fix lands tomorrow");
  await user.click(screen.getByRole("button", { name: "Publish anyway" }));
  await screen.findByText("Published as version 1.");
  expect(fake.workflowSamples.lastOverride).toBe("Upstream fix lands tomorrow");
  const sent = fake.requestsTo(`/v1/workflows/${ids.leads}/publish`, "POST");
  expect(sent.map((r) => r.headers.get("if-match"))).toEqual([`"${revision}"`, `"${revision}"`]);
});

test("Run tests polls until every started run reports", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  const row = fake.workflows.row(ids.leads)!;
  const workflow = { ...row, lock: null, problems: [] } as unknown as Workflow;
  await renderSignedIn(fake, () => <TestsPanel workflow={workflow} graph={LEAD_ROUTING} canRun canWrite={false} canPublish={false} pollMs={20} />);
  await user.click(await screen.findByRole("button", { name: "Run tests" }));
  await waitFor(() => expect(screen.getByTestId("workflow-test-result")).toHaveTextContent("Passed"));
  expect(screen.queryByRole("button", { name: "Add a test" })).toBeNull();
});

test("publish shows the latest test's state, and a draft with no passing test asks for a reason (OpenAgenticFramework#628)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  fake.workflows.locks.set(ids.leads, { holder: fake.me.user_id, acquired_at: "", renewed_at: "", expires_at: new Date(Date.now() + 60_000).toISOString() });
  // No saved test fails here: only the latest test run decides.
  fake.workflowSamples.tests.splice(0);
  fake.workflows.lastTests.set(ids.leads, { run_id: "run_failed1", outcome: "failed", finished_at: new Date().toISOString() });
  const row = fake.workflows.row(ids.leads)!;
  const workflow = { ...row, lock: null, problems: [], last_test: fake.workflows.lastTests.get(ids.leads) } as unknown as Workflow;
  await renderSignedIn(fake, () => <TestsPanel workflow={workflow} graph={LEAD_ROUTING} canRun canWrite canPublish pollMs={20} />);
  const gate = await screen.findByTestId("publish-test-gate");
  expect(gate).toHaveTextContent("Last test failed.");
  expect(within(gate).getByRole("link", { name: "See the test run" })).toHaveAttribute("href", "/runs/run_failed1");
  await user.click(screen.getByRole("button", { name: "Publish" }));
  // Refused: the reason form opens, worded for the failed test (as the agent's), and nothing is published.
  const field = await screen.findByLabelText("Why publish with failing tests?");
  expect(field).toHaveAttribute("maxlength", "500");
  expect(fake.workflows.versions.get(ids.leads) ?? []).toHaveLength(0);
  await user.type(field, "The feed is down today");
  await user.click(screen.getByRole("button", { name: "Publish anyway" }));
  await screen.findByText("Published as version 1.");
  expect(fake.workflowSamples.lastOverride).toBe("The feed is down today");
});

test("a draft whose latest test passed shows no gate, and a service that sends no last_test claims nothing", async () => {
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  const row = fake.workflows.row(ids.leads)!;
  const passed = { ...row, lock: null, problems: [], last_test: { run_id: "run_ok", outcome: "passed", finished_at: "" } } as unknown as Workflow;
  const { unmount } = await renderSignedIn(fake, () => <TestsPanel workflow={passed} graph={LEAD_ROUTING} canRun canWrite canPublish pollMs={20} />);
  await screen.findByTestId("publish-with-tests");
  expect(screen.queryByTestId("publish-test-gate")).toBeNull();
  unmount();
  const older = { ...row, lock: null, problems: [] } as unknown as Workflow;
  await renderSignedIn(fake, () => <TestsPanel workflow={older} graph={LEAD_ROUTING} canRun canWrite canPublish pollMs={20} />);
  await screen.findByTestId("publish-with-tests");
  expect(screen.queryByTestId("publish-test-gate")).toBeNull();
});

test("a field name's problem is not said while typing; on leaving the name it is one alert with its icon, and it goes when fixed", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  await panel(fake, ids.leads);
  const row = await screen.findByTestId("mapping-row");
  const name = within(row).getByRole("textbox", { name: "Field name" });
  await user.clear(name);
  await user.type(name, "9 bad");
  const words = "Use letters, digits and underscores, starting with a letter or underscore (64 at most).";
  expect(within(row).queryByText(words)).toBeNull();
  expect(name).not.toHaveAttribute("aria-invalid");
  await user.tab();
  const message = await within(row).findByText(words);
  expect(message.closest("[data-field-error]")).toHaveAttribute("role", "alert");
  expect(message.closest("[data-field-error]")!.querySelector("svg")).not.toBeNull();
  expect(name).toHaveAttribute("aria-invalid", "true");
  expect(name).toHaveAccessibleDescription(words);
  await user.clear(name);
  await user.type(name, "lead_email");
  await waitFor(() => expect(within(row).queryByText(words)).toBeNull());
  expect(name).not.toHaveAttribute("aria-invalid");
});
