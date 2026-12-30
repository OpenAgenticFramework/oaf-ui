// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * An agent's input and output format (OpenAgenticFramework#601), in a real browser against `FakeApi`
 * through the development harness.
 *
 * `?agent_io` plants a draft "Star checker", a published "Stars report" whose input has `org`
 * defaulting to `SemClone`, and one ended run of it that answered with structured data.
 */
import { expect, test, type Page } from "./fixtures";
import { AXE_SWEEP_BUDGET_MS, axe, settled, openSection } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function openAgent(page: Page, name: string) {
  await page.goto(`${HARNESS}?screens&providers&agent_io&theme=light&at=${encodeURIComponent("/agents")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test("a_draft_saves_input_fields_with_a_default_and_a_two_field_structured_output", async ({ page }) => {
  // A dozen edits that each save, then a full axe scan of the page: on a loaded CI host the edits alone took
  // 23 s and the scan ran past the 30 s default (two tries on one PR run). The budget axe scans are given.
  test.setTimeout(AXE_SWEEP_BUDGET_MS);
  await openAgent(page, "Star checker");
  // A draft opens on Edit: the first change takes the lock, and each pause saves.
  await openSection(page, "Configuration");

  const input = page.getByTestId("agent-input");
  await input.getByRole("radio", { name: /Input fields/ }).check();
  await input.getByLabel("Field name").fill("org");
  await input.getByLabel("Default", { exact: true }).fill("SemClone");

  const output = page.getByTestId("agent-output");
  await output.getByRole("radio", { name: /Structured/ }).check();
  await output.getByLabel("Field name").fill("repo");
  await output.getByRole("button", { name: "Add a field" }).click();
  const second = output.getByRole("list", { name: "Output fields" }).getByRole("listitem").nth(1);
  await second.getByLabel("Field name").fill("stars");
  await second.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option", { name: "Whole number" }).click();
  await output.getByRole("button", { name: "Add an example" }).click();
  await output.getByLabel("Example 1: input").fill("SemClone");
  await output.getByLabel("Example 1: expected output").fill('{"repo": "semclone-core", "stars": 120}');

  await settled(page);
  expect(await axe(page)).toEqual([]);

  await expect(page.getByTestId("save-state")).toHaveText("All changes saved", { timeout: 10_000 });
  const agentId = page.url().split("/agents/")[1];
  const saved = (await page.evaluate((id) => (window as unknown as { __oafAgentOf(id: string): Record<string, unknown> }).__oafAgentOf(id), agentId)) as Record<string, unknown>;
  expect(saved.input_schema).toEqual({ type: "object", properties: { org: { type: "string", default: "SemClone" } }, required: ["org"], additionalProperties: false });
  expect(saved.output_schema).toEqual({
    type: "object",
    properties: { repo: { type: "string" }, stars: { type: "integer" } },
    required: ["repo", "stars"],
    additionalProperties: false,
  });
  expect(saved.examples).toEqual([{ input: "SemClone", output: '{"repo": "semclone-core", "stars": 120}' }]);
});

test("the_run_form_starts_from_the_default_and_the_run_input_shows_it", async ({ page }) => {
  await openAgent(page, "Stars report");
  // Run in the panel's head says "Run…" for an agent with an input form; its name says which agent.
  await page.getByRole("button", { name: "Run Stars report", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Run Stars report" });
  await expect(dialog.getByLabel("org (required)")).toHaveValue("SemClone");
  await dialog.getByRole("button", { name: "Start the run" }).click();
  // Decision 20: the dialog closes and the run is a turn in Chat, with what was sent.
  await expect(dialog).toBeHidden();
  const turn = page.getByTestId("form-run-turn");
  await expect(turn).toContainText("org: SemClone");
  await expect(turn.getByTestId("live-run")).toBeVisible();
  const [sent] = await page.evaluate(() => (window as unknown as { __oafRunStarts(): Record<string, unknown>[] }).__oafRunStarts());
  expect(sent).toMatchObject({ input: { org: "SemClone" } });
});

test("a_structured_answer_reads_as_fields_and_a_table", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&providers&agent_io&theme=light&at=${encodeURIComponent("/runs")}`);
  const runId = await page.evaluate(() => (window as unknown as { __oafStructuredRun: string }).__oafStructuredRun);
  // The row's link reads as the run's title; the id is the line under it.
  await page.locator(`a[href="/runs/${runId}"]`).click();
  const answer = page.getByRole("region", { name: "Answer" });
  const table = answer.getByRole("table", { name: "repos" });
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(table.getByRole("cell", { name: "semclone-core" })).toBeVisible();
  await expect(answer.getByText("127", { exact: true })).toBeVisible();
  await settled(page);
  expect(await axe(page)).toEqual([]);
});
