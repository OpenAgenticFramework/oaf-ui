// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow builder's split view (Phase 4 Task 8c, oaf-ui#28) in a real browser, against `FakeApi`
 * through the development harness. The fake's assistant builds a workflow from the first message
 * (create, then one draft write per step and per connection), asks for a test run through a pending
 * action, and after that approval asks for publish the same way. `window.__oafAssistantCalls()` is
 * every API call its run made, which is what the live log is held to.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const SENTENCE = "Answer open support tickets that arrive on a webhook.";

async function visit(page: Page, query = "theme=light", at = "/workflows/build") {
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&workflow_builder&${query}&at=${encodeURIComponent(at)}`);
  await expect(page.locator("#main")).toBeVisible();
}

type Box = NonNullable<Awaited<ReturnType<Locator["boundingBox"]>>>;

const main = (page: Page) => page.locator("#main");
const pane = (page: Page, name: "chat" | "log" | "main") => main(page).locator(`[data-pane="${name}"]`);
const calls = (page: Page) => page.evaluate(() => (window as unknown as { __oafAssistantCalls(): { tool: string; operation: string; path: string }[] }).__oafAssistantCalls());
/**
 * Every call the log accounts for, in order: a line of consecutive repeated calls stands for each.
 * Held to the **paths** the run called, because no event on its stream names the operation (oaf-ui#57).
 */
const shownPaths = (lines: Locator) => lines.evaluateAll((els) => els.flatMap((el) => ((el as HTMLElement).dataset.paths ?? "").split(" ").filter(Boolean)));

/** Describes the workflow in one sentence and waits for the split view and the assistant's request. */
async function build(page: Page) {
  await main(page).getByLabel("Describe the workflow in one sentence").fill(SENTENCE);
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(main(page).getByTestId("split-panes")).toBeVisible();
  await expect(pane(page, "main").getByTestId("approval-card")).toBeVisible();
}

async function approve(page: Page, card: ReturnType<Page["locator"]>) {
  await card.getByRole("button", { name: "Approve" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Approve" }).click();
  await expect(dialog).toHaveCount(0);
}

/** Says no to a request: the card's Reject, then the dialog's. */
async function reject(page: Page, card: Locator) {
  await card.getByRole("button", { name: "Reject" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Reject" }).click();
  await expect(dialog).toHaveCount(0);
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
  const lines = pane(page, "log").getByTestId("builder-log-line");
  // The log catches up with the run's stream; then it is the calls, one to one, in order.
  await expect.poll(async () => (await shownPaths(lines)).length === (await calls(page)).length && (await lines.count()) > 0).toBe(true);
  const shown = await shownPaths(lines);
  expect(shown).toEqual((await calls(page)).map((c) => c.path));

  // The same after the person's approval moves the run on: still every call accounted for, in order.
  await approve(page, pane(page, "main").getByTestId("approval-card"));
  await expect.poll(async () => (await calls(page)).map((c) => c.operation)).toContain("startWorkflowTestRun");
  await expect.poll(async () => (await shownPaths(lines)).length === (await calls(page)).length).toBe(true);
  expect(await shownPaths(lines)).toEqual((await calls(page)).map((c) => c.path));
});

test("a long multi-tool turn: the first message shows at once, and the reply lands on its own (oaf-ui#123)", async ({ page }) => {
  // The engine stores a turn's messages, the person's included, only when the turn ends. 15 s is
  // longer than the reads the log's movement alone gave the chat on 36bd96f.
  const TURN_MS = 15_000;
  await visit(page, `theme=light&turn_ms=${TURN_MS}`);
  await main(page).getByLabel("Describe the workflow in one sentence").fill(SENTENCE);
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(main(page).getByTestId("split-panes")).toBeVisible();
  const chat = pane(page, "chat");
  const startedAt = Date.now();

  // At once: the person's message, as typed. The turn is not stored, and it already asked for a test:
  // the chat says what it waits for, not that it is working.
  await expect(chat.getByText(SENTENCE, { exact: true })).toBeVisible({ timeout: 2_000 });
  await expect(chat.getByTestId("waiting-for-you")).toBeVisible();
  await expect(chat.getByText("The assistant is working…")).toHaveCount(0);
  // A multi-tool turn: create, the node kinds, and a write per step and connection, all in the log.
  await expect.poll(async () => (await calls(page)).length).toBeGreaterThan(5);
  await expect(chat.getByText(/^I built "/)).toHaveCount(0);

  // The reply lands without the person doing anything, within about 10 s of the turn's end, and the
  // message is shown once (the stored one replaces the one shown as sent).
  await expect(chat.getByText(/^I built "/)).toBeVisible({ timeout: TURN_MS + 12_000 });
  expect(Date.now() - startedAt).toBeGreaterThanOrEqual(TURN_MS - 1_000);
  await expect(chat.getByText(SENTENCE, { exact: true })).toHaveCount(1);
  await expect(chat.getByTestId("assistant-sent")).toHaveCount(0);
  await expect(chat.getByText("The assistant is working…")).toHaveCount(0);
});

test("the start page's sentence is the first message at once, above every step, and stays there (oaf-ui#123)", async ({ page }) => {
  // As the engine stores a turn resumed after a request: its steps listed at once, stored before the
  // person's message, which is listed with the reply when the turn ends.
  const TURN_MS = 12_000;
  await visit(page, `theme=light&turn_ms=${TURN_MS}&calls_first`, "/workflows/build");
  await main(page).getByLabel("Describe the workflow in one sentence").fill(SENTENCE);
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(main(page).getByTestId("split-panes")).toBeVisible();
  const chat = pane(page, "chat");
  const messages = chat.locator("ol > li");

  // At once: "You" and the sentence on top, with the steps already counted below it.
  await expect(messages.first()).toHaveAttribute("data-role", "user", { timeout: 2_000 });
  await expect(messages.first()).toContainText(SENTENCE);
  await expect(chat.getByTestId("assistant-steps")).toBeVisible();
  await expect(messages.first()).toContainText(SENTENCE);
  await expect(chat.getByText(/^I built "/)).toHaveCount(0);

  // When the turn ends the stored message takes its place, still on top, shown once, then the reply.
  await expect(chat.getByText(/^I built "/)).toBeVisible({ timeout: TURN_MS + 12_000 });
  await expect(chat.getByTestId("assistant-sent")).toHaveCount(0);
  await expect(messages.first()).toHaveAttribute("data-role", "user");
  await expect(messages.first()).toContainText(SENTENCE);
  await expect(chat.getByText(SENTENCE, { exact: true })).toHaveCount(1);
});

test("test_hand_edit_visible_to_next_turn", async ({ page }) => {
  await visit(page);
  await build(page);
  // The workflow's panel is held while a request waits (#624): say no to the test first.
  await reject(page, pane(page, "main").getByTestId("approval-card"));
  await expect(pane(page, "main").getByTestId("busy-panel")).toHaveAttribute("data-busy", "no");
  // A step added by hand on the canvas, saved to the draft as this person.
  await pane(page, "main").getByRole("button", { name: "Add Wait" }).click();
  await expect(pane(page, "main").getByTestId("save-status")).toHaveAttribute("data-status", "saved");
  await expect
    .poll(() => page.evaluate(() => Object.values((window as unknown as { __oafWorkflowSaves(): Record<string, { nodes: { id: string }[] }[]> }).__oafWorkflowSaves()).flat().some((g) => g.nodes.some((n) => n.id === "wait"))))
    .toBe(true);
  // The assistant's next turn starts by reading the workflow again, and works from what it read.
  const before = (await calls(page)).length;
  await pane(page, "chat").getByLabel("Message the assistant").fill("What steps does it have now?");
  await pane(page, "chat").getByRole("button", { name: "Send" }).click();
  await expect(pane(page, "chat").getByText(/The workflow has these steps now: .*\bwait\b/)).toBeVisible();
  expect((await calls(page))[before]).toEqual(expect.objectContaining({ tool: "workflows.get", operation: "getWorkflow" }));
});

test("test_publish_request_shows_diff_and_waits_for_person", async ({ page }) => {
  await visit(page);
  await build(page);
  await approve(page, pane(page, "main").getByTestId("approval-card"));
  const card = pane(page, "main").getByRole("region", { name: /^Publish / });
  await expect(card).toBeVisible();
  // The platform-rendered diff, as the pending action carries it.
  const diff = card.getByTestId("approval-diff");
  // In words, not JSON (oaf-ui#117).
  await expect(diff).toContainText("Adds the step intake (Webhook)");
  await expect(diff).toContainText("Connects keep open to reply");
  await expect(diff).not.toContainText("{");
  await expect(card.getByText("Waiting for you to approve or reject")).toBeVisible();
  // Nothing is published while it waits, however long it waits.
  await page.waitForTimeout(1_500);
  expect((await calls(page)).map((c) => c.operation)).not.toContain("publishWorkflow");
  await expect(pane(page, "main").getByText("Draft", { exact: true }).first()).toBeVisible();
});

test("a workflow described in one sentence is built, tested after approval and published", async ({ page }) => {
  test.setTimeout(60_000);
  await visit(page);
  await build(page);
  const canvas = pane(page, "main").locator(".oaf-canvas");
  for (const id of ["intake", "keep_open", "reply"]) await expect(canvas.locator(`[data-node="${id}"]`)).toBeVisible();
  // Not run until approved.
  expect((await calls(page)).map((c) => c.operation)).not.toContain("startWorkflowTestRun");
  await approve(page, pane(page, "main").getByTestId("approval-card"));
  await expect(pane(page, "chat").getByText("The test passed. I've asked to publish it; approve it when you're ready.")).toBeVisible();
  await approve(page, pane(page, "main").getByRole("region", { name: /^Publish / }));
  await expect(pane(page, "chat").getByText("Published as version 1.")).toBeVisible();
  await expect(pane(page, "main").getByText("Published", { exact: true }).first()).toBeVisible();
  const ops = (await calls(page)).map((c) => c.operation);
  expect(ops.indexOf("startWorkflowTestRun")).toBeLessThan(ops.indexOf("publishWorkflow"));
  await expect(pane(page, "main").getByTestId("approval-card")).toHaveCount(0);
});

test("the assistant's nodes are laid out, not stacked, and the panes and nodes animate unless motion is reduced", async ({ page }) => {
  await visit(page);
  await build(page);
  const canvas = pane(page, "main").locator(".oaf-canvas");
  const boxes = await placed(["intake", "keep_open", "reply"].map((id) => canvas.locator(`[data-node="${id}"]`)));
  // dagre, left to right in the order items flow: each one ends before the next begins, so no two
  // are on one spot and none lies over another.
  expect(boxes[0].x + boxes[0].width).toBeLessThanOrEqual(boxes[1].x);
  expect(boxes[1].x + boxes[1].width).toBeLessThanOrEqual(boxes[2].x);
  const animation = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).animationName);
  // Polled: Firefox can answer "" for an element read before its styles are computed (it failed
  // that way on main at 5808d49, retry included), which is not an answer about the animation.
  await expect.poll(() => animation('[data-node="intake"]')).toBe("oaf-canvas-appear");
  await expect.poll(() => animation('[data-pane="main"]')).not.toMatch(/^(none|)$/);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page);
  await build(page);
  await expect.poll(() => animation('[data-node="intake"]')).toBe("none");
  await expect.poll(() => animation('[data-pane="main"]')).toBe("none");
});

for (const [theme, width] of [
  ["light", 1366],
  ["dark", 1024],
] as const) {
  test(`while a request waits, the chat says so and goes to its card (${theme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await visit(page, `theme=${theme}`);
    await main(page).getByLabel("Describe the workflow in one sentence").fill(SENTENCE);
    await main(page).getByRole("button", { name: "Start building" }).click();
    const waiting = pane(page, "chat").getByTestId("waiting-for-you");
    await expect(waiting).toContainText(/Waiting for you:\s*Test /);
    await expect(pane(page, "chat").getByText("The assistant is working…")).toHaveCount(0);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page, '[data-pane="chat"]')).toEqual([]);
    // From the keyboard: below 1280px the card is in another tab, which is shown first.
    await waiting.getByRole("button").focus();
    await page.keyboard.press("Enter");
    const card = pane(page, "main").getByTestId("approval-card");
    await expect(card).toBeInViewport();
    await expect(card).toBeFocused();
  });
}

test("undo reverses the assistant's last change; an earlier one says changed since", async ({ page }) => {
  await visit(page);
  await build(page);
  const changes = pane(page, "log").getByTestId("builder-change");
  await expect(changes.first().getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(changes.nth(1).getByText("Changed since — can't undo")).toBeVisible();
  await changes.first().getByRole("button", { name: "Undo" }).click();
  await expect(changes.first().getByText("Undone")).toBeVisible();
});

test("test_every_screen_passes_axe[m15-workflow]", async ({ page }) => {
  test.setTimeout(AXE_SWEEP_BUDGET_MS);
  for (const theme of ["light", "dark"] as const) {
    await visit(page, `theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `start page, ${theme}`).toEqual([]);
    await build(page);
    await settled(page);
    expect(await axe(page), `split view with a request, ${theme}`).toEqual([]);
    await pane(page, "main").getByTestId("approval-card").getByRole("button", { name: "Approve" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await settled(page);
    expect(await axe(page, '[role="dialog"]'), `approval dialog, ${theme}`).toEqual([]);
    await page.keyboard.press("Escape");
  }
});

test("a request the run makes before its call shows without a reload", async ({ page }) => {
  // oaf-ui#116: a tool approval (`workflows.create`) waits before its call, so the log does not move;
  // the builder read the open requests once and showed the card only after a reload.
  await visit(page);
  await build(page);
  await page.evaluate(() => (window as unknown as { __oafAskBeforeCall(subject: string): void }).__oafAskBeforeCall("Create the workflow Ticket answers"));
  await expect(pane(page, "main").getByRole("region", { name: "Create the workflow Ticket answers" })).toBeVisible({ timeout: 8_000 });
});

test("the person's first message reads as what they wrote", async ({ page }) => {
  // oaf-ui#116: the first message is stored with the run's input glued in front of it.
  await visit(page);
  await build(page);
  const said = pane(page, "chat").locator('li[data-role="user"]').first();
  await expect(said).toContainText(SENTENCE);
  await expect(said).not.toContainText("build_workflow");
  await expect(said).not.toContainText("{");
});
