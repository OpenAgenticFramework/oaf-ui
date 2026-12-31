// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run page's first screen (wave 2 run-1, run-6, run-8, C4b; LAYOUT.md "The run page's workbench"), in a real
 * browser: a failed four-step run at 1440 x 900 shows its failure on one line, the workbench high on the page and
 * every step of the diagram; the right panel holds Summary, Timeline and Logs as tabs, with no bottom panel; F6 goes
 * header, Steps, right panel; on a phone the panes stack and the first step is in the first screen.
 */
import { expect, test, type Locator, type Page } from "./fixtures";
import { axe, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const NODES = ["manual", "published", "approval", "write_file"];

async function failedRun(page: Page, theme: "light" | "dark" = "light", query = "") {
  await page.goto(`${HARNESS}?screens&failed_run&at=${encodeURIComponent("/runs")}`);
  const id = (await (await page.waitForFunction(() => (window as unknown as { __oafFailedRun?: string }).__oafFailedRun)).jsonValue()) as string;
  await page.goto(`${HARNESS}?screens&failed_run&theme=${theme}&at=${encodeURIComponent(`/runs/${id}${query}`)}`);
  await expect(page.getByTestId("run-failure")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.react-flow__node[data-id="write_file"]')).toBeVisible({ timeout: 15_000 });
}

type Box = { x: number; y: number; width: number; height: number };

/**
 * The box of a node or pane once it is laid out. WebKit can show a canvas node before it has a box, so boundingBox()
 * returns null (issue #407): wait until the locator is visible, then poll until boundingBox() returns a box.
 */
async function laidOutBox(locator: Locator): Promise<Box> {
  await expect(locator).toBeVisible();
  let box = await locator.boundingBox();
  await expect
    .poll(async () => {
      box = await locator.boundingBox();
      return box;
    })
    .not.toBeNull();
  return box!;
}

test("at 1440 x 900 the failure is one line, the workbench starts high and every step is in view", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await failedRun(page);
  const failure = (await page.getByTestId("run-failure").boundingBox())!;
  // One line: the 44 px controls and their padding, not the 153 px banner it was.
  expect(failure.height).toBeLessThanOrEqual(64);
  await expect(page.getByTestId("run-failure").getByRole("button", { name: "Details" })).toHaveAttribute("aria-expanded", "false");
  const bench = (await page.getByTestId("run-workbench").boundingBox())!;
  expect(bench.y).toBeLessThanOrEqual(230);
  // The first screen is the whole page: nothing to scroll at 1440 x 900.
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(900);
  for (const node of NODES) {
    const box = (await page.locator(`.react-flow__node[data-id="${node}"]`).boundingBox())!;
    expect(box.y + box.height, `${node} in the first screen`).toBeLessThanOrEqual(900);
  }
  // No bottom panel; the right panel's tabs, on Summary after a failure (the user's answer Q1).
  await expect(page.getByTestId("run-dock")).toHaveCount(0);
  const tabs = page.getByRole("tablist", { name: "This run" }).getByRole("tab");
  await expect(tabs).toHaveText(["Summary", "Timeline", /^Logs\s*\d+$/]);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  // run-6: the panel's instruction at the interface's size, not a 12 px caption.
  const hint = page.getByTestId("run-summary").getByText(/^Nothing selected/);
  expect(await hint.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
  // run-8: one Back arrow, then the path.
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs.getByRole("link")).toHaveText(["Runs", /Lead triage flow/]);
  await expect(page.getByTestId("run-back-definition")).toHaveAccessibleName("Workflow: Lead triage flow");
});

test("Details opens the failure's technical layer under the line", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await failedRun(page);
  const failure = page.getByTestId("run-failure");
  const details = failure.getByRole("button", { name: "Details" });
  await details.click();
  await expect(details).toHaveAttribute("aria-expanded", "true");
  await expect(failure.getByTestId("banner-technical")).toBeVisible();
  await expect(failure.getByTestId("banner-technical")).toContainText(/reference\s+run_/);
});

test("Timeline and Logs are tabs with their tools; a chosen step opens in the same panel and Back returns to its tab", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await failedRun(page);
  await page.getByRole("tab", { name: "Timeline" }).click();
  const timeline = page.getByTestId("run-panel-timeline");
  await expect(timeline.getByTestId("timeline-only")).toBeDisabled();
  await expect(timeline.getByTestId("timeline-download")).toBeVisible();
  await timeline.locator('[data-testid="timeline-row"][data-node="published"]').click();
  const panel = page.locator('[data-testid=node-run-panel][data-node="published"]');
  await expect(panel.getByRole("heading", { level: 2, name: "published" })).toBeFocused();
  await expect(panel.getByRole("tab", { name: "Step" })).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByTestId("step-place")).toContainText("Step 2 of 4");
  // Never a modal (decision 20), and the step stays marked on the diagram.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator('.react-flow__node[data-id="published"]')).toHaveAttribute("aria-current", "true");
  await page.getByRole("tab", { name: /^Logs/ }).click();
  await expect(page.getByTestId("run-panel-logs").getByTestId("logs-wrap")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tab", { name: "Timeline" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-testid="timeline-row"][data-node="published"]')).toBeFocused();
});

for (const from of ["timeline", "logs"] as const) {
  test(`a step chosen from the ${from} tab: Tab from Next reaches the Step tab and the step stays shown`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await failedRun(page);
    await page.getByTestId(`run-tab-${from}`).click();
    const rows = page.getByTestId(`run-panel-${from}`).locator(from === "timeline" ? '[data-testid="timeline-row"][data-node="published"]' : 'button[aria-label="Open step published"]');
    await rows.first().click();
    const panel = page.locator('[data-testid=node-run-panel][data-node="published"]');
    await expect(panel.getByRole("heading", { level: 2, name: "published" })).toBeFocused();
    await panel.getByTestId("step-next").focus();
    await page.keyboard.press("Tab");
    // WCAG 2.4.3: the next stop is the selected tab (Step), never the tab the step was chosen from.
    await expect(panel.getByRole("tab", { name: "Step" })).toBeFocused();
    await expect(panel.getByRole("tab", { name: "Step" })).toHaveAttribute("aria-selected", "true");
    await expect(panel.getByTestId("run-panel-summary")).toBeVisible();
  });
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`at 200 % text (${size.width} px) the panel's tabs do not overlap and a chosen step's head fits its panel`, async ({ page }) => {
    await page.setViewportSize(size);
    await failedRun(page);
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    await page.getByTestId("run-tab-timeline").click();
    await page.locator('[data-testid="timeline-row"][data-node="published"]').click();
    const panel = page.locator('[data-testid=node-run-panel][data-node="published"]');
    await expect(panel.getByRole("heading", { level: 2, name: "published" })).toBeVisible();
    // Each tab holds its own words: none narrower than its label, none over its neighbour.
    // Every segment in the panel's tab list (the Input | Output switch is checked below).
    const tabs = await panel.locator(".oaf-segmented__item").evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        // The words' own box (a Range), not scrollWidth: the 44 px hit region (::after) reaches past the segment on purpose.
        const range = document.createRange();
        range.selectNodeContents(el);
        const words = range.getBoundingClientRect();
        return { name: el.textContent, left: r.left, right: r.right, top: r.top, bottom: r.bottom, fits: words.left >= r.left - 1 && words.right <= r.right + 1 };
      }),
    );
    for (const tab of tabs) expect(tab, `${tab.name} holds its label`).toMatchObject({ fits: true });
    for (let i = 1; i < tabs.length; i++) {
      const [a, b] = [tabs[i - 1], tabs[i]];
      const apart = b.left >= a.right - 1 || b.top >= a.bottom - 1;
      expect(apart, `${a.name} and ${b.name} do not overlap`).toBe(true);
    }
    // The step's Input | Output box holds its switch and Copy (its header wraps): the box clips what overflows, so
    // the panel's scrollWidth alone cannot see it (review 312b P2-2).
    const io = panel.getByTestId("io-box");
    const ioTabs = io.locator(".oaf-iotab");
    expect(await ioTabs.count()).toBe(2);
    const ioParts = [ioTabs.first(), ioTabs.last(), io.getByTestId("io-copy")];
    const ioBox = (await io.boundingBox())!;
    for (const part of ioParts) {
      const b = (await part.boundingBox())!;
      const name = await part.textContent();
      expect(b.x, `${name} starts inside the box`).toBeGreaterThanOrEqual(ioBox.x - 1);
      expect(b.x + b.width, `${name} ends inside the box`).toBeLessThanOrEqual(ioBox.x + ioBox.width + 1);
    }
    // Pressable where the panel scrolls with the page (below 960 px). At 1440 x 900 the panel's head and stacked tabs
    // leave its scroller no height at 200 %, a separate defect named in the follow-up PR, not this box's.
    if (size.width < 960) {
      // On Input, which this step has, Copy is enabled (a disabled button takes no press).
      await io.getByRole("tab", { name: "Input" }).click();
      await expect(io.getByTestId("io-copy")).toBeEnabled();
      for (const part of ioParts) {
        await part.scrollIntoViewIfNeeded();
        const name = await part.textContent();
        const hit = await part.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return at !== null && el.contains(at);
        });
        expect(hit, `${name} is pressable at its centre`).toBe(true);
      }
    }
    // No sideways scroll in the panel, and the head's controls and words are inside it.
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const box = (await panel.boundingBox())!;
    for (const part of [panel.getByTestId("step-next"), panel.getByTestId("step-place")]) {
      const b = (await part.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 1);
    }
  });
}

test("F6 moves from the header to Steps to the right panel, and around", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await failedRun(page);
  await page.getByTestId("run-heading").focus();
  await page.keyboard.press("F6");
  await expect(page.getByRole("heading", { level: 2, name: "Steps" })).toBeFocused();
  await page.keyboard.press("F6");
  await expect(page.getByRole("heading", { level: 2, name: "This run" })).toBeFocused();
  await page.keyboard.press("F6");
  await expect(page.getByTestId("run-heading")).toBeFocused();
  await page.keyboard.press("Shift+F6");
  await expect(page.getByRole("heading", { level: 2, name: "This run" })).toBeFocused();
});

test("on a phone the panes stack, the drawing opens stacked and the first step is in the first screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await failedRun(page);
  await expect(page.getByRole("button", { name: "Drawing", exact: true })).toHaveAttribute("aria-pressed", "true");
  const first = await laidOutBox(page.locator('.react-flow__node[data-id="manual"]'));
  expect(first.y + first.height).toBeLessThanOrEqual(844);
  // The failed step too, as the approved mockup draws it (intent: "all in the first screen").
  const failed = await laidOutBox(page.locator('.react-flow__node[data-id="published"]'));
  expect(failed.y + failed.height, "the failed step in the first screen").toBeLessThanOrEqual(844);
  // The header starts at the page's edge under the Menu button's row, and the Legend sits in the pane's head, over no step.
  const title = await laidOutBox(page.getByTestId("run-heading"));
  expect(title.x).toBeLessThanOrEqual(24);
  const legend = await laidOutBox(page.getByTestId("run-legend-slot").locator("..").getByRole("button", { name: "Legend" }));
  for (const node of NODES) {
    const box = await laidOutBox(page.locator(`.react-flow__node[data-id="${node}"]`));
    const over = legend.x < box.x + box.width && box.x < legend.x + legend.width && legend.y < box.y + box.height && box.y < legend.y + legend.height;
    expect(over, `Legend over ${node}`).toBe(false);
  }
  // The zoom tools (the single-pointer way to zoom, WCAG 2.5.1) sit beside the steps, over none of them.
  const zoom = await laidOutBox(page.locator(".react-flow__controls"));
  for (const node of NODES) {
    const box = await laidOutBox(page.locator(`.react-flow__node[data-id="${node}"]`));
    const over = zoom.x < box.x + box.width && box.x < zoom.x + zoom.width && zoom.y < box.y + box.height && box.y < zoom.y + zoom.height;
    expect(over, `zoom tools over ${node}`).toBe(false);
  }
  // Stacked: each step below the one before.
  const second = await laidOutBox(page.locator('.react-flow__node[data-id="published"]'));
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height - 1);
  // The right panel under the diagram, with the same tabs.
  const main = await laidOutBox(page.getByTestId("run-workbench").locator('[data-pane="main"]'));
  const side = await laidOutBox(page.getByTestId("run-side"));
  expect(side.y).toBeGreaterThanOrEqual(main.y + main.height - 1);
  await expect(page.getByRole("tablist", { name: "This run" }).getByRole("tab")).toHaveCount(3);
  // Open on the canvas is in More (...).
  await expect(page.getByTestId("run-open-diagram")).toBeHidden();
  await page.getByTestId("run-more").click();
  await expect(page.getByRole("menuitem", { name: "Open on the canvas" })).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`axe: the failed run's first screen, a chosen step and the Logs tab, ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await failedRun(page, theme);
    await settled(page);
    expect(await axe(page)).toEqual([]);
    await page.getByTestId("run-failure").getByRole("button", { name: "Details" }).click();
    await page.locator('.react-flow__node[data-id="published"]').click();
    await expect(page.getByTestId("node-run-panel")).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
    await page.getByRole("tab", { name: /^Logs/ }).click();
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}
