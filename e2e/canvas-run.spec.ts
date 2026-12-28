// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A run on the canvas of its workflow or agent (canvas design note, section 3), in a browser over the
 * gallery's FakeApi:
 * - `/workflows/:id?run=` opens Runs and draws the graph the run ran, each step in its state; the picker
 *   switches runs; "No run" brings back the workflow's own graph.
 * - The Runs tab's "Show on canvas" draws that run and keeps the panel open.
 * - `/agents/:id?run=` marks that run's path on the agent's diagram.
 * - On a phone (390 px) the list view comes first and shows each step's state; a run in the address leaves
 *   the sheet at its peek (Runs chosen, folded), on the workflow page and on the agent page.
 * And axe on the workflow page with a run drawn.
 *
 * `?workflow_run` plants "Support intake" with its runs (`window.__oafWorkflowRuns`); `?agent_trace` plants
 * "Triage bot" with its runs (`window.__oafTraceRuns`).
 */
import { expect, test, type Page } from "./fixtures";
import { axe, settled } from "./helpers";

const FIRST_PAINT_MS = 15_000;
const HARNESS = "/ds-gallery.html";
type WorkflowRuns = { live: string; past: string; summary: string; waiting: string };
const NODES = ["intake", "triage", "urgent", "sign_off", "notify", "reply"];

/** The workflow's id and its planted runs: the list's link names the workflow, the harness the runs. */
async function plantedWorkflow(page: Page): Promise<{ workflowId: string; runs: WorkflowRuns }> {
  await page.goto(`${HARNESS}?screens&workflow_run&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  const href = await page.locator("#main").getByRole("link", { name: "Support intake", exact: true }).getAttribute("href");
  const runs = await page.evaluate(() => (window as unknown as { __oafWorkflowRuns: WorkflowRuns }).__oafWorkflowRuns);
  return { workflowId: href!.split("/").pop()!, runs };
}

async function openWorkflowAt(page: Page, path: string, theme: "light" | "dark" = "dark") {
  await page.goto(`${HARNESS}?screens&workflow_run&theme=${theme}&at=${encodeURIComponent(path)}`);
  await expect(page.getByRole("heading", { level: 1, name: "Support intake" })).toBeVisible({ timeout: FIRST_PAINT_MS });
}

const picker = (page: Page) => page.getByRole("combobox", { name: /^Run on the canvas/ });
const frame = (page: Page, node: string) => page.getByTestId("canvas-run").locator(`[data-node="${node}"][data-state]`);

async function frameStates(page: Page): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  for (const node of NODES) out[node] = await frame(page, node).getAttribute("data-state");
  return out;
}

test("a workflow opened with ?run= draws that run on its canvas; the picker switches runs and No run brings the graph back", async ({ page }) => {
  test.setTimeout(90_000);
  const { workflowId, runs } = await plantedWorkflow(page);
  await openWorkflowAt(page, `/workflows/${workflowId}?run=${runs.past}`);
  await expect(page.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("canvas-run-line")).toHaveAttribute("data-run", runs.past);
  await expect(page.getByTestId("canvas-run").locator("[data-node][data-state]")).toHaveCount(NODES.length, { timeout: FIRST_PAINT_MS });
  await expect.poll(() => frameStates(page)).toEqual({ intake: "done", triage: "done", urgent: "done", sign_off: "done", notify: "done", reply: "skipped" });
  // The run's words and time inside a step, and the run page one click away.
  await expect(frame(page, "intake").getByTestId("run-step")).toContainText(/Done · /);
  await expect(page.getByTestId("canvas-run-line").getByRole("link", { name: "Open the run page" })).toHaveAttribute("href", `/runs/${runs.past}`);
  await expect(picker(page)).toHaveAccessibleName(/Run: Done · /);
  await settled(page);
  expect(await axe(page)).toEqual([]);

  // Another run, by keyboard: the run waiting for a person.
  await picker(page).focus();
  await page.keyboard.press("Enter");
  await page.locator(`[role="option"][data-run="${runs.waiting}"]`).click();
  await expect(page.getByTestId("canvas-run-line")).toHaveAttribute("data-run", runs.waiting);
  await expect(frame(page, "sign_off")).toHaveAttribute("data-state", "waiting_for_person", { timeout: FIRST_PAINT_MS });
  expect(new URL(page.url()).searchParams.get("run")).toBe(runs.waiting);

  // No run: the workflow's graph as it is, no run states.
  await picker(page).click();
  await page.getByRole("option", { name: "No run (design)" }).click();
  await expect(page.getByTestId("canvas-run-line")).toHaveCount(0);
  await expect(picker(page)).toHaveAccessibleName("Run on the canvas Run: none");
  expect(new URL(page.url()).searchParams.get("run")).toBeNull();
});

test("the Runs tab's Show on canvas draws that run and keeps the panel open", async ({ page }) => {
  test.setTimeout(90_000);
  const { workflowId, runs } = await plantedWorkflow(page);
  await openWorkflowAt(page, `/workflows/${workflowId}?tab=runs`);
  const row = page.getByTestId("workflow-runs").locator(`[data-run-id="${runs.summary}"]`);
  await row.getByRole("button", { name: "Show on canvas" }).click();
  await expect(page.getByTestId("canvas-run-line")).toHaveAttribute("data-run", runs.summary);
  await expect(row.getByRole("button", { name: "Show on canvas" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("workflow-runs")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("run")).toBe(runs.summary);
});

test("an agent opened with ?run= marks that run's path on its diagram", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`${HARNESS}?screens&agent_trace&at=${encodeURIComponent("/agents")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Agents" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  const href = await page.locator("#main").getByRole("link", { name: "Triage bot", exact: true }).first().getAttribute("href");
  const traceRuns = await page.evaluate(() => (window as unknown as { __oafTraceRuns: { parent: string; limited: string } }).__oafTraceRuns);
  const agentId = href!.split("/").pop()!;
  await page.goto(`${HARNESS}?screens&agent_trace&theme=dark&at=${encodeURIComponent(`/agents/${agentId}?run=${traceRuns.limited}`)}`);
  await expect(page.getByRole("heading", { level: 1, name: "Triage bot" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(page.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true");
  // The limited run timed out: the edge into the agent is marked failed.
  await expect(page.locator('.oaf-ad__line[data-run="failed"]').first()).toBeAttached({ timeout: FIRST_PAINT_MS });
  const agentPicker = page.getByRole("combobox", { name: /^Run on the diagram/ });
  await expect(agentPicker).toHaveAccessibleName(/Run: Timed out · /);
  // Another run: the one that finished, its path taken.
  await agentPicker.click();
  await page.getByRole("option", { name: /Done/ }).first().click();
  await expect(page.locator('.oaf-ad__line[data-run="failed"]')).toHaveCount(0);
  await expect(page.locator('.oaf-ad__line[data-run="run"]').first()).toBeAttached();
});

for (const theme of ["light", "dark"] as const) {
  test(`axe: a workflow and an agent with a run drawn, ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    const { workflowId, runs } = await plantedWorkflow(page);
    await openWorkflowAt(page, `/workflows/${workflowId}?run=${runs.past}`, theme);
    await expect(page.getByTestId("canvas-run").locator("[data-node][data-state]")).toHaveCount(NODES.length, { timeout: FIRST_PAINT_MS });
    await settled(page);
    expect(await axe(page)).toEqual([]);

    await page.goto(`${HARNESS}?screens&agent_trace&at=${encodeURIComponent("/agents")}`);
    await expect(page.getByRole("heading", { level: 1, name: "Agents" })).toBeVisible({ timeout: FIRST_PAINT_MS });
    const href = await page.locator("#main").getByRole("link", { name: "Triage bot", exact: true }).first().getAttribute("href");
    const traceRuns = await page.evaluate(() => (window as unknown as { __oafTraceRuns: { limited: string } }).__oafTraceRuns);
    await page.goto(`${HARNESS}?screens&agent_trace&theme=${theme}&at=${encodeURIComponent(`/agents/${href!.split("/").pop()}?run=${traceRuns.limited}`)}`);
    await expect(page.locator('.oaf-ad__line[data-run="failed"]').first()).toBeAttached({ timeout: FIRST_PAINT_MS });
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the list view comes first and says each step's state; the picker is first on the island, across it", async ({ page }) => {
    test.setTimeout(90_000);
    const { workflowId, runs } = await plantedWorkflow(page);
    await openWorkflowAt(page, `/workflows/${workflowId}?run=${runs.past}`);
    const list = page.getByTestId("canvas-run-list");
    await expect(list).toBeVisible({ timeout: FIRST_PAINT_MS });
    await expect(list.locator('[data-node="intake"] [data-testid="run-step"]')).toHaveAttribute("data-state", "done");
    await expect(list.locator('[data-node="reply"] [data-testid="run-step"]')).toHaveAttribute("data-state", "skipped");
    await expect(list.locator('[data-node="intake"] [data-testid="run-step"]')).toContainText(/Done · /);
    // The sheet stays at its peek, Runs chosen and folded, so the run is in view.
    await expect(page.getByRole("button", { name: "Open Runs" })).toHaveAttribute("aria-expanded", "false");
    await expect(list.locator('[data-node="intake"]')).toBeInViewport();
    // First on the island, on a row of its own, never past the screen's edge.
    const tools = page.getByRole("group", { name: "Canvas tools" });
    const first = tools.locator(":scope > *").first();
    await expect(first).toHaveAttribute("data-testid", "run-picker");
    const box = (await picker(page).boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    // Across the island (which starts after the Menu ribbon's room): the picker row is as wide as its content box.
    const row = (await first.boundingBox())!;
    const island = (await tools.boundingBox())!;
    expect(row.width).toBeGreaterThanOrEqual(island.width - 24);
  });

  test("an agent opened with ?run= leaves the sheet at its peek, and its list view shows the run", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(`${HARNESS}?screens&agent_trace&at=${encodeURIComponent("/agents")}`);
    await expect(page.getByRole("heading", { level: 1, name: "Agents" })).toBeVisible({ timeout: FIRST_PAINT_MS });
    const href = await page.locator("#main").getByRole("link", { name: "Triage bot", exact: true }).first().getAttribute("href");
    const traceRuns = await page.evaluate(() => (window as unknown as { __oafTraceRuns: { limited: string } }).__oafTraceRuns);
    await page.goto(`${HARNESS}?screens&agent_trace&theme=dark&at=${encodeURIComponent(`/agents/${href!.split("/").pop()}?run=${traceRuns.limited}`)}`);
    await expect(page.getByRole("heading", { level: 1, name: "Triage bot" })).toBeAttached({ timeout: FIRST_PAINT_MS });
    // Runs chosen, folded: the peek offers to open it.
    await expect(page.getByRole("button", { name: "Open Runs" })).toHaveAttribute("aria-expanded", "false");
    // The diagram (first on a phone), then its list view, mark the timed-out run on the agent.
    const diagram = page.getByRole("region", { name: "Agent diagram" });
    await expect(diagram).toHaveAttribute("data-view", "diagram");
    await expect(diagram.locator('[data-node-id="agent"]')).toHaveAttribute("data-run", "failed", { timeout: FIRST_PAINT_MS });
    await page.getByRole("radio", { name: "View as list" }).check({ force: true });
    await expect(diagram).toHaveAttribute("data-view", "list");
    const agentNode = diagram.locator('[data-node-id="agent"]');
    await expect(agentNode).toHaveAttribute("data-run", "failed", { timeout: FIRST_PAINT_MS });
    await expect(agentNode).toBeInViewport();
    // The picker (a design-system part both pages share) fits the phone's width here too.
    const agentPicker = page.getByRole("combobox", { name: /^Run on the diagram/ });
    await expect(agentPicker).toBeVisible();
    const box = (await agentPicker.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  });
});
