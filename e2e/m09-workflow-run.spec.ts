// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow run view in a real browser (oaf-ui#26, phase 4 Task 7; exit check E1): a run of a
 * workflow with a webhook trigger, an agent node, a branch, an approval and an output lights up on the
 * canvas and is inspected node by node; a past run opens read-only in the same view; a summary-only run
 * says its data was not kept; every state carries its icon and its words; and axe in both themes.
 *
 * `?workflow_run` plants the runs; their ids are read from `window.__oafWorkflowRuns` (the harness
 * rebuilds the same fake, with the same ids, on every load).
 */
import { expect, test, type Page } from "./fixtures";
import { axe, AXE_SWEEP_BUDGET_MS, inTheme, settled } from "./helpers";
import { openTimeline } from "./run-page-helpers";

const HARNESS = "/ds-gallery.html";
type Ids = { live: string; past: string; summary: string; waiting: string; waitingAction: string; stepWait: string };
const NODES = ["intake", "triage", "urgent", "sign_off", "notify", "reply"];

async function ids(page: Page): Promise<Ids> {
  await page.goto(`${HARNESS}?screens&workflow_run&at=${encodeURIComponent("/runs")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  return page.evaluate(() => (window as unknown as { __oafWorkflowRuns: Ids }).__oafWorkflowRuns);
}

async function openRun(page: Page, runId: string, query = "&theme=light") {
  await page.goto(`${HARNESS}?screens&workflow_run${query}&at=${encodeURIComponent(`/runs/${runId}`)}`);
  await expect(page.getByRole("heading", { name: "Steps", exact: true })).toBeVisible();
  if ((page.viewportSize()?.width ?? 1280) >= 600) await expect(page.getByTestId("run-canvas").locator("[data-node][data-state]")).toHaveCount(NODES.length);
}

const frame = (page: Page, node: string) => page.getByTestId("run-canvas").locator(`[data-node="${node}"][data-state]`);

async function frameStates(page: Page): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  for (const node of NODES) out[node] = await frame(page, node).getAttribute("data-state");
  return out;
}

/** The chosen step's panel, on the right (runs step 2): a region named by its heading, the step's name. */
const panel = (page: Page, node: string) => page.locator(`[data-testid="node-run-panel"][data-node="${node}"]`);

test("test_exit_check_run_lights_up_and_each_node_opens", async ({ page }) => {
  test.setTimeout(60_000);
  const { live } = await ids(page);
  await openRun(page, live);
  // It moves on screen, one poll at a time, to the end: every node done but the branch not taken.
  await expect(frame(page, "intake")).toHaveAttribute("data-state", /running|done/, { timeout: 15_000 });
  await expect(frame(page, "notify")).toHaveAttribute("data-state", "done", { timeout: 30_000 });
  // Read as one, until the poll that ends the run has drawn every step.
  await expect.poll(() => frameStates(page)).toEqual({ intake: "done", triage: "done", urgent: "done", sign_off: "done", notify: "done", reply: "skipped" });
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded");

  // Each node opens from the canvas itself, by a click on it.
  for (const node of NODES) {
    await frame(page, node).click();
    await expect(panel(page, node)).toBeVisible();
  }
  await frame(page, "triage").click();
  const triage = panel(page, "triage");
  // No tokens on a step's events (review #285 P2-B), and this item names no agent run.
  await expect(triage.getByTestId("node-tokens")).toHaveText("Not reported");
  await expect(triage.getByTestId("node-retries")).toHaveText("1");
  await expect(triage.getByTestId("node-attempt")).toHaveCount(2);
  await expect(triage.getByTestId("node-attempt").first()).toContainText("The step took longer than its time limit.");
  // The last attempt's output, in the one Input | Output box, which opens on Output.
  await expect(triage.getByRole("tab", { name: "Output" })).toHaveAttribute("aria-selected", "true");
  await expect(triage.getByTestId("io-output")).toContainText('"priority": "high"');
  // Its log lines are in the right panel's Logs tab, the one place for logs: "Show only these" opens it, filtered.
  await triage.getByTestId("node-show-log").click();
  await expect(page.getByRole("tab", { name: /^Logs/ })).toHaveAttribute("aria-selected", "true");
  const log = page.getByTestId("workflow-timeline");
  await expect(log).toContainText("Asking the model to sort the ticket");
  await expect(page.getByTestId("logs-only")).toHaveAttribute("aria-pressed", "true");

  // And from the list view, by keyboard.
  await page.getByRole("button", { name: "List", exact: true }).click();
  const open = page.getByRole("region", { name: /^Outline of/ }).getByRole("button", { name: "Open step notify" });
  await open.focus();
  await page.keyboard.press("Enter");
  await expect(panel(page, "notify")).toBeVisible();
});

test("a node waiting for a person links to its pending action", async ({ page }) => {
  const { waiting, waitingAction } = await ids(page);
  await openRun(page, waiting);
  await expect(frame(page, "sign_off")).toHaveAttribute("data-state", "waiting_for_person");
  await frame(page, "sign_off").click();
  await panel(page, "sign_off").getByTestId("node-pending-action").click();
  await expect(page).toHaveURL(new RegExp(`/runs/pending/${waitingAction}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Approve the urgent ticket" })).toBeVisible();
});

test("test_past_run_opens_read_only_identically", async ({ page }) => {
  const { past } = await ids(page);
  await openRun(page, past);
  expect(await frameStates(page)).toEqual({ intake: "done", triage: "done", urgent: "done", sign_off: "done", notify: "done", reply: "skipped" });
  // Read-only: nothing to cancel, nothing to drag or connect.
  await expect(page.getByRole("button", { name: /Cancel/ })).toHaveCount(0);
  await expect(page.getByTestId("run-canvas").locator(".oaf-canvas")).toHaveAttribute("data-mode", "run");
  await expect(page.getByTestId("run-canvas").locator(".react-flow__node.draggable")).toHaveCount(0);
  // A drag pans the view at most; the node keeps its place in the graph.
  const node = page.getByTestId("run-canvas").locator('.react-flow__node[data-id="triage"]');
  const before = await node.getAttribute("style");
  await frame(page, "triage").dragTo(page.getByTestId("run-canvas"), { targetPosition: { x: 20, y: 20 } });
  expect(await node.getAttribute("style")).toEqual(before);
  await frame(page, "triage").click();
  // Its tokens are its one agent run's (review #285 P2-C), and that run reported none.
  await expect(panel(page, "triage").getByTestId("node-tokens")).toHaveText("Not reported");
});

test("test_summary_only_run_says_data_not_kept", async ({ page }) => {
  const { summary } = await ids(page);
  await openRun(page, summary);
  await frame(page, "triage").click();
  const triage = panel(page, "triage");
  await expect(triage.getByTestId("node-data-not-kept")).toContainText("Data not kept");
  await expect(triage.getByTestId("node-attempt")).toHaveCount(2);
  // The box says it on either tab, and shows no data.
  await expect(triage.getByTestId("io-output")).toContainText("not kept");
  await expect(triage.getByTestId("io-output").locator("pre")).toHaveCount(0);
});

test("test_state_shown_with_icon_and_label_not_colour_alone[run]", async ({ page }) => {
  const { waiting } = await ids(page);
  await openRun(page, waiting);
  await expect(frame(page, "sign_off")).toHaveAttribute("data-state", "waiting_for_person");
  // The run's words, with the step's time where it has one (as the workflow page's run overlay says them).
  const words: Record<string, RegExp> = { done: /^Done · \d+(\.\d)? s$/, skipped: /^Skipped$/, waiting: /^Waiting$/, waiting_for_person: /^Needs you$/ };
  for (const [node, state] of Object.entries(await frameStates(page))) {
    const badge = frame(page, node).locator(`span[data-state="${state}"]`);
    await expect(badge, node).toHaveCount(1);
    await expect(badge, node).toHaveText(words[state!]);
    await expect(badge.locator("svg[data-icon]"), node).toHaveCount(1);
  }
});

test("running nodes do not animate under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { live } = await ids(page);
  await openRun(page, live);
  const icon = page.locator('[data-state="running"] svg[data-icon]').first();
  await expect(icon).toBeVisible({ timeout: 15_000 });
  // Web-first: a step is running only until the next poll, so a one-off read can wait on one that has finished.
  await expect(icon).toHaveCSS("animation-name", "none");
});

for (const theme of ["light", "dark"] as const) {
  test(`test_workflow_run_view_passes_axe (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await page.emulateMedia({ colorScheme: theme });
    const { waiting, summary } = await ids(page);
    for (const runId of [waiting, summary]) {
      await openRun(page, runId, `&theme=${theme}`);
      await inTheme(page, theme);
      await frame(page, "triage").click();
      await expect(panel(page, "triage")).toBeVisible();
      await settled(page);
      expect(await axe(page)).toEqual([]);
    }
  });
}

test("a workflow run waiting for its agent step reads Working, not Needs you (oaf-ui#142, A2)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { stepWait, waiting } = await ids(page);
  await openRun(page, stepWait);
  const status = page.getByTestId("run-status");
  await expect(status).toHaveAttribute("data-waiting-on", "step");
  await expect(status).toContainText("Working");
  await expect(status).not.toContainText("Needs you");
  // The one at its approval still needs a person.
  await openRun(page, waiting);
  await expect(page.getByTestId("run-status")).toContainText("Needs you");
  // And the runs list says the same, row by row.
  await page.goto(`${HARNESS}?screens&workflow_run&theme=light&at=${encodeURIComponent("/runs")}`);
  const row = page.locator(`tr[data-run-id="${stepWait}"]`);
  await expect(row.locator("[data-waiting-on]")).toHaveAttribute("data-waiting-on", "step");
  await expect(row).toContainText("Working");
});

test("the log names each wait by what it waits for: Needs you only for a person (runs step 2i)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { stepWait, waiting } = await ids(page);
  // Waiting while its agent step's run works: the header says Working, and so does the log.
  await openRun(page, stepWait);
  await expect(page.getByTestId("run-status")).toContainText("Working");
  let log = await openTimeline(page);
  await expect(log.getByTestId("event-words").last()).toHaveText("Waiting for the run it started");
  await expect(log).not.toContainText("Needs you");
  // At its approval: the agent run waits before it read as theirs, and only the approval reads Needs you.
  await openRun(page, waiting);
  await expect(page.getByTestId("run-status")).toContainText("Needs you");
  log = await openTimeline(page);
  const words = log.getByTestId("event-words");
  await expect(words.last()).toHaveText("Needs you");
  await expect(words.filter({ hasText: /^Needs you$/ })).toHaveCount(1);
  expect(await words.filter({ hasText: /^Waiting for the run it started$/ }).count()).toBeGreaterThanOrEqual(1);
});

test("a step's wait row says what the step waits for: a person at the approval, another run at the agent step (runs step 2j)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { waiting } = await ids(page);
  await openRun(page, waiting);
  const log = await openTimeline(page);
  const rows = log.getByRole("listitem");
  // The approval step parks for a person, then the run waits: "Waiting for a person · sign_off", then "Needs you".
  await expect(rows.last().getByTestId("event-words")).toHaveText("Needs you");
  const approval = rows.nth((await rows.count()) - 2);
  await expect(approval.getByTestId("event-words")).toHaveText("Waiting for a person");
  await expect(approval.getByRole("button", { name: "Open step sign_off" })).toBeVisible();
  // The agent step's waits keep their words, with their step.
  const agent = rows.filter({ has: page.getByTestId("event-words").filter({ hasText: /^Waiting for another run$/ }) });
  expect(await agent.count()).toBeGreaterThanOrEqual(1);
  for (const row of await agent.all()) await expect(row.getByRole("button", { name: "Open step triage" })).toBeVisible();
  await expect(log.getByTestId("event-words").filter({ hasText: /^Waiting$/ })).toHaveCount(0);
});

test("the run's drawing fills the main pane beside the right panel, and its steps stay readable (oaf-ui#142, A10)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { past } = await ids(page);
  await openRun(page, past);
  const canvas = page.getByTestId("run-canvas");
  const main = (await page.getByTestId("run-workbench").locator('[data-pane="main"]').boundingBox())!;
  const side = (await page.getByTestId("run-side").boundingBox())!;
  const box = (await canvas.boundingBox())!;
  // The drawing takes the main pane's width, and the right panel (the run summary) sits beside it, not under it.
  expect(box.width).toBeGreaterThan(main.width * 0.9);
  expect(side.x).toBeGreaterThanOrEqual(box.x + box.width - 1);
  // Fitted no smaller than 0.6: a 224 px step is at least ~134 px wide on screen.
  const step = await frame(page, "triage").boundingBox();
  expect(step!.width).toBeGreaterThanOrEqual(130);
  // Opening a step brings its panel beside the drawing.
  await frame(page, "triage").click();
  await expect(panel(page, "triage")).toBeVisible();
});

test("the run's steps are drawn at a readable size, in bands that use the stage's height (oaf-ui#145, A10)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { past } = await ids(page);
  // At 1440 a 224 px step is drawn at 0.9 or more (its name 12.6 px or more), never shrunk to fit one row.
  // A phone's stage holds one step a row and stops at 720 px tall: there the floor stays 0.6.
  for (const [width, height, zoom] of [[1440, 900, 0.9], [390, 844, 0.6]]) {
    await page.setViewportSize({ width, height });
    await openRun(page, past);
    // Every width opens on the drawing (wave 2 M2): a phone's is stacked, one step a band.
    await expect(page.getByRole("button", { name: "Drawing", exact: true })).toHaveAttribute("aria-pressed", "true");
    for (const node of NODES) expect((await frame(page, node).boundingBox())!.width, `${node} at ${width}`).toBeGreaterThanOrEqual(zoom * 224 - 1);
    // And every step is on the stage, none panned out of it, and the drawing stays inside the Steps card.
    const stage = (await page.getByTestId("run-canvas").boundingBox())!;
    const drawing = (await page.getByTestId("run-canvas").locator("section").first().boundingBox())!;
    expect(drawing.y + drawing.height, `drawing inside its stage at ${width}`).toBeLessThanOrEqual(stage.y + stage.height + 1);
    for (const node of NODES) {
      const box = (await frame(page, node).boundingBox())!;
      expect(box.x >= stage.x && box.x + box.width <= stage.x + stage.width, `${node} inside at ${width}`).toBe(true);
    }
    // The edges are the graph's own and still say which way the data goes: every one moves along its line.
    const edges = page.getByTestId("run-canvas").locator(".react-flow__edge");
    expect(await edges.count()).toBeGreaterThan(0);
    await expect(page.getByTestId("run-canvas").locator(".react-flow__edge:not(.oaf-edge-flow)")).toHaveCount(0);
    // And ends in an arrowhead, which keeps the direction where motion is reduced.
    await expect(edges.first().locator("path.react-flow__edge-path")).toHaveAttribute("marker-end", /arrowclosed/);
  }
});

test("a running step stays at full strength: only its ring pulses (oaf-ui#142, A11)", async ({ page }) => {
  const { live } = await ids(page);
  await openRun(page, live);
  const running = page.getByTestId("run-canvas").locator('[data-node][data-state="running"]').first();
  await expect(running).toBeVisible({ timeout: 15_000 });
  await expect(running.getByTestId("running-halo")).toHaveCount(1);
  // Sampled over the pulse, as it is at each moment (a retrying assertion would pass on the pulse's full-strength
  // frame). Every step running then is read, never one that has to be waited for: a step runs only until a poll.
  const runningOpacities = () =>
    page.getByTestId("run-canvas").locator('[data-node][data-state="running"]').evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity));
  for (let i = 0; i < 2; i += 1) {
    expect((await runningOpacities()).filter((o) => o !== "1")).toEqual([]);
    await page.waitForTimeout(250);
  }
});

test("a cancelled run whose for-each step finished its items is still: no edge flows, the step says Done (review #304)", async ({ page }) => {
  const { cancelledItems } = (await ids(page)) as Ids & { cancelledItems: string };
  await openRun(page, cancelledItems);
  await page.mouse.move(0, 0);
  await expect(frame(page, "triage")).toHaveAttribute("data-state", "done");
  const canvas = page.getByTestId("run-canvas");
  await expect(canvas.locator(".react-flow__edge.oaf-edge-running")).toHaveCount(0);
  const moving = await canvas.locator(".react-flow__edge-path").evaluateAll((paths) => paths.filter((p) => getComputedStyle(p).animationName !== "none").length);
  expect(moving).toBe(0);
});
