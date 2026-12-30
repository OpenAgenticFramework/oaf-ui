// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The mapping panel, pinned samples and workflow tests (oaf-ui#25) in a real browser, over
 * `FakeApi`'s M08 samples, tests and expression operations through the development harness
 * (`?mapping`, `plantLeadRouting`): "Lead routing" maps `email: {{ item.email }}` from its webhook,
 * whose newest pinned sample no longer has `email`; "Quiet sync"'s only run is summary-only.
 *
 * **No request from the panel carries item data**: after every test, every preview and check body
 * the fake received is asserted to hold only an expression, a scope, ids and an item index.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, settled, showSteps } from "./helpers";

interface Planted {
  leads: string;
  quiet: string;
  lastRun: string;
  oldSample: string;
  currentSample: string;
  expressionBodies: { path: string; body: Record<string, unknown> }[];
  tests: { name: string; node_id: string | null; assertions: unknown[] }[];
  override: string | null;
  graph: { edges: { mapping?: { fields: Record<string, string> } | null }[] };
}

const FIRST_PAINT_MS = 15_000;
const REFERENCE_KEYS = ["expression", "scope", "run_id", "node_id", "sample_id", "item_index"];

const planted = (page: Page) => page.evaluate(() => (window as unknown as { __oafMapping(): Planted }).__oafMapping());

async function openWorkflow(page: Page, name: string) {
  await page.goto(`/ds-gallery.html?screens&mapping&theme=light&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  // Exact: the workflow's own name, not another workflow's name that contains it.
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: FIRST_PAINT_MS });
}

/**
 * The gallery's "Lead routing" has a message step without the settings the service requires (tool,
 * to, body), so its draft has a graph problem and Publish is off with the reason (oaf-ui#107). The
 * webhook step is what these tests publish: take the message step out first.
 */
async function makePublishable(page: Page) {
  await showSteps(page);
  await page.getByRole("button", { name: "Remove step notify" }).click();
  await expect(page.getByTestId("publish-blocked")).toHaveCount(0);
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
}

async function openConnection(page: Page) {
  await showSteps(page);
  await page.getByRole("button", { name: "Open connection intake (main) to notify (main)" }).first().click();
  const panel = page.getByTestId("mapping-panel");
  await expect(panel).toBeVisible();
  return panel;
}

test.afterEach(async ({ page }) => {
  const { expressionBodies } = await planted(page);
  for (const { body } of expressionBodies) {
    expect(Object.keys(body).filter((k) => !REFERENCE_KEYS.includes(k))).toEqual([]);
    expect(JSON.stringify(body)).not.toContain("@example.test");
  }
});

test("test_mapping_flags_field_missing_from_current_sample", async ({ page }) => {
  await openWorkflow(page, "Lead routing");
  const panel = await openConnection(page);
  const row = panel.getByTestId("mapping-row");
  await expect(row).toHaveAttribute("data-broken", "true");
  await expect(row.getByTestId("mapping-problem")).toHaveText(/"email" is not in the current sample/);
  await expect(row.locator("[data-problem]")).toHaveText(["item", ".", "email"]);
  // The older sample still has the field: picking it re-checks, and the mark goes.
  const { oldSample } = await planted(page);
  await panel.getByLabel("Data to map from").selectOption(`sample:${oldSample}`);
  await expect(row).not.toHaveAttribute("data-broken");
  const checks = (await planted(page)).expressionBodies.filter((b) => b.path.endsWith("check"));
  expect(checks.at(-1)?.body).toEqual({ expression: "{{ item.email }}", sample_id: oldSample });
  await settled(page);
  expect(await axe(page, "[data-testid=mapping-panel]")).toEqual([]);
});

test("test_picker_writes_holed_field_reference", async ({ page }) => {
  await openWorkflow(page, "Lead routing");
  const panel = await openConnection(page);
  const row = panel.getByTestId("mapping-row");
  await row.getByLabel("Pick a field").selectOption({ label: "contact.email (text)" });
  await expect(row.getByLabel("Value of email")).toHaveValue("{{ item.contact.email }}");
  await expect(row).not.toHaveAttribute("data-broken");
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
  expect((await planted(page)).graph.edges[0].mapping).toEqual({ fields: { email: "{{ item.contact.email }}" } });
});

test("test_preview_sends_reference_not_item_data", async ({ page }) => {
  await openWorkflow(page, "Lead routing");
  const panel = await openConnection(page);
  const box = panel.getByLabel("Value of email");
  await box.fill("");
  await box.pressSequentially("{{ item.name }}", { delay: 20 });
  await expect(panel.getByTestId("mapping-preview-value")).toContainText('"Ada"');
  const { expressionBodies, currentSample } = await planted(page);
  const previews = expressionBodies.filter((b) => b.path.endsWith("preview"));
  // Debounced at 400 ms: typed at 20 ms a key, one preview for the whole expression.
  expect(previews.length).toBeLessThanOrEqual(2);
  expect(previews.at(-1)?.body).toEqual({ expression: "{{ item.name }}", scope: "item", item_index: 0, sample_id: currentSample });
  // Item 2 of the last run: by run, step and index.
  const { lastRun } = await planted(page);
  await panel.getByLabel("Data to map from").selectOption(`run:${lastRun}:intake`);
  await panel.getByLabel("Item", { exact: true }).fill("2");
  await expect(panel.getByTestId("mapping-preview-value")).toContainText('"Ben"');
  const last = (await planted(page)).expressionBodies.filter((b) => b.path.endsWith("preview")).at(-1);
  expect(last?.body).toEqual({ expression: "{{ item.name }}", scope: "item", item_index: 1, run_id: lastRun, node_id: "intake" });
});

test("test_sample_to_test_in_one_click", async ({ page }) => {
  await openWorkflow(page, "Lead routing");
  await showSteps(page);
  await page.getByRole("button", { name: "Open step intake" }).first().click();
  const samples = page.getByTestId("samples-panel");
  await samples.getByRole("button", { name: "Pin 2 items from the last run" }).click();
  await expect(samples.getByTestId("pinned-sample")).toHaveCount(3);
  await samples.getByTestId("pinned-sample").first().getByRole("button", { name: "Make a test" }).click();
  await settled(page);
  expect(await axe(page, "[data-testid=samples-panel]")).toEqual([]);
  await expect(samples.getByRole("status")).toHaveText(/Test ".*" added\./);
  // The tests are Edit › Tests (oaf-ui#114).
  await page.getByRole("button", { name: "Back to Edit" }).click();
  await page.getByTestId("edit-root").getByRole("button", { name: /^Tests/ }).click();
  const tests = page.getByTestId("workflow-tests");
  await expect(tests.getByTestId("workflow-test")).toHaveCount(2);
  const made = (await planted(page)).tests.at(-1)!;
  expect(made.node_id).toBe("intake");
  expect(made.assertions).toHaveLength(2);
  await settled(page);
  expect(await axe(page, "[data-testid=workflow-tests]")).toEqual([]);
});

test("test_summary_only_run_offers_no_pin", async ({ page }) => {
  await openWorkflow(page, "Quiet sync");
  await showSteps(page);
  await page.getByRole("button", { name: "Open step intake" }).first().click();
  const samples = page.getByTestId("samples-panel");
  await expect(samples.getByTestId("pin-from-run")).toHaveText("The last run kept only its summary, so nothing can be pinned from it.");
  await expect(samples.getByRole("button", { name: /^Pin/ })).toHaveCount(0);
  // The mapping panel has nothing to pick from either, and says why.
  await page.getByRole("button", { name: "Open connection intake (main) to notify (main)" }).first().click();
  await expect(page.getByTestId("mapping-no-source")).toContainText("The last run kept only its summary");
});

test("publish with failing tests asks for a reason and sends it", async ({ page }) => {
  await openWorkflow(page, "Lead routing");
  await page.getByTestId("edit-root").getByRole("button", { name: /^Tests/ }).click();
  const tests = page.getByTestId("workflow-tests");
  await expect(tests.getByTestId("workflow-test-result")).toHaveText("Failed");
  await makePublishable(page);
  await page.getByTestId("publish-with-tests").getByRole("button", { name: "Publish" }).click();
  // Publish asks first (oaf-ui#155); the failing tests turn the same step into the reason.
  await page.getByTestId("workflow-publish-step").getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByTestId("workflow-publish-step").getByText("The workflow's tests did not pass, so it was not published.")).toBeVisible();
  await page.getByTestId("workflow-publish-step").getByLabel("Why publish with failing tests?").fill("Upstream fix lands tomorrow");
  await page.getByTestId("workflow-publish-step").getByRole("button", { name: "Publish anyway" }).click();
  // The page reads the workflow again: published (oaf-ui#114: the head says Published v1).
  await expect(page.getByTestId("workflow-status")).toHaveText("Published v1");
  expect((await planted(page)).override).toBe("Upstream fix lands tomorrow");
});
