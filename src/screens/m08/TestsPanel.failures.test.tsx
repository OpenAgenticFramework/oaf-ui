// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A failed workflow test says what failed (oaf-ui#174): which check, in the test's row of checks and before each
 * reason, a run that failed before anything was checked in words, and the way to the test's run.
 */
import { screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { LEAD_ROUTING, plantLeadRouting } from "../../api/fake.workflowSamples";
import { renderSignedIn } from "../harness";
import { TestsPanel } from "./TestsPanel";
import type { Workflow } from "./workflows";

vi.setConfig({ testTimeout: 20_000 });

const EXACT = { type: "exact_fields", fields: { "totals.overdue": 3 } };
const CONTAINS = { type: "contains", path: "summary", text: "tickets", case_sensitive: false };

async function panelWith(failures: string[], assertions: unknown[] = [EXACT, CONTAINS]) {
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  const workflow = { ...fake.workflows.row(ids.leads)!, lock: null, problems: [] } as unknown as Workflow;
  const planted = fake.workflowSamples.plantTest(ids.leads, { name: "Counts tickets", input: {}, node_id: null, assertions } as never);
  const result = fake.workflowSamples.plantResult(planted.id, false, failures);
  await renderSignedIn(fake, () => <TestsPanel workflow={workflow} graph={LEAD_ROUTING} canRun canWrite canPublish={false} />);
  const row = (await screen.findByText("Counts tickets", {}, { timeout: 5_000 })).closest("[data-testid=workflow-test]") as HTMLElement;
  return { row, result };
}

test("a failed check is named before its reason and marked among the test's checks, the others as passed", async () => {
  const { row } = await panelWith(["testformat.field_mismatch"]);
  const checks = within(row).getByRole("list", { name: "Assertions of Counts tickets" });
  const [exact, contains] = within(checks).getAllByRole("listitem");
  expect(exact).toHaveTextContent("Exact fields, failed");
  expect(exact).toHaveAttribute("data-mark", "failed");
  expect(contains).toHaveTextContent("Contains, passed");
  const why = within(row).getByRole("list", { name: "Why Counts tickets failed" });
  expect(within(why).getByRole("listitem")).toHaveTextContent("Exact fields: A field does not have the expected value.");
});

test("a failed test links to its run, with the time it ran", async () => {
  const { row, result } = await panelWith(["testformat.text_missing"]);
  expect(within(row).getByRole("link", { name: "See the test run" })).toHaveAttribute("href", `/runs/${result.run_id}`);
  expect(within(row).getByText(/^Ran /)).toBeVisible();
});

test("a test whose run failed says nothing was checked, in words, and marks no check", async () => {
  const { row } = await panelWith(["run.run.failed"]);
  const why = within(row).getByRole("list", { name: "Why Counts tickets failed" });
  expect(within(why).getByRole("listitem")).toHaveTextContent("The test run failed before anything could be checked.");
  expect(row.querySelectorAll("[data-mark]")).toHaveLength(0);
  expect(within(row).getByRole("link", { name: "See the test run" })).toBeVisible();
});

test("two checks of the failed kind: neither is marked, and the reason still names the kind", async () => {
  const { row } = await panelWith(["testformat.text_missing"], [CONTAINS, { ...CONTAINS, text: "overdue" }]);
  expect(row.querySelectorAll('[data-mark="failed"]')).toHaveLength(0);
  const why = within(row).getByRole("list", { name: "Why Counts tickets failed" });
  expect(within(why).getByRole("listitem")).toHaveTextContent("Contains: The output does not contain the expected text.");
});
