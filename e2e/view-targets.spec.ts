// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * 44 px targets in the views that draw their own links and buttons (TOKENS.md "Sizes"), with a fine pointer at
 * 1440x900: each standalone action has a 44x44 hit region, neighbouring regions never overlap, stacked rows are
 * drawn 44 tall, native selects are drawn 44, and the run page's separators take a 24 px band around a 4 px grip.
 */
import { expect, test, type Locator, type Page } from "./fixtures";
import { openSteps, openTimeline } from "./run-page-helpers";

const HARNESS = "/ds-gallery.html";
const FIRST_PAINT_MS = 15_000;

test.use({ viewport: { width: 1440, height: 900 } });

/**
 * Whether the pointer lands on the control at the four corners of its hit region: a box at least 44x44 (at least the
 * drawn box) centred on the control, 2 px inside.
 */
async function cornersLandOn(control: Locator): Promise<boolean[]> {
  await control.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  return control.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const halfW = Math.max(r.width, 44) / 2 - 2;
    const halfH = Math.max(r.height, 44) / 2 - 2;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    return [
      [cx - halfW, cy - halfH],
      [cx + halfW, cy - halfH],
      [cx - halfW, cy + halfH],
      [cx + halfW, cy + halfH],
    ].map(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return !!hit && (hit === el || el.contains(hit));
    });
  });
}

/** Pairs of actions in `scope` whose hit regions (the drawn box, grown to the `::after` of `hit-target`) overlap. */
async function overlaps(scope: Locator): Promise<string[]> {
  return scope.evaluate((root) => {
    const regions = [...root.querySelectorAll<HTMLElement>('button, a[href], [role="tab"], select')]
      .filter((el) => el.getBoundingClientRect().width > 2 && getComputedStyle(el).visibility !== "hidden" && !el.closest(".sr-only"))
      .map((el) => {
        const r = el.getBoundingClientRect();
        const after = getComputedStyle(el, "::after");
        const grows = after.position === "absolute" && el.matches(".hit-target");
        const w = Math.max(r.width, grows ? parseFloat(after.width) : 0);
        const h = Math.max(r.height, grows ? parseFloat(after.height) : 0);
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        return { el, l: cx - w / 2, r: cx + w / 2, t: cy - h / 2, b: cy + h / 2 };
      });
    const found: string[] = [];
    for (let i = 0; i < regions.length; i++)
      for (let j = i + 1; j < regions.length; j++) {
        const a = regions[i];
        const b = regions[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const x = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const y = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (x > 0.5 && y > 0.5) found.push(`${a.el.textContent?.trim()} / ${b.el.textContent?.trim()} (${x.toFixed(1)}x${y.toFixed(1)})`);
      }
    return found;
  });
}

const height = async (el: Locator) => Math.round((await el.boundingBox())!.height);

async function workflowRun(page: Page, step = ""): Promise<void> {
  await page.goto(`${HARNESS}?screens&workflow_run&at=${encodeURIComponent("/runs")}`);
  const ids = (await (await page.waitForFunction(() => (window as unknown as { __oafWorkflowRuns?: { past: string } }).__oafWorkflowRuns)).jsonValue()) as { past: string };
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent(`/runs/${ids.past}${step}`)}`);
  await expect(page.getByTestId("run-io-result-link")).toBeVisible({ timeout: FIRST_PAINT_MS });
}

test("sign in: Forgot your password? has the 44 px region", async ({ page }) => {
  await page.goto(`${HARNESS}?signedout&theme=light&at=/sign-in`);
  const forgot = page.getByRole("link", { name: "Forgot your password?" });
  await expect(forgot).toBeVisible({ timeout: FIRST_PAINT_MS });
  expect(await height(forgot)).toBe(28);
  expect(await cornersLandOn(forgot)).toEqual([true, true, true, true]);
  expect(await overlaps(page.locator("main"))).toEqual([]);
});

test("the shell: drawer entries, the account button and the product link are drawn 44 tall", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&theme=light&at=${encodeURIComponent("/runs")}`);
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav).toBeVisible({ timeout: FIRST_PAINT_MS });
  const entries = nav.getByRole("link");
  expect(await entries.count()).toBeGreaterThan(2);
  for (const entry of await entries.all()) expect(await height(entry)).toBeGreaterThanOrEqual(44);
  expect(await height(page.getByRole("button", { name: /, your account$/ }))).toBeGreaterThanOrEqual(44);
  expect(await height(page.getByRole("link", { name: "OpenAgenticFramework", exact: true }).first())).toBeGreaterThanOrEqual(44);
});

test("the run page: the ways back and the Input and Result links have regions that never overlap", async ({ page }) => {
  await workflowRun(page);
  const header = page.locator("header").filter({ has: page.getByTestId("run-heading") });
  const back = header.getByRole("link", { name: "Runs", exact: true });
  expect(await height(back)).toBe(28);
  expect(await cornersLandOn(back)).toEqual([true, true, true, true]);
  for (const id of ["run-back-definition", "run-io-input-link", "run-io-result-link"]) expect(await cornersLandOn(header.getByTestId(id))).toEqual([true, true, true, true]);
  expect(await overlaps(header)).toEqual([]);
});

test("the run page: its one separator draws a 4 px grip in a 24 px band centred on the gap", async ({ page }) => {
  await workflowRun(page);
  // No bottom panel, so no second handle (C4b).
  await expect(page.getByTestId("run-dock-handle")).toHaveCount(0);
  for (const [id, across] of [["run-side-handle", "width"]] as const) {
    const handle = page.getByTestId(id);
    const box = (await handle.boundingBox())!;
    expect(Math.round(box[across]), id).toBe(24);
    const grip = await handle.evaluate((el, across) => parseFloat(getComputedStyle(el, "::after")[across]), across);
    expect(grip, id).toBe(4);
  }
  // Centred on the 16 px gap: the band's middle is the gap's middle.
  const side = (await page.getByTestId("run-side").boundingBox())!;
  const band = (await page.getByTestId("run-side-handle").boundingBox())!;
  expect(Math.abs(band.x + band.width / 2 - (side.x - 8))).toBeLessThanOrEqual(1);
});

test("a workflow run's step: its links have the 44 px region and never overlap", async ({ page }) => {
  await workflowRun(page, "?step=triage");
  const panel = page.locator('[data-testid=node-run-panel][data-node="triage"]');
  await expect(panel).toBeVisible();
  for (const id of ["node-agent-run", "node-show-log"]) {
    const link = panel.getByTestId(id);
    await expect(link, id).toBeVisible();
    expect(await height(link), id).toBe(28);
    expect(await cornersLandOn(link), id).toEqual([true, true, true, true]);
  }
  expect(await overlaps(panel)).toEqual([]);
});

test("an agent run's log: its step links have the 44 px region and never overlap", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&providers&agent_trace&at=${encodeURIComponent("/runs")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  const ids = await page.evaluate(() => (window as unknown as { __oafTraceRuns: { parent: string } }).__oafTraceRuns);
  await page.goto(`${HARNESS}?screens&providers&agent_trace&theme=light&at=${encodeURIComponent(`/runs/${ids.parent}`)}`);
  await openSteps(page);
  await openTimeline(page);
  const events = page.getByTestId("run-events");
  await expect(events).toBeVisible();
  const steps = events.getByTestId("event-step");
  expect(await steps.count()).toBeGreaterThan(1);
  const first = steps.first();
  expect(await height(first)).toBe(28);
  expect(await cornersLandOn(first)).toEqual([true, true, true, true]);
  expect(await overlaps(events)).toEqual([]);
});

test("the workflow builder: the step panel's native selects are drawn at the 44 px target", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent("/workflows")}`);
  await page.locator("#main").getByRole("link", { name: "Support intake", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Support intake" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  // The step's panel draws its pickers with the shared plain select (`SELECT_CLASS`).
  await page.locator('.react-flow__node[data-id="triage"]').first().click();
  const selects = page.locator(".oaf-panel-content select");
  await expect(selects.first()).toBeVisible();
  for (const select of await selects.all()) if (await select.isVisible()) expect(await height(select)).toBe(44);
});

test("a template's form: the way back to Templates has the 44 px region", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&theme=light&at=${encodeURIComponent("/templates/newsletter")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Newsletter" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  const back = page.locator("#main").getByRole("link", { name: "Templates", exact: true });
  expect(await height(back)).toBe(28);
  expect(await cornersLandOn(back)).toEqual([true, true, true, true]);
  expect(await overlaps(page.locator("#main"))).toEqual([]);
});

test("Home: Needs you rows with no meta line are drawn 44 tall, so their actions' regions do not overlap", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&home_since=long&theme=light&at=%2F`);
  const since = page.getByTestId("home-since");
  await expect(since).toBeVisible({ timeout: FIRST_PAINT_MS });
  // A Needs you item whose run cannot be read and that has no deadline has no meta line: take the lines away.
  await page.evaluate(() => document.querySelectorAll('.home-row[data-kind="needs-you"] .home-row__text p.text-caption').forEach((p) => p.remove()));
  const rows = since.locator('.home-row[data-kind="needs-you"]');
  expect(await rows.count()).toBeGreaterThan(1);
  for (const row of await rows.all()) expect(await height(row)).toBeGreaterThanOrEqual(44);
  expect(await overlaps(since)).toEqual([]);
});
