// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The links between a run and what ran (canvas design section 4, oaf-ui#139), in a real browser against
 * `FakeApi`: the run page names its workflow or agent in a second back link and offers "Open on the
 * canvas" / "Show on the diagram"; both navigate; a workflow's Runs tab leads to a run and back again; and
 * on a phone the header's actions take their own row.
 *
 * The `?run=` address is read by the workflow and agent pages (another branch): these checks only follow the
 * address the links write.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
/** What makes a ds Button a secondary or the primary: its classes (button.tsx), not an attribute somebody typed. */
const SECONDARY = /(^|\s)border-border-strong(\s|$)/;
const PRIMARY = /(^|\s)bg-accent(\s|$)/;

async function workflowRun(page: Page, query = "&theme=light") {
  await page.goto(`${HARNESS}?screens&workflow_run&at=${encodeURIComponent("/runs")}`);
  await page.waitForFunction(() => "__oafWorkflowRuns" in window);
  const { past } = await page.evaluate(() => (window as unknown as { __oafWorkflowRuns: Record<string, string> }).__oafWorkflowRuns);
  await page.goto(`${HARNESS}?screens&workflow_run${query}&at=${encodeURIComponent(`/runs/${past}`)}`);
  await expect(page.getByTestId("run-heading")).toBeVisible();
  return past;
}

async function agentRun(page: Page, query = "&theme=light") {
  await page.goto(`${HARNESS}?screens&providers&agent_trace&at=${encodeURIComponent("/runs")}`);
  await page.waitForFunction(() => "__oafTraceRuns" in window);
  const { parent } = await page.evaluate(() => (window as unknown as { __oafTraceRuns: Record<string, string> }).__oafTraceRuns);
  await page.goto(`${HARNESS}?screens&providers&agent_trace${query}&at=${encodeURIComponent(`/runs/${parent}`)}`);
  await expect(page.getByTestId("run-heading")).toBeVisible();
  return parent;
}

/** The address now: the path and its query, as the in-page router writes it. */
const pathOf = (page: Page) => {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}`;
};

test("a workflow run page names its workflow twice and opens it on the canvas", async ({ page }) => {
  const runId = await workflowRun(page);
  const back = page.getByTestId("run-back-definition");
  await expect(back).toHaveAccessibleName("Workflow: Support intake");
  await expect(page.locator("#main").getByRole("link", { name: "Runs", exact: true })).toBeVisible();
  const href = (await back.getAttribute("href"))!;
  expect(href).toMatch(/^\/workflows\/[^/?]+$/);
  // The meta line keeps its own link to the same page.
  await expect(page.getByTestId("run-workflow-link")).toHaveAttribute("href", href);

  const open = page.getByTestId("run-open-diagram");
  await expect(open).toHaveText("Open on the canvas");
  await expect(open).toHaveClass(SECONDARY);
  await expect(open).not.toHaveClass(PRIMARY);
  await expect(open).toHaveAttribute("href", `${href}?tab=runs&run=${runId}`);

  await open.click();
  await expect(page.getByRole("heading", { level: 1, name: "Support intake" })).toBeVisible();
  expect(pathOf(page)).toBe(`${href}?tab=runs&run=${runId}`);
});

test("an agent run page offers the way to the agent's diagram", async ({ page }) => {
  const runId = await agentRun(page);
  const back = page.getByTestId("run-back-definition");
  await expect(back).toHaveAccessibleName("Agent: Triage bot");
  const href = (await back.getAttribute("href"))!;
  expect(href).toMatch(/^\/agents\/[^/?]+$/);

  const show = page.getByTestId("run-open-diagram");
  await expect(show).toHaveText("Show on the diagram");
  await expect(show).toHaveClass(SECONDARY);
  await expect(show).not.toHaveClass(PRIMARY);
  await expect(show).toHaveAttribute("href", `${href}?tab=runs&run=${runId}`);
  // The primary stays the run's own next step.
  await expect(page.getByTestId("run-continue")).toHaveClass(PRIMARY);

  await show.click();
  await expect(page.getByRole("heading", { level: 1, name: "Triage bot" })).toBeVisible();
  expect(pathOf(page)).toBe(`${href}?tab=runs&run=${runId}`);
});

test("a workflow's Runs tab leads to a run, and the run leads back to the workflow", async ({ page }) => {
  const runId = await workflowRun(page);
  const href = (await page.getByTestId("run-back-definition").getAttribute("href"))!;

  await page.getByTestId("run-back-definition").click();
  await expect(page.getByRole("heading", { level: 1, name: "Support intake" })).toBeVisible();
  expect(pathOf(page)).toBe(href);

  await page.getByRole("tab", { name: "Runs" }).click();
  const row = page.getByRole("link", { name: runId });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.getByTestId("run-heading")).toBeVisible();
  expect(pathOf(page)).toBe(`/runs/${runId}`);

  await page.getByTestId("run-back-definition").click();
  await expect(page.getByRole("heading", { level: 1, name: "Support intake" })).toBeVisible();
  expect(pathOf(page)).toBe(href);
});

test("on a phone the header's actions take their own row, from the page's edge", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await agentRun(page);
  const heading = (await page.getByTestId("run-heading").boundingBox())!;
  const actions = page.getByTestId("run-actions");
  const box = (await actions.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(heading.y + heading.height - 1);
  // From the page's own edge (16 px), as the title is: only the way-back row sits beside the Menu button (wave 2 mockup).
  expect(box.x).toBeLessThanOrEqual(24);
  expect(heading.x).toBeLessThanOrEqual(24);
  const crumbs = (await page.getByTestId("run-crumbs").boundingBox())!;
  expect(crumbs.x).toBeGreaterThan(box.x + 24);
  // The secondary action is in More (...), beside the primary (wave 2).
  await expect(page.getByTestId("run-open-diagram")).toBeHidden();
  await expect(page.getByTestId("run-more")).toHaveAccessibleName("More actions: Show on the diagram");
  // Nothing spills past the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("an actions row with nothing in it takes no room on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await agentRun(page);
  const header = page.getByTestId("run-heading").locator("xpath=ancestor::header");
  const actions = page.getByTestId("run-actions");
  const before = (await header.boundingBox())!.height;
  // The same container as a run with nothing to offer (an ended diagnostic run) leaves it: empty.
  await actions.evaluate((el) => el.replaceChildren());
  await expect(actions).toBeHidden();
  expect(await actions.evaluate((el) => getComputedStyle(el).display)).toBe("none");
  expect((await header.boundingBox())!.height).toBeLessThan(before - 40);
});

for (const theme of ["light", "dark"] as const) {
  test(`axe: the run page with its links, ${theme}`, async ({ page }) => {
    await workflowRun(page, `&theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}
