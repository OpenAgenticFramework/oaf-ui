// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow builder (Phase 4 Task 8c, oaf-ui#28; the workflow page's canvas with one panel, Assistant ·
 * Edit · Steps · History, oaf-ui#120) in a real browser, against `FakeApi` through the development harness. The fake's assistant builds a workflow from the first message
 * (create, then one draft write per step and per connection), asks for a test run through a pending
 * action, and after that approval asks for publish the same way. `window.__oafAssistantCalls()` is
 * every API call its run made, which is what the Steps tab is held to. With `SHOTS_DIR` set, the views are
 * also saved there.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled } from "./helpers";

const SHOTS = process.env.SHOTS_DIR;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

const HARNESS = "/ds-gallery.html";
const SENTENCE = "Answer open support tickets that arrive on a webhook.";

async function visit(page: Page, query = "theme=light", at = "/workflows/build") {
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&workflow_builder&${query}&at=${encodeURIComponent(at)}`);
  await expect(page.locator("#main")).toBeVisible();
}

type Box = NonNullable<Awaited<ReturnType<Locator["boundingBox"]>>>;

const main = (page: Page) => page.locator("#main");
/** The builder's one right panel (a bottom sheet on a phone), and its parts. */
const panel = (page: Page) => page.getByRole("region", { name: "Builder panel" });
const chat = (page: Page) => panel(page).getByRole("region", { name: "Conversation with the assistant" }).first();
const tab = (page: Page, name: "Assistant" | "Edit" | "Steps" | "History") => panel(page).getByRole("tab", { name, exact: true });
const view = (page: Page, name: "Assistant" | "Edit" | "Steps" | "History") => panel(page).getByRole("tabpanel", { name });
const canvas = (page: Page) => page.getByTestId("builder-canvas").locator(".oaf-canvas");
const calls = (page: Page) => page.evaluate(() => (window as unknown as { __oafAssistantCalls(): { tool: string; operation: string; path: string }[] }).__oafAssistantCalls());
/**
 * Every call the log accounts for, in order: a line of consecutive repeated calls stands for each.
 * Held to the **paths** the run called, because no event on its stream names the operation (oaf-ui#57).
 */
const shownPaths = (lines: Locator) => lines.evaluateAll((els) => els.flatMap((el) => ((el as HTMLElement).dataset.paths ?? "").split(" ").filter(Boolean)));

/** Describes the workflow in one sentence and waits for the builder's canvas and the assistant's request. */
async function build(page: Page) {
  await main(page).getByLabel("Describe the workflow in one sentence").fill(SENTENCE);
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(page.getByTestId("builder-canvas")).toBeVisible();
  await expect(panel(page).getByTestId("approval-card")).toBeVisible({ timeout: 15_000 });
}

/** Answers a request: one click on the card, and no dialog after it (decision 8). */
async function approve(page: Page, card: Locator) {
  const id = await card.getAttribute("data-action");
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // That card goes; the next request (publish, after the test) may take its place.
  await expect(page.locator(`[data-action="${id}"]`)).toHaveCount(0);
}

/** Says no to a request, the same way. */
async function reject(page: Page, card: Locator) {
  const id = await card.getAttribute("data-action");
  await card.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(`[data-action="${id}"]`)).toHaveCount(0);
}

/**
 * Where the nodes are once the canvas has stopped placing them: every one is drawn, and two reads in
 * a row agree. A single read can fall while the builder redraws the canvas, when a node has no box at
 * all. This waits for *a* place, never for the right one: what is asserted of it is read once.
 */
async function placed(nodes: Locator[]): Promise<Box[]> {
  let last: string | null = null;
  let boxes: Box[] = [];
  await expect
    .poll(async () => {
      const read = await Promise.all(nodes.map((n) => n.boundingBox()));
      if (read.some((b) => b === null)) last = null;
      else {
        const now = JSON.stringify(read);
        if (now === last) {
          boxes = read as Box[];
          return true;
        }
        last = now;
      }
      return false;
    }, { message: "every node drawn, and where it was a moment ago", intervals: [100] })
    .toBe(true);
  return boxes;
}

test("test_every_log_line_maps_to_one_api_call[workflow]", async ({ page }) => {
  await visit(page);
  await build(page);
  // The log is the panel's Steps tab; the last-step line opens it, its heading focused.
  await panel(page).getByTestId("builder-last-step").click();
  await expect(tab(page, "Steps")).toHaveAttribute("aria-selected", "true");
  await expect(view(page, "Steps").getByRole("heading", { name: "What the assistant did" })).toBeFocused();
  const lines = view(page, "Steps").getByTestId("builder-log-line");
  // The log catches up with the run's stream; then it is the calls, one to one, in order.
  await expect.poll(async () => (await shownPaths(lines)).length === (await calls(page)).length && (await lines.count()) > 0).toBe(true);
  expect(await shownPaths(lines)).toEqual((await calls(page)).map((c) => c.path));

  // The same after the person's approval moves the run on: still every call accounted for, in order.
  await tab(page, "Assistant").click();
  await approve(page, panel(page).getByTestId("approval-card"));
  await expect.poll(async () => (await calls(page)).map((c) => c.operation)).toContain("startWorkflowTestRun");
  await tab(page, "Steps").click();
  await expect.poll(async () => (await shownPaths(lines)).length === (await calls(page)).length).toBe(true);
  expect(await shownPaths(lines)).toEqual((await calls(page)).map((c) => c.path));
});

test("a long multi-tool turn: the first message shows at once, and the reply lands on its own (oaf-ui#123)", async ({ page }) => {
  // The engine stores a turn's messages, the person's included, only when the turn ends.
  const TURN_MS = 15_000;
  await visit(page, `theme=light&turn_ms=${TURN_MS}`);
  await main(page).getByLabel("Describe the workflow in one sentence").fill(SENTENCE);
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(page.getByTestId("builder-canvas")).toBeVisible();
  const startedAt = Date.now();

  // At once: the person's message, as typed. The turn already asked for a test: the chat says what it waits
  // for, not that it is working.
  await expect(chat(page).getByText(SENTENCE, { exact: true })).toBeVisible({ timeout: 2_000 });
  await expect(chat(page).getByTestId("waiting-for-you")).toBeVisible();
  await expect(chat(page).getByText("The assistant is working…")).toHaveCount(0);
  await expect.poll(async () => (await calls(page)).length).toBeGreaterThan(5);
  await expect(chat(page).getByText(/^I built "/)).toHaveCount(0);

  // The reply lands without the person doing anything, and the message is shown once.
  await expect(chat(page).getByText(/^I built "/)).toBeVisible({ timeout: TURN_MS + 12_000 });
  expect(Date.now() - startedAt).toBeGreaterThanOrEqual(TURN_MS - 1_000);
  await expect(chat(page).getByText(SENTENCE, { exact: true })).toHaveCount(1);
  await expect(chat(page).getByTestId("assistant-sent")).toHaveCount(0);
  await expect(chat(page).getByText("The assistant is working…")).toHaveCount(0);
});

test("the start page's sentence is the first message at once, above every step, and stays there (oaf-ui#123)", async ({ page }) => {
  const TURN_MS = 12_000;
  await visit(page, `theme=light&turn_ms=${TURN_MS}&calls_first`, "/workflows/build");
  await main(page).getByLabel("Describe the workflow in one sentence").fill(SENTENCE);
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(page.getByTestId("builder-canvas")).toBeVisible();
  const messages = chat(page).locator("ol > li");

  await expect(messages.first()).toHaveAttribute("data-role", "user", { timeout: 2_000 });
  await expect(messages.first()).toContainText(SENTENCE);
  await expect(chat(page).getByTestId("assistant-steps")).toBeVisible();
  await expect(chat(page).getByText(/^I built "/)).toHaveCount(0);

  await expect(chat(page).getByText(/^I built "/)).toBeVisible({ timeout: TURN_MS + 12_000 });
  await expect(chat(page).getByTestId("assistant-sent")).toHaveCount(0);
  await expect(messages.first()).toHaveAttribute("data-role", "user");
  await expect(messages.first()).toContainText(SENTENCE);
  await expect(chat(page).getByText(SENTENCE, { exact: true })).toHaveCount(1);
});

test("test_hand_edit_visible_to_next_turn", async ({ page }) => {
  await visit(page);
  await build(page);
  // Hand edits wait while a request does (#624): say no to the test first.
  await reject(page, panel(page).getByTestId("approval-card"));
  await expect(page.getByTestId("builder-canvas")).toHaveAttribute("data-busy", "no");
  // A step added by hand from the canvas's Add step, saved to the draft as this person; it opens in Edit.
  await page.getByTestId("add-step").click();
  await page.getByRole("button", { name: "Add Wait" }).click();
  await expect(tab(page, "Edit")).toHaveAttribute("aria-selected", "true");
  await expect(view(page, "Edit").getByTestId("node-panel")).toBeVisible();
  await expect(panel(page).getByTestId("save-status")).toHaveAttribute("data-status", "saved");
  await expect
    .poll(() => page.evaluate(() => Object.values((window as unknown as { __oafWorkflowSaves(): Record<string, { nodes: { id: string }[] }[]> }).__oafWorkflowSaves()).flat().some((g) => g.nodes.some((n) => n.id === "wait"))))
    .toBe(true);
  // The assistant's next turn starts by reading the workflow again, and works from what it read.
  const before = (await calls(page)).length;
  await tab(page, "Assistant").click();
  await chat(page).getByLabel("Message the assistant").fill("What steps does it have now?");
  await chat(page).getByRole("button", { name: "Send" }).click();
  await expect(chat(page).getByText(/The workflow has these steps now: .*\bwait\b/)).toBeVisible();
  expect((await calls(page))[before]).toEqual(expect.objectContaining({ tool: "workflows.get", operation: "getWorkflow" }));
});

test("test_publish_request_shows_diff_and_waits_for_person", async ({ page }) => {
  await visit(page);
  await build(page);
  await approve(page, panel(page).getByTestId("approval-card"));
  const card = panel(page).getByRole("region", { name: /^Publish / });
  await expect(card).toBeVisible();
  // The platform-rendered diff, in words, not JSON (oaf-ui#117).
  const diff = card.getByTestId("approval-diff");
  await expect(diff).toContainText("Adds the step intake (Webhook)");
  await expect(diff).toContainText("Connects keep open to reply");
  await expect(diff).not.toContainText("{");
  await expect(card.getByText("Waiting for you to approve or reject")).toBeVisible();
  // Why it asks, and a comment, folded in the card: publishing asks here, once.
  await expect(card.getByText("Why it asks, and add a comment")).toBeVisible();
  // Nothing is published while it waits, however long it waits.
  await page.waitForTimeout(1_500);
  expect((await calls(page)).map((c) => c.operation)).not.toContain("publishWorkflow");
  await expect(panel(page).getByTestId("workflow-status")).toHaveText("Draft");
  await expect(panel(page).getByTestId("needs-you")).toBeVisible();
});

test("a workflow described in one sentence is built, tested after approval and published, its new steps marked until then", async ({ page }) => {
  test.setTimeout(60_000);
  await visit(page);
  await build(page);
  for (const id of ["intake", "keep_open", "reply"]) await expect(canvas(page).locator(`[data-node="${id}"]`)).toBeVisible();
  // Each step the assistant added says New on the canvas.
  await expect(canvas(page).getByTestId("step-new")).toHaveCount(3);
  expect((await calls(page)).map((c) => c.operation)).not.toContain("startWorkflowTestRun");
  await approve(page, panel(page).getByTestId("approval-card"));
  await expect(chat(page).getByText("The test passed. I've asked to publish it; approve it when you're ready.")).toBeVisible();
  await approve(page, panel(page).getByRole("region", { name: /^Publish / }));
  await expect(chat(page).getByText("Published as version 1.")).toBeVisible();
  await expect(panel(page).getByTestId("workflow-status")).toHaveText("Published v1");
  await expect(canvas(page).getByTestId("step-new")).toHaveCount(0);
  const ops = (await calls(page)).map((c) => c.operation);
  expect(ops.indexOf("startWorkflowTestRun")).toBeLessThan(ops.indexOf("publishWorkflow"));
  await expect(panel(page).getByTestId("approval-card")).toHaveCount(0);
});

test("the assistant's steps are laid out, not stacked; steps animate in and connections show their direction, unless motion is reduced", async ({ page }) => {
  await visit(page);
  await build(page);
  const boxes = await placed(["intake", "keep_open", "reply"].map((id) => canvas(page).locator(`[data-node="${id}"]`)));
  // dagre, left to right in the order items flow: each one ends before the next begins.
  expect(boxes[0].x + boxes[0].width).toBeLessThanOrEqual(boxes[1].x);
  expect(boxes[1].x + boxes[1].width).toBeLessThanOrEqual(boxes[2].x);
  const animation = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).animationName);
  // Polled: a browser can answer "" for an element read before its styles are computed.
  await expect.poll(() => animation('[data-node="intake"]')).toBe("oaf-canvas-appear");
  // Every connection: an arrowhead at its target, and dashes travelling from source to target.
  const edges = canvas(page).locator(".react-flow__edge");
  await expect(edges).toHaveCount(2);
  await expect(edges.first().locator(".react-flow__edge-path")).toHaveAttribute("marker-end", /url\(#oaf-wfb-flow-head\)/);
  await expect.poll(() => animation(".oaf-wfb-flow")).toBe("oaf-wfb-flow");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page);
  await build(page);
  await expect.poll(() => animation('[data-node="intake"]')).toBe("none");
  // No motion: the direction is still said, by the arrowhead.
  await expect(canvas(page).locator(".oaf-wfb-flow").first()).toBeHidden();
  await expect(canvas(page).locator(".react-flow__edge-path").first()).toHaveAttribute("marker-end", /url\(#oaf-wfb-flow-head\)/);
});

for (const [theme, width] of [
  ["light", 1366],
  ["dark", 1024],
] as const) {
  test(`while a request waits, the chat says so and goes to its card above the box (${theme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await visit(page, `theme=${theme}`);
    await main(page).getByLabel("Describe the workflow in one sentence").fill(SENTENCE);
    await main(page).getByRole("button", { name: "Start building" }).click();
    const waiting = chat(page).getByTestId("waiting-for-you");
    await expect(waiting).toContainText(/Waiting for you:\s*Test /);
    await expect(chat(page).getByText("The assistant is working…")).toHaveCount(0);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page, '[data-testid="builder-canvas"]')).toEqual([]);
    await waiting.getByRole("button").first().focus();
    await page.keyboard.press("Enter");
    const card = panel(page).getByTestId("approval-card");
    await expect(card).toBeInViewport();
    await expect(card).toBeFocused();
  });
}

test("undo reverses the assistant's last change; an earlier one says changed since", async ({ page }) => {
  await visit(page);
  await build(page);
  await tab(page, "Steps").click();
  const changes = view(page, "Steps").getByTestId("builder-change");
  await expect(changes.first().getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(changes.nth(1).getByText("Changed since — can't undo")).toBeVisible();
  await changes.first().getByRole("button", { name: "Undo" }).click();
  await expect(changes.first().getByText("Undone")).toBeVisible();
});

test("Steps shows a step on the canvas, beside it, and History lists the conversations: never a modal", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visit(page);
  await build(page);
  await panel(page).getByTestId("builder-last-step").click();
  const show = view(page, "Steps").getByRole("button", { name: /^Show on canvas ?: reply$/ }).first();
  await show.click();
  await expect(canvas(page).locator('.react-flow__node[data-id="reply"]')).toHaveClass(/selected/);
  await expect(canvas(page).locator('.react-flow__node[data-id="reply"]')).toBeFocused();
  const node = (await canvas(page).locator('[data-node="reply"]').boundingBox())!;
  const side = (await panel(page).boundingBox())!;
  expect(node.x + node.width).toBeLessThanOrEqual(side.x);
  await page.keyboard.press("Alt+Shift+H");
  await expect(tab(page, "History")).toHaveAttribute("aria-selected", "true");
  await expect(view(page, "History").getByTestId("builder-history-row")).toHaveCount(1);
  await expect(view(page, "History").getByText("This conversation")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("test_every_screen_passes_axe[m15-workflow]", async ({ page }) => {
  test.setTimeout(AXE_SWEEP_BUDGET_MS);
  for (const theme of ["light", "dark"] as const) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await visit(page, `theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `start page, ${theme}`).toEqual([]);
    await build(page);
    await settled(page);
    expect(await axe(page), `builder with a request, ${theme}`).toEqual([]);
    await shot(page, `wf-builder-1440-${theme}`);
    for (const name of ["Edit", "Steps", "History"] as const) {
      await tab(page, name).click();
      await settled(page);
      expect(await axe(page), `${name}, ${theme}`).toEqual([]);
      await shot(page, `wf-builder-${name.toLowerCase()}-1440-${theme}`);
    }
    await tab(page, "Assistant").click();
    // The card's own answer: no dialog to check.
    await approve(page, panel(page).getByTestId("approval-card"));
    await expect(panel(page).getByRole("region", { name: /^Publish / })).toBeVisible();
    await settled(page);
    expect(await axe(page), `publish card, ${theme}`).toEqual([]);
    await shot(page, `wf-builder-publish-1440-${theme}`);
  }
});

for (const theme of ["light", "dark"] as const) {
  test(`on a phone the steps are a list first and the panel is the sheet at its peek (${theme}, 390)`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await visit(page, `theme=${theme}`);
    await inTheme(page, theme);
    await main(page).getByLabel("Describe the workflow in one sentence").fill(SENTENCE);
    await main(page).getByRole("button", { name: "Start building" }).click();
    await expect(page.getByTestId("builder-canvas")).toBeVisible();
    // The sheet starts folded: its peek says a request waits.
    await expect(panel(page).getByTestId("needs-you")).toBeVisible({ timeout: 15_000 });
    await expect(panel(page)).toHaveAttribute("data-state", "peek");
    await expect(panel(page).getByTestId("needs-you")).toBeVisible();
    await expect(page.getByRole("switch", { name: "View as list" })).toBeChecked();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await settled(page);
    expect(await axe(page), `${theme} phone peek`).toEqual([]);
    await shot(page, `wf-builder-390-${theme}`);
    await panel(page).getByRole("button", { name: "Open Assistant" }).click();
    const card = panel(page).getByTestId("approval-card");
    await expect(card).toBeVisible();
    await expect(card.getByRole("button", { name: "Approve" })).toBeInViewport();
    await settled(page);
    expect(await axe(page), `${theme} phone sheet`).toEqual([]);
    await shot(page, `wf-builder-390-open-${theme}`);
  });
}

test("a request the run makes before its call shows without a reload", async ({ page }) => {
  // oaf-ui#116: a tool approval (`workflows.create`) waits before its call, so the log does not move.
  await visit(page);
  await build(page);
  await page.evaluate(() => (window as unknown as { __oafAskBeforeCall(subject: string): void }).__oafAskBeforeCall("Create the workflow Ticket answers"));
  await expect(panel(page).getByRole("region", { name: "Create the workflow Ticket answers" })).toBeVisible({ timeout: 8_000 });
});

test("the person's first message reads as what they wrote", async ({ page }) => {
  // oaf-ui#116: the first message is stored with the run's input glued in front of it.
  await visit(page);
  await build(page);
  const said = chat(page).locator('li[data-role="user"]').first();
  await expect(said).toContainText(SENTENCE);
  await expect(said).not.toContainText("build_workflow");
  await expect(said).not.toContainText("{");
});
