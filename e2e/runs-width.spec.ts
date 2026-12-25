// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The runs pages share one width (runs redesign step 1; LAYOUT.md "Page widths", `wide`): the list, an agent run,
 * a workflow run and a run still being read have the same column edges, so opening a run from its row never
 * moves them; on a very wide screen they stop together at 2240 px, centred. The workflow run's drawing is as wide
 * as the column (no card around it), each step says its state with its time, and the run is headed by what ran
 * with the input's words under it.
 *
 * jsdom draws no layout, so this is measured here, in the browser, against `FakeApi` through the development
 * harness. `?planted_run` plants the agent run `run_1` first, `?workflow_run` the workflow runs after it.
 */
import { expect, test, type Page } from "@playwright/test";
import { failOnShapeRefusals } from "./helpers";

// The harness fake refuses rows and events the API never sends; a test that met one fails (review #284 P2-B).
failOnShapeRefusals(test);

const HARNESS = "/ds-gallery.html";
const SEED = "&planted_run&workflow_run&theme=light";
const CAP = 2240;

type Edges = { left: number; right: number; width: number };

/** The page column's edges in the viewport, without the end padding kept for a panel beside it. */
async function edges(page: Page): Promise<Edges> {
  return page.locator("#main > [data-page]").evaluate((el) => {
    const r = el.getBoundingClientRect();
    const end = parseFloat(getComputedStyle(el).paddingRight);
    return { left: Math.round(r.left), right: Math.round(r.right - end), width: Math.round(r.width - end) };
  });
}

/** The work area (`#main` less its gutter), where the column is centred. */
async function workArea(page: Page): Promise<Edges> {
  return page.locator("#main").evaluate((el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    const left = r.left + parseFloat(s.paddingLeft);
    const right = r.right - parseFloat(s.paddingRight);
    return { left: Math.round(left), right: Math.round(right), width: Math.round(right - left) };
  });
}

async function workflowRunIds(page: Page): Promise<{ past: string }> {
  await page.goto(`${HARNESS}?screens${SEED}&at=${encodeURIComponent("/runs")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  return page.evaluate(() => (window as unknown as { __oafWorkflowRuns: { past: string } }).__oafWorkflowRuns);
}

const open = (page: Page, path: string, extra = "") => page.goto(`${HARNESS}?screens${SEED}${extra}&at=${encodeURIComponent(path)}`);

/** Each runs page in the state the person sees it, measured once it is drawn. */
async function measureAll(page: Page, past: string): Promise<Record<string, Edges>> {
  const out: Record<string, Edges> = {};
  await open(page, "/runs");
  await expect(page.locator("#main [data-run-id]").first()).toBeVisible();
  out.list = await edges(page);

  await open(page, "/runs/run_1");
  await expect(page.getByTestId("run-status")).toBeVisible();
  out.agentRun = await edges(page);

  await open(page, `/runs/${past}`);
  await expect(page.getByTestId("run-canvas")).toBeVisible();
  out.workflowRun = await edges(page);

  // A run still being read: its kind is not known yet, and the column must already be where it will stay.
  await open(page, `/runs/${past}`, `&hold=${encodeURIComponent(`/v1/runs/${past}`)}`);
  await expect(page.getByTestId("run-loading")).toBeAttached();
  out.loading = await edges(page);
  await page.evaluate(() => (window as unknown as { __oafRelease(): void }).__oafRelease());
  await expect(page.getByTestId("run-canvas")).toBeVisible();
  out.loaded = await edges(page);

  await open(page, "/runs/pending", "&pending");
  await expect(page.getByRole("table", { name: "Requests" })).toBeVisible();
  out.pending = await edges(page);
  return out;
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
]) {
  for (const shell of ["expanded", "rail"] as const) {
    test(`the list, an agent run, a workflow run and a run being read share the column's edges at ${viewport.width} px, drawer ${shell}`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.addInitScript((mode) => window.localStorage.setItem("oaf.shell", mode), shell);
      await page.setViewportSize(viewport);
      const { past } = await workflowRunIds(page);
      const seen = await measureAll(page, past);
      const area = await workArea(page);
      // Below the cap every runs page fills the work area: the same edges, whichever page it is.
      for (const [name, e] of Object.entries(seen)) {
        expect(e, `${name} ${JSON.stringify(seen)}`).toEqual(area);
      }
    });
  }
}

test("on a very wide screen the list and the run pages stop together at 2240, centred", async ({ page }) => {
  test.setTimeout(90_000);
  for (const shell of ["expanded", "rail"] as const) {
    await page.addInitScript((mode) => window.localStorage.setItem("oaf.shell", mode), shell);
    await page.setViewportSize({ width: 2560, height: 1440 });
    const { past } = await workflowRunIds(page);
    const seen = await measureAll(page, past);
    const area = await workArea(page);
    const width = Math.min(CAP, area.width);
    for (const [name, e] of Object.entries(seen)) {
      expect(e.width, `${shell} ${name}`).toBe(width);
      // Centred in the work area: the same room on both sides.
      expect(Math.abs(e.left - area.left - (area.right - e.right)), `${shell} ${name} ${JSON.stringify(e)}`).toBeLessThanOrEqual(1);
      expect(e.left, `${shell} ${name}`).toBe(seen.list.left);
    }
  }
});

test("a workflow run's drawing starts at the column's edge, the right panel ends at it, and each step says its state with its time", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { past } = await workflowRunIds(page);
  await open(page, `/runs/${past}`);
  const canvas = page.getByTestId("run-canvas");
  await expect(canvas.locator("[data-node][data-state]")).toHaveCount(6);
  // No card around it: the drawing starts at the column's edge, and the right panel beside it ends at the other.
  const column = await edges(page);
  const box = (await canvas.boundingBox())!;
  const side = (await page.getByTestId("run-side").boundingBox())!;
  expect(Math.abs(box.x - column.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(side.x + side.width - column.right)).toBeLessThanOrEqual(1);
  // "Done · 1.4 s" on every step that ran, as the workflow page's run overlay says it.
  const triage = canvas.locator('[data-node="triage"] [data-testid=run-step]');
  await expect(triage).toHaveText(/^Done · \d+(\.\d)? s$/);
  await expect(canvas.locator('[data-node="reply"] [data-testid=run-step]')).toHaveText("Skipped");
  // The flow still animates towards each step.
  expect(await canvas.locator(".react-flow__edge.oaf-edge-flow").count()).toBeGreaterThan(0);
});

test("a run is headed by what ran, as the list names it, with the input's words in the Input row under it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "/runs/run_1");
  await expect(page.getByTestId("run-status")).toBeVisible();
  const heading = page.getByRole("heading", { level: 1 });
  const name = (await page.getByTestId("run-agent-link").textContent())!.trim();
  await expect(heading).toHaveAccessibleName(`Run: ${name}`);
  const rows = page.getByTestId("run-io-rows");
  await expect(rows.getByTestId("run-io-input-value")).toHaveText(/.+/);
  const [h, x] = [(await heading.boundingBox())!, (await rows.boundingBox())!];
  // Under the heading, from the same start.
  expect(x.y).toBeGreaterThanOrEqual(h.y + h.height - 1);
  expect(Math.abs(x.x - h.x)).toBeLessThanOrEqual(1);
  // The list names the row the same way.
  await open(page, "/runs");
  await expect(page.locator('#main tr[data-run-id="run_1"]')).toContainText(name);
});
