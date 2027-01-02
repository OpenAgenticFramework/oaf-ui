// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent builder (Phase 3 Task 8c, oaf-ui#20; redesign slice C4b) in a real browser, against
 * `FakeApi` through the development harness: a canvas page with the draft's diagram and ONE right panel
 * (Assistant · Edit · Steps · History) whose head is the page header; Steps and History are tabs, never
 * modals (decision 20, oaf-ui#101). A build starts in the New agent modal. The fake's
 * assistant creates the agent and writes its instructions; an inbox agent in a workspace with no Gmail
 * connection pauses for one through a pending action, then it asks for a test run and for publish, each
 * approved by the person on a card in the conversation. `window.__oafAgentAssistantCalls()` is every
 * API call its run made.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "./fixtures";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled, openSection } from "./helpers";
import { assistantCalls as calls, builderChat, builderPanel, expectLogMatchesCalls, expectRequestInView, expectRequestReadable, newAgentModal, seenOf, startAgentBuild, visitNewAgent } from "./builder-helpers";

const PLAIN = "Answer questions about our refund policy.";
const INBOX = "Sort the support inbox by urgency.";

const visit = visitNewAgent;
const build = startAgentBuild;
const canvas = (page: Page) => page.getByTestId("builder-canvas");
const panel = builderPanel;
const chat = builderChat;
const card = (page: Page) => panel(page).getByTestId("approval-card");
/** The Steps tab: the step history, beside the diagram (it was a modal; oaf-ui#101). */
const steps = (page: Page) => panel(page).getByRole("tabpanel", { name: "Steps" });

/** Says yes to a request: the card's Approve, in one step (decision 8, oaf-ui#128); no confirm dialog. */
async function approve(page: Page, on: Locator) {
  const id = await on.getAttribute("data-action");
  await on.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // That card goes; the next request (publish, after the test) may take its place.
  await expect(page.locator(`[data-action="${id}"]`)).toHaveCount(0);
}

/** Says no to a request: the card's Reject, the same way. */
async function reject(page: Page, on: Locator) {
  const id = await on.getAttribute("data-action");
  await on.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(`[data-action="${id}"]`)).toHaveCount(0);
}

/**
 * A turn the person asked for, and its run failing before it answers (with `code`): the page is loaded
 * with a slow assistant (`turn_ms`), so the message is still owed when the run fails.
 */
async function failMidTurn(page: Page, code: string) {
  await reject(page, card(page));
  await expect(canvas(page)).toHaveAttribute("data-busy", "no", { timeout: 15_000 });
  await chat(page).getByLabel("Message the assistant").fill("Make it more formal.");
  await chat(page).getByRole("button", { name: "Send" }).click();
  await expect(canvas(page)).toHaveAttribute("data-busy", "working");
  await page.evaluate((failure) => (window as unknown as { __oafAssistantRunFails(code: string): void }).__oafAssistantRunFails(failure), code);
  await expect(panel(page).getByTestId("assistant-stopped")).toBeVisible({ timeout: 15_000 });
}

async function openSteps(page: Page) {
  await panel(page).getByTestId("builder-last-step").click();
  await expect(panel(page).getByRole("tab", { name: "Steps" })).toHaveAttribute("aria-selected", "true");
  await expect(steps(page)).toBeVisible();
}

test("/agents/build opens the New agent modal, which starts the builder on the canvas", async ({ page }) => {
  await visit(page);
  await expect(page).toHaveURL(/\/agents(\?|$)/);
  await build(page, PLAIN);
  await expect(page).toHaveURL(/\/agents\/build\/asc_/);
  await expect(newAgentModal(page)).toHaveCount(0);
  // The panel's head is the page header: the agent's name as the h1 once the assistant has named it.
  await expect(panel(page).getByRole("heading", { level: 1 })).toContainText("Refund answers");
  await expect(panel(page).getByRole("tab", { name: "Assistant" })).toHaveAttribute("aria-selected", "true");
  await expect(panel(page).getByRole("tab", { name: "Edit" })).toBeVisible();
  // The diagram fills the canvas, read from the draft the assistant wrote.
  await expect(canvas(page).getByRole("region", { name: /diagram/i })).toBeVisible();
  await expect(chat(page)).toContainText(PLAIN);
});

test("every_log_line_maps_to_one_api_call", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  await expect(card(page)).toBeVisible();
  await openSteps(page);
  const lines = steps(page).getByTestId("builder-log-line");
  await expectLogMatchesCalls(lines, () => calls(page));
});

test("approval_card_shows_platform_diff_and_publishes_once", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  // The test request first, in the conversation; nothing runs until the person says so.
  await expect(card(page)).toContainText(/Test Build an agent called/);
  await expect(chat(page).getByTestId("approval-card")).toBeVisible();
  // Needs you, in the head and on the ribbon; Publish steps aside so Approve is the one primary.
  await expect(panel(page).getByTestId("needs-you")).toHaveText("Needs you");
  await expect(panel(page).getByTestId("builder-publish")).toHaveCount(0);
  expect((await calls(page)).map((c) => c.operation)).not.toContain("startAgentTestRun");
  await approve(page, card(page));
  await expect.poll(async () => (await calls(page)).map((c) => c.operation)).toContain("startAgentTestRun");

  // Then publish, with the diff exactly as the service rendered it.
  await expect(card(page)).toContainText("Publish");
  await expect(card(page).getByTestId("approval-diff")).toContainText("Now: You help with this: Build an agent called");
  await expect(card(page).getByTestId("approval-diff")).not.toContainText("->");
  // Its latest test run in words: how long ago, its status and a link; no raw id or ISO date (oaf-ui#141).
  const latest = card(page).getByTestId("approval-latest-test");
  // The fake keeps its own clock, so how long ago varies; it is words, never the ISO text.
  await expect(latest).toContainText(/Latest test run, ended [^:]+:/);
  await expect(latest).toContainText("Done");
  await expect(latest.getByRole("link", { name: "Open the test run" })).toHaveAttribute("href", /^\/runs\/run_test/);
  // The card's own lines; the service's text stays as it was behind "Show details".
  for (const line of await card(page).locator(":scope > p").allTextContents()) expect(line).not.toMatch(/run_test|\d{4}-\d{2}-\d{2}T/);
  expect((await calls(page)).map((c) => c.operation)).not.toContain("publishAgent");
  await approve(page, card(page));
  await expect.poll(async () => (await calls(page)).filter((c) => c.operation === "publishAgent").length).toBe(1);
  await expect(card(page)).toHaveCount(0);
  await expect(panel(page).getByTestId("needs-you")).toHaveCount(0);
  await expect(panel(page).getByText("Published v1")).toBeVisible();
  // The last step: Try it (the agent's chat), Keep building; no Publish (nothing new) and never Run.
  const next = panel(page).getByTestId("builder-next-steps");
  await expect(next).toBeVisible();
  await expect(next.getByRole("link", { name: "Try it" })).toHaveAttribute("href", /\/agents\/agt_[^?]+\?tab=chat$/);
  await expect(next.getByRole("button", { name: "Publish" })).toHaveCount(0);
  await expect(next.getByText(/Run/)).toHaveCount(0);
  await expect(panel(page).getByTestId("builder-publish")).toHaveCount(0);
  // Published once: no second publish call however long the view stays open.
  await page.waitForTimeout(1500);
  expect((await calls(page)).filter((c) => c.operation === "publishAgent")).toHaveLength(1);
});

test("Publish in the head asks the assistant, so publishing waits for its approval card", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  // Say no to the test: nothing waits, and Publish is the head's one primary.
  await reject(page, card(page));
  const publish = panel(page).getByTestId("builder-publish");
  await expect(publish).toBeEnabled({ timeout: 10_000 });
  await publish.click();
  // The page never publishes itself: the request goes to the assistant, as the person's own message.
  await expect(chat(page).locator('li[data-role="user"]').last()).toContainText("Please publish this agent.");
  expect((await calls(page)).map((c) => c.operation)).not.toContain("publishAgent");
});

test("missing_connection_pauses_and_shows_inline_setup", async ({ page }) => {
  await visit(page);
  await build(page, INBOX, "Inbox sorter");
  const setup = panel(page).getByTestId("inline-connection-setup");
  await expect(setup).toContainText("Connect an account");
  // Paused: any other request waits behind the connection.
  await expect(panel(page).getByRole("heading", { name: "Connect Gmail" })).toBeVisible();
  expect((await calls(page)).map((c) => c.operation)).not.toContain("startAgentTestRun");

  // The fake provider's consent page is an https address (the screen opens nothing else); answer it
  // here so the popup never goes to the network.
  await page.context().route("https://consent.example.test/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>consent</title>" }));
  const popupOpened = page.waitForEvent("popup");
  await setup.getByRole("button", { name: "Sign in" }).click();
  const popup = await popupOpened;
  await page.evaluate(() => (window as unknown as { __oafCompleteOAuth(): string | null }).__oafCompleteOAuth());
  await popup.close();
  await expect(setup.getByRole("heading", { name: "Gmail is connected" })).toBeVisible({ timeout: 10_000 });
  await setup.getByRole("button", { name: "Done" }).click();

  // Connecting it was the answer: no second card, and the assistant goes on to the test request.
  await expect(panel(page).getByTestId("inline-connection-setup")).toHaveCount(0);
  await expect(card(page)).toContainText("Test Build an agent called");
  expect((await calls(page)).map((c) => c.tool)).toContain("agents.add_tool");
});

test("the builder skips no heading level while it waits for a connection (axe heading-order, oaf-ui#167)", async ({ page }) => {
  await visit(page);
  await build(page, INBOX, "Inbox sorter");
  await expect(panel(page).getByTestId("inline-connection-setup")).toBeVisible();
  await settled(page);
  const result = await new AxeBuilder({ page }).withRules(["heading-order"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  await expect(panel(page).getByRole("heading", { level: 2, name: "Connect an account" })).toBeVisible();
});

test("the connection card picks up a focus left on nothing, and a refusal keeps it", async ({ page }) => {
  await visit(page);
  await build(page, INBOX, "Inbox sorter");
  const setup = panel(page).getByTestId("inline-connection-setup");
  // The New agent dialog has closed, so the focus is on nothing: the form's first field takes it.
  await expect(setup.getByLabel("Name", { exact: true })).toBeFocused();
  // From the keyboard: the card's own answer, refused, and the focus stays on it.
  await setup.getByRole("button", { name: "I already connected it" }).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page).getByTestId("connection-not-connected")).toBeVisible();
  await expect(setup.getByRole("button", { name: "I already connected it" })).toBeFocused();
});

test("hand_edit_visible_to_assistant_next_turn: Edit by hand is the agent page, and the assistant reads it", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  await reject(page, card(page));
  const builder = new URL(page.url()).pathname;
  // ⋯ Edit by hand: the agent page, on Edit.
  await panel(page).getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Edit by hand" }).click();
  await expect(page).toHaveURL(/\/agents\/agt_[^/?]+\?tab=edit$/);
  const agentPanel = page.getByRole("region", { name: "Agent panel" });
  // The agent page saves on its own (slice C3b): the change is written on leaving the field.
  await openSection(page, "Configuration");
  await agentPanel.getByLabel("Instructions").fill("Only answer in one sentence.");
  await agentPanel.getByLabel("Instructions").blur();
  await expect(agentPanel.getByTestId("save-state")).toHaveText("All changes saved", { timeout: 10_000 });

  // Back in the builder, the next turn reads the agent first and sees the hand edit.
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, builder);
  await chat(page).getByLabel("Message the assistant").fill("What are the instructions now?");
  await chat(page).getByRole("button", { name: "Send" }).click();
  await expect(chat(page)).toContainText("The agent's instructions are now: Only answer in one sentence.");
  expect((await calls(page)).map((c) => c.operation)).toContain("getAgent");
});

test("the chat stays usable after the build: make it more formal", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  await expect(card(page)).toBeVisible();
  await chat(page).getByLabel("Message the assistant").fill("Make it more formal.");
  await chat(page).getByRole("button", { name: "Send" }).click();
  await expect(chat(page)).toContainText("Done: it now writes formally.");
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __oafBuiltAgent(): { guidelines: string | null } }).__oafBuiltAgent().guidelines))
    .toBe("Write formally.");
});

test("an Approve held across a read of the open requests is one press, and one answer, on the card (oaf-ui#121, #128)", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  const first = card(page).first();
  await expect(first).toBeVisible();
  const action = await first.getAttribute("data-action");
  const pendingRequests = () => page.evaluate(() => (window as unknown as { __oafPendingRequests(): { reads: number; answers: string[] } }).__oafPendingRequests());

  // Down on the card's Approve, a read of the open requests (the card drawn again from it), then up.
  const approveButton = first.getByRole("button", { name: "Approve", exact: true });
  await approveButton.hover();
  const before = (await pendingRequests()).reads;
  await page.mouse.down();
  await expect.poll(async () => (await pendingRequests()).reads, { timeout: 10_000 }).toBeGreaterThan(before);
  await page.mouse.up();
  // One press answers on the card (decision 8): no confirm dialog, and the card goes.
  await expect(panel(page).locator(`[data-action="${action}"]`)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await pendingRequests()).answers).toEqual([`/v1/pending-actions/${action}/approve`]);
});

test("keyboard walk: the card's Approve, the tabs by their shortcuts, and the panel closed and reopened", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  const approveButton = card(page).getByRole("button", { name: "Approve" });
  await approveButton.focus();
  await expect(approveButton).toBeFocused();
  // The folded comment opens from the keyboard, on the card: nothing here is a dialog (decision 8).
  await card(page).getByText("Why it asks, and add a comment").focus();
  await page.keyboard.press("Enter");
  await expect(card(page).getByLabel("Comment (optional)")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Alt+Shift+E and Alt+Shift+A move between the tabs, from anywhere but a text field.
  await panel(page).getByRole("tab", { name: "Assistant" }).focus();
  await page.keyboard.press("Alt+Shift+KeyE");
  await expect(panel(page).getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Alt+Shift+KeyA");
  await expect(panel(page).getByRole("tab", { name: "Assistant" })).toHaveAttribute("aria-selected", "true");

  // Esc closes the panel; its ribbon says a request waits, and reopens it.
  await panel(page).getByRole("tab", { name: "Assistant" }).focus();
  await page.keyboard.press("Escape");
  const ribbon = page.getByRole("button", { name: /^Assistant \(A request is waiting for your approval\)$/ });
  await expect(ribbon).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toHaveAttribute("data-state", "open");
});

test("a node of the diagram opens Edit on itself, with the way to change it by hand", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  // A node's own button: the tools row above the diagram comes first in the region.
  await canvas(page).getByRole("region", { name: /diagram/i }).locator("[data-node-id] button").first().click();
  await expect(panel(page).getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-selected", "true");
  const details = panel(page).getByTestId("node-details");
  await expect(details).toBeVisible();
  await expect(details.getByRole("link", { name: "Change this by hand" })).toHaveAttribute("href", /\/agents\/agt_[^?]+\?tab=edit$/);
});

test("History lists this agent's conversations with the assistant and opens one", async ({ page }) => {
  await visit(page, "theme=light&turn_ms=2500");
  await build(page, PLAIN);
  const first = new URL(page.url()).pathname;
  // A failed run, then going on from the box: a second conversation about the same agent.
  await failMidTurn(page, "platform.unavailable");
  await chat(page).getByLabel("Message the assistant").fill("Make it answer in Spanish too.");
  await chat(page).getByRole("button", { name: "Send" }).click();
  await expect.poll(() => new URL(page.url()).pathname).not.toBe(first);

  // History is a tab of the panel (oaf-ui#101), beside the diagram; no modal.
  await panel(page).getByRole("tab", { name: "History" }).click();
  const history = panel(page).getByRole("tabpanel", { name: "History" });
  await expect(history.getByTestId("builder-history-row")).toHaveCount(2);
  await expect(history.getByText("This conversation")).toBeVisible();
  await expect(history.getByText(/^Build · Ended$/)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(canvas(page).getByRole("region", { name: /diagram/i })).toBeVisible();
  await settled(page);
  expect(await axe(page)).toEqual([]);
  await history.getByRole("link", { name: /^Open the conversation of / }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(first);
  // Another conversation is another page: it opens on Assistant.
  await expect(panel(page).getByRole("tab", { name: "Assistant" })).toHaveAttribute("aria-selected", "true");
  // The earlier one, read-only now: what it said, why it stopped, and the box that goes on elsewhere.
  await expect(chat(page)).toContainText(PLAIN);
  await expect(panel(page).getByTestId("assistant-stopped")).toBeVisible();
  await expect(chat(page).getByLabel("Message the assistant")).toBeEditable();
});

test("a failed run leaves the box and a Try again for the last message (OpenAgenticFramework#53)", async ({ page }) => {
  await visit(page, "theme=light&turn_ms=2500");
  await build(page, PLAIN);
  const first = new URL(page.url()).pathname;
  // A code the UI does not know, as the issue saw it.
  await failMidTurn(page, "box.unlisted_code");
  const stopped = panel(page).getByTestId("assistant-stopped");
  await expect(stopped).toContainText("The assistant stopped before it could finish.");
  await expect(stopped.getByRole("button", { name: "Try again" })).toBeVisible();
  const box = chat(page).getByLabel("Message the assistant");
  await expect(box).toBeEditable();
  await settled(page);
  expect(await axe(page, "#main")).toEqual([]);

  // Try again: a new conversation about the same agent, the last message sent in it, and the page there.
  await stopped.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => new URL(page.url()).pathname).not.toBe(first);
  await expect(page).toHaveURL(/\/agents\/build\/asc_/);
  await expect(chat(page).locator('li[data-role="user"]').first()).toContainText("Make it more formal.");
  await expect(panel(page).getByRole("heading", { level: 1 })).toContainText("Refund answers");
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (m15-builder, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await visit(page, `theme=${theme}`);
    await inTheme(page, theme);
    await build(page, INBOX, "Inbox sorter");
    await expect(panel(page).getByTestId("inline-connection-setup")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} paused for a connection`).toEqual([]);
    await panel(page).getByRole("button", { name: "I already connected it" }).click();
    await expect(panel(page).getByTestId("connection-not-connected")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} connection request refused`).toEqual([]);

    // A request on its card, then the build done, then the Steps, History and Edit tabs.
    await visit(page, `theme=${theme}`);
    await inTheme(page, theme);
    await build(page, PLAIN);
    await expect(card(page)).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} needs you`).toEqual([]);
    await approve(page, card(page));
    await expect(card(page)).toContainText("Publish");
    await approve(page, card(page));
    await expect(panel(page).getByTestId("builder-next-steps")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} done`).toEqual([]);
    await openSteps(page);
    await settled(page);
    expect(await axe(page), `${theme} steps tab`).toEqual([]);
    await panel(page).getByRole("tab", { name: "History" }).click();
    await expect(panel(page).getByRole("tabpanel", { name: "History" }).getByTestId("builder-history-row").first()).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} history tab`).toEqual([]);
    await panel(page).getByRole("tab", { name: "Edit" }).click();
    await settled(page);
    expect(await axe(page), `${theme} edit tab`).toEqual([]);
  });
}

// ---- OpenAgenticFramework#600: the chat holds the conversation, the step history holds the steps ----

test("a tool-using turn reads as the message, the reply and one steps line under it, with no step in the chat", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  await expect(chat(page).getByText(/^I built "/)).toBeVisible();
  const entries = chat(page).locator("ol > li");
  await expect(entries).toHaveCount(3);
  await expect(entries.nth(0)).toContainText(PLAIN);
  await expect(entries.nth(1)).toContainText(/I built "/);
  await expect(entries.nth(2)).toHaveAttribute("data-testid", "assistant-steps");
  await expect(chat(page).getByTestId("assistant-tool-call")).toHaveCount(0);
  await expect(chat(page).getByText(/Took a step/)).toHaveCount(0);
  const n = (await calls(page)).length;
  await expect(entries.nth(2)).toHaveText(`${n} actions·Show in the log`);

  // "Show in the log" opens the Steps tab, where every step is, its heading focused.
  await entries.nth(2).getByRole("button", { name: `Show in the log the ${n} actions behind this reply` }).click();
  await expect(steps(page).getByRole("heading", { name: "What the assistant did" })).toBeFocused();
});

test("an approval is a line saying what was approved, never a 'You' message holding JSON", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  await approve(page, card(page));
  await expect(chat(page).getByTestId("assistant-approval")).toHaveText(/^You approved: Test Build an agent called/);
  await expect(chat(page).getByText(/approved_action_id/)).toHaveCount(0);
  await expect(chat(page).locator('li[data-role="user"]')).toHaveCount(1);
});

test("no tool id appears anywhere in the builder, and repeated steps are one log line", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  await approve(page, card(page));
  await expect(chat(page).getByText(/^The test passed\./)).toBeVisible();
  const shown = await page.locator("#main").innerText();
  for (const tool of new Set((await calls(page)).map((c) => c.tool))) expect(shown, tool).not.toContain(tool);

  // The fake's run reads the agent on each later message: three in a row are one "×3" line.
  await reject(page, card(page));
  for (let i = 0; i < 3; i++) {
    await chat(page).getByLabel("Message the assistant").fill(`What are the instructions now? (${i + 1})`);
    await chat(page).getByRole("button", { name: "Send" }).click();
    await expect(chat(page).locator('li[data-role="user"]')).toHaveCount(i + 2);
    await expect(chat(page).getByText("The agent's instructions are now:", { exact: false })).toHaveCount(i + 1);
  }
  await openSteps(page);
  await expect(steps(page).getByTestId("builder-log-line").last().locator("span").first()).toHaveText("Read the agent again ×3");
  const inSteps = await steps(page).innerText();
  for (const tool of new Set((await calls(page)).map((c) => c.tool))) expect(inSteps, tool).not.toContain(tool);
});

// ---- OpenAgenticFramework#600, second Done-when: the page keeps its height, the chat scrolls ----

const flood = (page: Page, n: number) => page.evaluate((count) => (window as unknown as { __oafFloodBuild(n: number): void }).__oafFloodBuild(count), n);
const area = (on: Locator) => on.getByTestId("sticky-scroll").first();
const atEnd = (l: Locator) => l.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight <= 24);

test("after 50+ entries the page keeps its height, and the chat and the step history scroll on their own", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  await expect(chat(page).getByText(/^I built "/)).toBeVisible();
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  const before = await height();

  await flood(page, 60);
  await expect(chat(page).getByText("Working on it, step 60.")).toBeVisible();
  expect(await height()).toBe(before);
  // The chat overflows inside itself and sits at its newest entry, the box still on screen.
  expect(await area(chat(page)).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect.poll(() => atEnd(area(chat(page)))).toBe(true);
  // A request waits here (the test run), and at 1280 x 720 the conversation's 8rem, the request's 12rem floor and
  // the box do not fit, so the panel's view scrolls (oaf-ui#352): the box is below the request, reached in the
  // panel, never off the page (its height is checked above).
  await chat(page).getByLabel("Message the assistant").scrollIntoViewIfNeeded();
  await expect(chat(page).getByLabel("Message the assistant")).toBeInViewport();
  expect(await height()).toBe(before);

  // Scrolled up, a new entry does not pull the reader down: a pill says it arrived, and takes them there.
  await area(chat(page)).evaluate((el) => (el.scrollTop = 0));
  await area(chat(page)).dispatchEvent("scroll");
  await flood(page, 2);
  await expect(chat(page).getByRole("button", { name: "New messages" })).toBeVisible();
  expect(await area(chat(page)).evaluate((el) => el.scrollTop)).toBe(0);
  await chat(page).getByRole("button", { name: "New messages" }).click();
  await expect.poll(() => atEnd(area(chat(page)))).toBe(true);

  // The Steps tab scrolls inside the panel, at its newest step, and the page keeps its height.
  await openSteps(page);
  await expect.poll(async () => (await steps(page).getByTestId("builder-log-line").count()) > 50).toBe(true);
  expect(await area(steps(page)).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect.poll(() => atEnd(area(steps(page)))).toBe(true);
  expect(await height()).toBe(before);

  // The page opened again on that long history starts at the newest entry.
  const at = new URL(page.url()).pathname;
  const go = (to: string) =>
    page.evaluate((path) => {
      window.history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, to);
  await go("/runs");
  await expect(canvas(page)).toHaveCount(0);
  await go(at);
  await expect(chat(page).getByText("Working on it, step 60.")).toBeAttached();
  await expect.poll(() => atEnd(area(chat(page)))).toBe(true);
  await settled(page);
  expect(await axe(page, "#main")).toEqual([]);
});

// ---- OpenAgenticFramework#610: "Build and publish without asking" beside Send ---------------------

test("in the chat, flipping the switch beside Send changes what the next turn does", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  // Off: the build asks to test, and the switch beside Send says so.
  await expect(card(page)).toContainText("Test");
  const toggle = chat(page).getByTestId("build-switch");
  await expect(toggle).not.toBeChecked();
  await expect(page.locator("#main").getByTestId("build-switch")).toHaveCount(1);
  // On, then the test approved: the next request, publish, is answered by the switch, not a card.
  // A click, not check(): the box shows the server's answer, which arrives a moment later.
  await toggle.click();
  await expect(toggle).toBeChecked();
  await approve(page, card(page));
  await expect.poll(async () => (await calls(page)).filter((c) => c.operation === "publishAgent").length).toBe(1);
  await expect(card(page)).toHaveCount(0);
});

// ---- OpenAgenticFramework#624: while the assistant works, the page says so ------------------------

test("a turn still being written shows the assistant at work with Publish held, and the reply frees it", async ({ page }) => {
  await visit(page, "theme=light&turn_ms=2500");
  await build(page, PLAIN);
  await reject(page, card(page));
  await expect(canvas(page)).toHaveAttribute("data-busy", "no", { timeout: 10_000 });
  await chat(page).getByLabel("Message the assistant").fill("Make it more formal.");
  await chat(page).getByRole("button", { name: "Send" }).click();
  await expect(canvas(page)).toHaveAttribute("data-busy", "working");
  await expect(panel(page).getByTestId("save-state")).toHaveText(/^The assistant is working/);
  await expect(panel(page).getByTestId("builder-publish")).toBeDisabled();
  // The chat stays usable meanwhile.
  await expect(chat(page).getByLabel("Message the assistant")).toBeEditable();
  await expect(canvas(page)).toHaveAttribute("data-busy", "no", { timeout: 10_000 });
  await expect(panel(page).getByTestId("save-state")).toHaveText("All changes saved");
});

// ---- On a phone: the panel is a bottom sheet, its peek says Needs you, the card pinned above the box ----

test("on a phone the builder is a sheet over the diagram, and its request is pinned above the box", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page);
  await build(page, PLAIN);
  // The sheet starts as its peek: the head, which says the assistant needs the person.
  await expect(panel(page).getByTestId("needs-you")).toBeVisible({ timeout: 15_000 });
  await panel(page).getByRole("button", { name: "Open Assistant" }).click();
  const pinned = card(page);
  await expect(pinned).toBeVisible();
  // The request comes first (oaf-ui#326): the conversation steps away, and a line says why and how to see it.
  await expect(chat(page).getByTestId("conversation-away")).toBeVisible();
  await expect(chat(page).getByTestId("sticky-scroll")).toBeHidden();
  // Pinned: out of the conversation's scroll, right above the box, both on screen.
  await expect(chat(page).getByTestId("sticky-scroll").getByTestId("approval-card")).toHaveCount(0);
  // The sheet is still rising just after the click, and two boxes read one after the other would be from
  // different moments: measure once it rests.
  await settled(page);
  const [dock, box] = [(await panel(page).getByTestId("builder-requests").boundingBox())!, (await chat(page).getByLabel("Message the assistant").boundingBox())!];
  expect(dock.y + dock.height).toBeLessThanOrEqual(box.y);
  expect(dock.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  // Its words can be read and its Approve and Reject are whole, however long the card is (oaf-ui#326).
  await expectRequestReadable(page);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sideways).toBeLessThanOrEqual(0);
  expect(await axe(page), "request first").toEqual([]);
  // The way back: the conversation shows again with its "Waiting for you" line, and the request keeps its room
  // (the sheet scrolls) instead of a 3.5 px strip (review of oaf-ui#349).
  await chat(page).getByRole("button", { name: "Show conversation" }).click();
  const waiting = chat(page).getByTestId("waiting-for-you");
  await expect(waiting).toContainText("Waiting for you:");
  await settled(page);
  expect((await panel(page).getByTestId("builder-requests").boundingBox())!.height, "the dock with the conversation shown").toBeGreaterThanOrEqual(180);
  // Its link goes to the request, which is read and answered from there.
  await waiting.getByRole("button", { name: /^Test / }).click();
  await expect(pinned).toBeFocused();
  await settled(page);
  await expectRequestReadable(page);
  await approve(page, pinned);
  await expect(card(page)).toContainText("Publish");
  await settled(page);
  expect(await axe(page)).toEqual([]);
});

test("on a phone a request arriving while the person reads the conversation leaves their focus on a visible control", async ({ page }) => {
  // Review of oaf-ui#349: the conversation steps away when a request arrives, and the focus it held went to
  // the page's body. Here a new request arrives while Messages has the focus.
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page);
  await build(page, PLAIN);
  await expect(panel(page).getByTestId("needs-you")).toBeVisible({ timeout: 15_000 });
  await panel(page).getByRole("button", { name: "Open Assistant" }).click();
  await expect(card(page)).toBeVisible();
  // Say no to the test: nothing waits, and the conversation is back. The person reads it, from the keyboard.
  await reject(page, card(page));
  const messages = chat(page).getByRole("region", { name: "Messages" });
  await expect(messages).toBeVisible();
  await messages.focus();
  // The run asks again meanwhile (the harness plants a tool approval on it), and its request takes the sheet.
  await page.evaluate(() => (window as unknown as { __oafAskBeforeCall(subject: string, tool: string): void }).__oafAskBeforeCall("Approve agents.add_tool", "agents.add_tool"));
  await expect(card(page)).toBeVisible({ timeout: 15_000 });
  await settled(page);
  const focused = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return { tag: el?.tagName ?? "", shown: !!el && el !== document.body && el.getClientRects().length > 0, name: el?.textContent ?? "" };
  });
  expect(focused.tag, "the focus is not dropped on the page's body").not.toBe("BODY");
  expect(focused.shown, `the focused ${focused.tag} (${focused.name}) is on screen`).toBe(true);
  // The new request comes first: the focus is on Show conversation, and the arrival is said from outside the
  // conversation that stepped away.
  await expect(chat(page).getByTestId("conversation-away")).toBeVisible();
  await expect(chat(page).getByRole("button", { name: "Show conversation" })).toBeFocused();
  await expect(chat(page).getByTestId("conversation-status")).toHaveText("A request is waiting for you to approve or reject. The conversation is hidden until you answer.");
});

test("on a phone a request arriving while the New messages pill has the focus moves it to Show conversation", async ({ page }) => {
  // Review of #360: the pill sits beside the Messages region, inside what hides, and its focus went to the
  // page's body when a request arrived.
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page);
  await build(page, PLAIN);
  await expect(panel(page).getByTestId("needs-you")).toBeVisible({ timeout: 15_000 });
  await panel(page).getByRole("button", { name: "Open Assistant" }).click();
  await expect(card(page)).toBeVisible();
  await reject(page, card(page));
  const messages = chat(page).getByRole("region", { name: "Messages" });
  const box = chat(page).getByLabel("Message the assistant");
  // A conversation longer than its region, read from the top while new messages come in.
  for (let i = 0; i < 4; i++) {
    await box.fill("Make it more formal.");
    await chat(page).getByRole("button", { name: "Send" }).click();
    await expect(messages.getByText("Done: it now writes formally.")).toHaveCount(i + 1, { timeout: 10_000 });
  }
  await expect.poll(() => messages.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(100);
  await messages.evaluate((el) => el.scrollTo({ top: 0 }));
  await box.fill("Make it more formal.");
  await chat(page).getByRole("button", { name: "Send" }).click();
  const pill = chat(page).getByRole("button", { name: /New messages/ });
  await expect(pill).toBeVisible({ timeout: 10_000 });
  await pill.focus();
  await page.evaluate(() => (window as unknown as { __oafAskBeforeCall(subject: string, tool: string): void }).__oafAskBeforeCall("Approve agents.add_tool", "agents.add_tool"));
  await expect(card(page)).toBeVisible({ timeout: 15_000 });
  await settled(page);
  expect(await page.evaluate(() => document.activeElement?.tagName), "the focus is not dropped on the page's body").not.toBe("BODY");
  await expect(chat(page).getByRole("button", { name: "Show conversation" })).toBeFocused();
});

test("on a phone with text at 200 % the request keeps its floor and the sheet scrolls to it", async ({ page }) => {
  // oaf-ui#326 review: with large text the sheet's head alone fills most of the screen (#352). The request
  // keeps a floor (12rem, or 45 % of the view) instead of being squeezed to nothing (0 px before); the sheet
  // scrolls to reach its Approve and Reject.
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page);
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await build(page, PLAIN);
  await expect(panel(page).getByTestId("needs-you")).toBeVisible({ timeout: 15_000 });
  await panel(page).getByRole("button", { name: "Open Assistant" }).click();
  await expect(card(page)).toBeVisible();
  await settled(page);
  // The floor is min(12rem, 45dvh): 380 px here. The title runs to six lines and is read by scrolling the dock.
  // What is left of the screen under the head holds one button at a time: each is scrolled to and pressed.
  await expectRequestReadable(page, { minHeight: 0.45 * 844 - 1, wholeTitle: false, together: false });
});

test("beside the diagram a waiting request keeps the conversation, and the box gives it two rows", async ({ page }) => {
  // oaf-ui#326 sends the conversation away on the phone's sheet only: on a tall wide window the conversation
  // keeps its own height. The box cannot send while the request waits, so it gives it two of its four rows, as
  // on the phone (oaf-ui#352, the user's decision of 2026-12-30).
  await page.setViewportSize({ width: 1440, height: 900 });
  await visit(page);
  await build(page, PLAIN);
  await expect(card(page)).toBeVisible({ timeout: 15_000 });
  await settled(page);
  await expect(chat(page).getByTestId("conversation-away")).toHaveCount(0);
  await expect(chat(page).getByTestId("sticky-scroll")).toBeVisible();
  expect((await chat(page).getByTestId("sticky-scroll").boundingBox())!.height).toBeGreaterThanOrEqual(128);
  await expect(chat(page).getByLabel("Message the assistant")).toHaveAttribute("rows", "2");
  // Its "Waiting for you" link brings the card on screen and moves there: the dock keeps the card's whole height
  // in a wider panel (oaf-ui#352), so the title, the words, Approve and Reject show together.
  await chat(page).getByTestId("waiting-for-you").getByRole("button", { name: /^Test / }).click();
  await expect(card(page)).toBeFocused();
  await settled(page);
  await expectRequestInView(page);
  expect(await panel(page).getByTestId("builder-requests").evaluate((el) => el.scrollHeight > el.clientHeight + 1), "the dock scrolls on its own").toBe(false);
});

// ---- A short wide window (oaf-ui#352): the request keeps a floor and the panel's view scrolls ----

for (const [width, height, what] of [
  [844, 390, "a phone on its side"],
  [1280, 680, "a laptop"],
  [1024, 768, "a tablet on its side"],
] as const) {
  test(`on ${what} (${width} x ${height}) the request's title, words, Approve and Reject show without scrolling`, async ({ page }) => {
    // Before: the dock took what the conversation (8rem) and the box (four rows) left: 0, 61 and 89 px.
    await page.setViewportSize({ width, height });
    await visit(page);
    await build(page, PLAIN);
    await expect(card(page)).toBeVisible({ timeout: 15_000 });
    await settled(page);
    const measured = await expectRequestInView(page);
    test.info().annotations.push({ type: "dock", description: `${width}x${height}: dock ${measured.dock} px, card ${measured.card} px` });
    await expect(chat(page).getByLabel("Message the assistant")).toHaveAttribute("rows", "2");
    // One scroller holds the request: when the view scrolls, the dock does not scroll as well.
    const scrollers = await panel(page).getByTestId("builder-requests").evaluate((el) => {
      const view = el.closest(".oaf-panel-view")!;
      return { view: view.scrollHeight > view.clientHeight + 1, dock: el.scrollHeight > el.clientHeight + 1 };
    });
    expect(scrollers.view && scrollers.dock, "the dock scrolls inside a scrolling view").toBe(false);
  });
}

test("on a laptop with text at 200 % the request keeps its floor and its Approve and Reject show", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 680 });
  await visit(page);
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await build(page, PLAIN);
  await expect(card(page)).toBeVisible({ timeout: 15_000 });
  await settled(page);
  for (const name of ["Approve", "Reject"]) {
    const button = card(page).getByRole("button", { name });
    const box = (await button.boundingBox())!;
    expect(box.y >= 0 && box.y + box.height <= 680, `${name} is on screen`).toBe(true);
  }
  const title = (await card(page).getByRole("heading").first().boundingBox())!;
  expect(title.y >= 0 && title.y + Math.min(title.height, 40) <= 680, "the title starts on screen").toBe(true);
});

// ---- oaf-ui#405: text at 200 % in a short wide window (WCAG 1.4.10 Reflow): the request can be reached ----

const WORDS200 = [
  ["en", { panel: "Builder panel", name: /^Name/, description: /^Short description/, start: "Start with the assistant", approve: "Approve", reject: "Reject" }],
  ["es", { panel: "Panel del constructor", name: /^Nombre/, description: /^Descripción corta/, start: "Empezar con el asistente", approve: "Aprobar", reject: "Rechazar" }],
] as const;

/** The builder at 200 % text in a window of this size, with the assistant's first request waiting in the panel. */
async function buildAt200(page: Page, lang: "en" | "es", words: (typeof WORDS200)[number][1], width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto(`/ds-gallery.html?screens&assistant=ready&onboarded&agent_builder&theme=light&lang=${lang}&at=${encodeURIComponent("/agents/build")}`);
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  const modal = page.getByRole("dialog");
  await expect(modal).toBeVisible({ timeout: 15_000 });
  await modal.getByRole("textbox", { name: words.name }).fill("Refund answers");
  await modal.getByRole("textbox", { name: words.description }).fill(PLAIN);
  await modal.getByRole("button", { name: words.start }).click();
  await expect(canvas(page)).toBeVisible({ timeout: 15_000 });
  const region = page.getByRole("region", { name: words.panel });
  const request = region.getByTestId("approval-card");
  await expect(request).toBeVisible({ timeout: 15_000 });
  await settled(page);
  return { region, request, approve: request.getByRole("button", { name: words.approve }), reject: request.getByRole("button", { name: words.reject }) };
}

/** Whole where a person sees it, cut by no scroll around it, and a press on it lands on it. */
async function isWhole(target: Locator) {
  const seen = await seenOf(target);
  return seen.hit && seen.visibleHeight >= Math.min(seen.height, seen.roomHeight) - 0.5 && seen.visibleWidth >= Math.min(seen.width, seen.roomWidth) - 0.5;
}

// Windows a little taller than 844 x 390 at 200 % (up to about 720 px): the panel's content is at its floor there too, and
// the request must be on screen when it arrives, as it was on main (review of #414: it was left 2000 px down the panel).
for (const [lang, words] of WORDS200) {
  for (const [width, height] of [
    [844, 600],
    [844, 700],
    [1280, 600],
  ] as const) {
    test(`at ${width} x ${height} with text at 200 % (${lang}) the request and Approve are on screen when it arrives`, async ({ page }) => {
      const { request, approve, reject } = await buildAt200(page, lang, words, width, height);
      expect(await isWhole(approve), "Approve is whole with no scrolling").toBe(true);
      expect(await isWhole(reject), "Reject is whole with no scrolling").toBe(true);
      expect((await seenOf(request.getByRole("heading").first())).hit, "the request's title can be seen").toBe(true);
    });
  }
}

for (const [lang, words] of WORDS200) {
  test(`at 844 x 390 with text at 200 % (${lang}) the request, Approve and Reject can be reached by scrolling and by keyboard`, async ({ page }) => {
    // Before: the panel's head filled the window, the view under it had 0 px, and the page clipped its overflow.
    const { region, request, approve, reject } = await buildAt200(page, lang, words, 844, 390);
    const whole = isWhole;
    const view = region.getByRole("tabpanel");
    const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    const state = () =>
      page.evaluate(() => {
        const panelEl = document.querySelector<HTMLElement>(".oaf-rpanel")!;
        const viewEl = document.querySelector<HTMLElement>(".oaf-panel-view:not([hidden])")!;
        return {
          panelScroll: panelEl.scrollTop,
          panelRoom: panelEl.scrollHeight - panelEl.clientHeight,
          viewRoom: viewEl.scrollHeight - viewEl.clientHeight,
          viewHeight: viewEl.getBoundingClientRect().height,
          sideways: Math.max(panelEl.scrollWidth - panelEl.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        };
      });
    // The panel is the one scroller: it scrolls, and the view under the head does not scroll on its own, has room for
    // its floor (8 rem), and nothing runs sideways.
    const at = await state();
    test.info().annotations.push({ type: "view", description: `844x390 200 % ${lang}: the view is ${Math.round(at.viewHeight)} px, the panel scrolls ${Math.round(at.panelRoom)} px` });
    expect(at.panelRoom, "the panel scrolls").toBeGreaterThan(0);
    expect(at.viewHeight, "the view keeps its 8 rem floor").toBeGreaterThanOrEqual(8 * rem - 0.5);
    expect(at.viewRoom, "the view is not a second scroller").toBeLessThanOrEqual(1);
    expect(at.sideways, "nothing runs sideways").toBeLessThanOrEqual(0);
    const wheelUntilWhole = async (x: number, y: number) => {
      await page.mouse.move(x, y);
      for (let i = 0; i < 40 && !((await whole(approve)) && (await whole(reject))); i++) await page.mouse.wheel(0, 60);
    };
    // By scrolling, from the head: a wheel over the panel brings both buttons into view.
    const box = (await region.boundingBox())!;
    await wheelUntilWhole(box.x + box.width / 2, box.y + 60);
    expect(await whole(approve), "Approve is whole after scrolling over the head").toBe(true);
    expect(await whole(reject), "Reject is whole after scrolling over the head").toBe(true);
    // By scrolling, over the view with the panel half way: the wheel keeps moving the panel (it was trapped by a second
    // scroller, and Approve stayed off screen).
    await page.evaluate(() => {
      document.querySelector<HTMLElement>(".oaf-rpanel")!.scrollTop = 150;
    });
    expect(await whole(approve), "Approve starts off screen with the panel half way").toBe(false);
    const viewBox = (await view.boundingBox())!;
    const [over, panelBefore] = [{ x: viewBox.x + viewBox.width / 2, y: Math.min(viewBox.y + 40, 380) }, (await state()).panelScroll];
    await wheelUntilWhole(over.x, over.y);
    expect((await state()).panelScroll, "the wheel over the view moved the panel").toBeGreaterThan(panelBefore);
    expect(await whole(approve), "Approve is whole after scrolling over the view").toBe(true);
    expect(await whole(reject), "Reject is whole after scrolling over the view").toBe(true);
    // By keyboard, from the top: the panel and the view at 0, focus on the card, Tab to Approve, and focus can be seen.
    await page.evaluate(() => {
      document.querySelector<HTMLElement>(".oaf-rpanel")!.scrollTop = 0;
      document.querySelectorAll<HTMLElement>(".oaf-panel-view").forEach((el) => (el.scrollTop = 0));
    });
    expect(await whole(approve), "Approve is off screen before Tab").toBe(false);
    await request.focus();
    let focused = false;
    for (let i = 0; i < 20 && !focused; i++) {
      await page.keyboard.press("Tab");
      focused = await page.evaluate((name) => (document.activeElement as HTMLElement | null)?.textContent?.trim() === name, words.approve);
    }
    expect(focused, "Tab reaches Approve").toBe(true);
    expect(await whole(approve), "the focused Approve can be seen").toBe(true);
  });
}

// ---- Review of #399: focus is never hidden under the sticky actions, and a refused publish ends Publishing… ----

for (const [width, height] of [
  [844, 390],
  [1280, 680],
] as const) {
  test(`at ${width} x ${height} the keyboard focus inside the request never hides under Approve and Reject`, async ({ page }) => {
    // WCAG 2.4.11 Focus Not Obscured: with the dock at its whole height the panel's view scrolls, and focus moved
    // there must land clear of the sticky actions (36 of 36 px were hidden before).
    await page.setViewportSize({ width, height });
    await visit(page);
    await build(page, PLAIN);
    await expect(card(page)).toBeVisible({ timeout: 15_000 });
    await settled(page);
    await card(page).focus();
    let walked = 0;
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const where = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        const card = el?.closest("[data-testid=approval-card]");
        const actions = card?.querySelector("[data-sticky-actions]");
        if (!el || !card || !actions) return null;
        if (actions.contains(el)) return { inActions: true, hidden: 0 };
        const [r, a] = [el.getBoundingClientRect(), actions.getBoundingClientRect()];
        return { inActions: false, hidden: Math.max(0, Math.min(r.bottom, a.bottom) - Math.max(r.top, a.top)) };
      });
      if (!where || where.inActions) break;
      walked += 1;
      expect(where.hidden, `focus stop ${walked} hidden under the actions`).toBe(0);
    }
    expect(walked, "the walk reached controls inside the card").toBeGreaterThan(0);
  });
}

test("a publish the platform refuses ends Publishing…, says why, and offers Publish again", async ({ page }) => {
  // oaf-api rolls a refused publish back and leaves its approval approved and unused (a retry after a fix may use
  // it): that unused approval must not hold Publishing… for ever.
  await visit(page);
  await build(page, PLAIN);
  await expect(card(page)).toContainText("Test", { timeout: 15_000 });
  await card(page).getByRole("button", { name: "Approve" }).click();
  await expect(card(page)).toContainText("Publish", { timeout: 15_000 });
  await page.evaluate(() => (window as unknown as { __oafRefusePublish(code: string): void }).__oafRefusePublish("agent.tests_failed"));
  await card(page).getByRole("button", { name: "Approve" }).click();
  const last = panel(page).getByTestId("builder-last-step");
  await expect(last).toContainText("Last step was refused", { timeout: 10_000 });
  await expect(last.getByTestId("builder-last-step-reason")).toHaveText("The agent's tests did not pass, so it was not published.");
  await expect(panel(page).getByTestId("builder-publishing")).toHaveCount(0);
  await expect(panel(page).getByTestId("save-state")).toHaveAttribute("data-state", "saved");
  await expect(panel(page).getByTestId("builder-publish")).toBeVisible();
});
