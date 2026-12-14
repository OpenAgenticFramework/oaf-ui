// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent builder's split view (Phase 3 Task 8c, oaf-ui#20) in a real browser, against `FakeApi`
 * through the development harness. The fake's assistant creates the agent and writes its
 * instructions; an inbox agent in a workspace with no Gmail connection pauses for one through a
 * pending action, then it asks for a test run and for publish, each approved by the person.
 * `window.__oafAgentAssistantCalls()` is every API call its run made.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const PLAIN = "Answer questions about our refund policy.";
const INBOX = "Sort the support inbox by urgency.";

async function visit(page: Page, query = "theme=light") {
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&agent_builder&${query}&at=${encodeURIComponent("/agents/build")}`);
  await expect(page.locator("#main")).toBeVisible();
}

const main = (page: Page) => page.locator("#main");
const pane = (page: Page, name: "chat" | "log" | "main") => main(page).locator(`[data-pane="${name}"]`);
const calls = (page: Page) => page.evaluate(() => (window as unknown as { __oafAgentAssistantCalls(): { tool: string; operation: string; path: string }[] }).__oafAgentAssistantCalls());
/**
 * Every call the log accounts for, in order: a line of consecutive repeated calls stands for each.
 * Held to the **paths** the run called, because no event on its stream names the operation (oaf-ui#57).
 */
const shownPaths = (lines: Locator) => lines.evaluateAll((els) => els.flatMap((el) => ((el as HTMLElement).dataset.paths ?? "").split(" ").filter(Boolean)));

async function build(page: Page, sentence: string) {
  await main(page).getByLabel("What should the agent do?").fill(sentence);
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(main(page).getByTestId("split-panes")).toBeVisible();
}

async function approve(page: Page, card: Locator) {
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

test("split_view_three_panes_animate_and_respect_reduced_motion", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  for (const name of ["chat", "log", "main"] as const) await expect(pane(page, name)).toBeVisible();
  await expect(main(page).getByRole("region", { name: "Conversation with the assistant" }).first()).toBeVisible();
  await expect(main(page).getByRole("region", { name: "The agent" })).toBeVisible();
  const animation = (name: string) => pane(page, name as "chat").evaluate((el) => getComputedStyle(el).animationName);
  expect(await animation("main")).not.toBe("none");

  // test_animation_off_under_prefers_reduced_motion
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page);
  await build(page, PLAIN);
  for (const name of ["chat", "log", "main"]) expect(await animation(name)).toBe("none");
});

test("every_log_line_maps_to_one_api_call", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  const lines = pane(page, "log").getByTestId("builder-log-line");
  await expect.poll(async () => (await shownPaths(lines)).length === (await calls(page)).length && (await lines.count()) > 0).toBe(true);
  const shown = await shownPaths(lines);
  expect(shown).toEqual((await calls(page)).map((c) => c.path));
});

test("approval_card_shows_platform_diff_and_publishes_once", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  // The test request first; nothing runs until the person says so.
  let card = pane(page, "main").getByTestId("approval-card");
  await expect(card).toContainText("Test Answer questions about our refund policy");
  expect((await calls(page)).map((c) => c.operation)).not.toContain("startAgentTestRun");
  await approve(page, card);
  await expect.poll(async () => (await calls(page)).map((c) => c.operation)).toContain("startAgentTestRun");

  const published = pane(page, "main").locator("dt", { hasText: "Published version" }).locator("xpath=following-sibling::dd[1]");
  await expect(published).toHaveText("Not published");

  // Then publish, with the diff exactly as the service rendered it.
  card = pane(page, "main").getByTestId("approval-card");
  await expect(card).toContainText("Publish");
  await expect(card.getByTestId("approval-diff")).toContainText("Now: You help with this: Answer questions about our refund policy.");
  await expect(card.getByTestId("approval-diff")).not.toContainText("->");
  expect((await calls(page)).map((c) => c.operation)).not.toContain("publishAgent");
  await approve(page, card);
  await expect.poll(async () => (await calls(page)).filter((c) => c.operation === "publishAgent").length).toBe(1);
  await expect(pane(page, "main").getByTestId("approval-card")).toHaveCount(0);
  await expect(pane(page, "main").getByRole("navigation", { name: "Next steps" })).toBeVisible();
  // The panel says so by itself, with no reload (OpenAgenticFramework#54).
  await expect(published).toHaveText("1");
  // Published once: no second publish call however long the view stays open.
  await page.waitForTimeout(1500);
  expect((await calls(page)).filter((c) => c.operation === "publishAgent")).toHaveLength(1);
});

test("missing_connection_pauses_and_shows_inline_setup", async ({ page }) => {
  await visit(page);
  await build(page, INBOX);
  const setup = pane(page, "main").getByTestId("inline-connection-setup");
  await expect(setup).toContainText("Connect an account");
  // Paused: the profile and any other request wait behind the connection.
  await expect(pane(page, "main").getByRole("heading", { name: "Connect Gmail" })).toBeVisible();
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
  await expect(pane(page, "main").getByTestId("inline-connection-setup")).toHaveCount(0);
  await expect(pane(page, "main").getByTestId("approval-card")).toContainText("Test Sort the support inbox by urgency");
  expect((await calls(page)).map((c) => c.tool)).toContain("agents.add_tool");
});

test("hand_edit_visible_to_assistant_next_turn", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  const profile = pane(page, "main");
  // The agent's panel is held while a request waits (#624): say no to the test first.
  await reject(page, profile.getByTestId("approval-card"));
  await expect(profile.getByTestId("busy-panel")).toHaveAttribute("data-busy", "no");
  const edit = profile.getByRole("button", { name: "Edit" });
  if (await edit.isVisible()) await edit.click();
  await profile.getByLabel("Instructions").fill("Only answer in one sentence.");
  await profile.getByRole("button", { name: "Save changes" }).click();
  await expect(profile.getByRole("button", { name: "Save changes" })).toBeDisabled();

  const chat = pane(page, "chat");
  await chat.getByLabel("Message the assistant").fill("What are the instructions now?");
  await chat.getByRole("button", { name: "Send" }).click();
  await expect(chat).toContainText("The agent's instructions are now: Only answer in one sentence.");
  expect((await calls(page)).map((c) => c.operation)).toContain("getAgent");
});

test("the chat stays usable after the build: make it more formal", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  const chat = pane(page, "chat");
  await expect(pane(page, "main").getByTestId("approval-card")).toBeVisible();
  await chat.getByLabel("Message the assistant").fill("Make it more formal.");
  await chat.getByRole("button", { name: "Send" }).click();
  await expect(chat).toContainText("Done: it now writes formally.");
  await expect(pane(page, "main").getByLabel("Guidelines")).toHaveValue("Write formally.");
});

test("an Approve held across a read of the open requests is one press, and one answer (oaf-ui#121)", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  const card = pane(page, "main").getByTestId("approval-card").first();
  await expect(card).toBeVisible();
  const action = await card.getAttribute("data-action");
  const pendingRequests = () => page.evaluate(() => (window as unknown as { __oafPendingRequests(): { reads: number; answers: string[] } }).__oafPendingRequests());

  // Down on the card's Approve, a read of the open requests (the card drawn again from it), then up.
  const approve = card.getByRole("button", { name: "Approve", exact: true });
  await approve.hover();
  const before = (await pendingRequests()).reads;
  await page.mouse.down();
  await expect.poll(async () => (await pendingRequests()).reads, { timeout: 10_000 }).toBeGreaterThan(before);
  await page.mouse.up();
  // One press opens the answer dialog. No answer is sent until the dialog's own Approve.
  const dialog = page.getByRole("dialog", { name: "Approve this?" });
  await expect(dialog).toBeVisible();
  expect((await pendingRequests()).answers).toEqual([]);

  // With the dialog open the card behind it is hidden from the accessibility tree, so the same
  // role query a script would use names the dialog's Approve, and only it.
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(1);
  await dialog.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(pane(page, "main").locator(`[data-action="${action}"]`)).toHaveCount(0);
  expect((await pendingRequests()).answers).toEqual([`/v1/pending-actions/${action}/approve`]);
});

test("keyboard walk: start page to the split view", async ({ page }) => {
  await visit(page);
  const describe = main(page).getByLabel("What should the agent do?");
  await main(page).getByRole("combobox", { name: "Specialisation" }).focus();
  await page.keyboard.press("Tab");
  await expect(describe).toBeFocused();
  await page.keyboard.type(PLAIN);
  await page.keyboard.press("Tab");
  await expect(main(page).getByRole("button", { name: "Start building" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(main(page).getByTestId("split-panes")).toBeVisible();
  const card = pane(page, "main").getByTestId("approval-card");
  await card.getByRole("button", { name: "Approve" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (m15-builder, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await visit(page, `theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} start`).toEqual([]);
    await build(page, INBOX);
    await expect(pane(page, "main").getByTestId("inline-connection-setup")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} paused for a connection`).toEqual([]);
    await pane(page, "main").getByRole("button", { name: "I already connected it" }).click();
    await expect(pane(page, "main").getByTestId("connection-not-connected")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} connection request refused`).toEqual([]);
  });
}

// ---- OpenAgenticFramework#600: the chat holds the conversation, the log holds the steps ---------

test("a tool-using turn reads as the message, one steps line and the reply, with no step in the chat", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  const chat = pane(page, "chat");
  await expect(chat.getByText(/^I built "/)).toBeVisible();
  const entries = chat.locator("ol > li");
  await expect(entries).toHaveCount(3);
  await expect(entries.nth(0)).toContainText(PLAIN);
  await expect(entries.nth(1)).toHaveAttribute("data-testid", "assistant-steps");
  await expect(entries.nth(2)).toContainText(/I built "/);
  await expect(chat.getByTestId("assistant-tool-call")).toHaveCount(0);
  await expect(chat.getByText(/Took a step/)).toHaveCount(0);
  const n = (await calls(page)).length;
  await expect(entries.nth(1)).toContainText(`${n} steps`);

  // "Show" brings the log into view and puts focus on it.
  await entries.nth(1).getByRole("button", { name: `Show the ${n} steps in the log` }).click();
  await expect(pane(page, "log").getByRole("heading", { name: "What the assistant did" })).toBeFocused();
});

test("an approval is a line saying what was approved, never a 'You' message holding JSON", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  await approve(page, pane(page, "main").getByTestId("approval-card"));
  const chat = pane(page, "chat");
  await expect(chat.getByTestId("assistant-approval")).toHaveText(/^You approved: Test Answer questions about our refund policy/);
  await expect(chat.getByText(/approved_action_id/)).toHaveCount(0);
  await expect(chat.locator('li[data-role="user"]')).toHaveCount(1);
});

test("no tool id appears anywhere in the builder, and repeated steps are one log line", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  await approve(page, pane(page, "main").getByTestId("approval-card"));
  await expect(pane(page, "chat").getByText(/^The test passed\./)).toBeVisible();
  const shown = await page.locator("#main").innerText();
  for (const tool of new Set((await calls(page)).map((c) => c.tool))) expect(shown, tool).not.toContain(tool);

  // The fake's run reads the agent on each later message: three in a row are one "×3" line.
  const chat = pane(page, "chat");
  for (let i = 0; i < 3; i++) {
    await chat.getByLabel("Message the assistant").fill(`What are the instructions now? (${i + 1})`);
    await chat.getByRole("button", { name: "Send" }).click();
    await expect(chat.locator('li[data-role="user"]')).toHaveCount(i + 2);
    await expect(chat.getByText("The agent's instructions are now:", { exact: false })).toHaveCount(i + 1);
  }
  await expect(pane(page, "log").getByTestId("builder-log-line").last().locator("span").first()).toHaveText("Read the agent again ×3");
});

test("the builder with its new chat lines is axe-clean", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  await approve(page, pane(page, "main").getByTestId("approval-card"));
  await expect(pane(page, "chat").getByTestId("assistant-approval")).toBeVisible();
  await settled(page);
  expect(await axe(page, "#main")).toEqual([]);
});

// ---- OpenAgenticFramework#600, second Done-when: fixed-height panels that scroll on their own ----

const flood = (page: Page, n: number) => page.evaluate((count) => (window as unknown as { __oafFloodBuild(n: number): void }).__oafFloodBuild(count), n);
const area = (page: Page, name: "chat" | "log") => pane(page, name).getByTestId("sticky-scroll");
const scrollTop = (l: Locator) => l.evaluate((el) => el.scrollTop);
const atEnd = (l: Locator) => l.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight <= 24);

test("after 50+ entries the page keeps its height, and the chat and the log scroll on their own", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  await expect(pane(page, "chat").getByText(/^I built "/)).toBeVisible();
  // The agent's own pane can still be drawing (its sections load on their own), and its height is
  // not this test's: what the entries may not grow is the two panels, and so the page beyond that.
  // Read in one go: read one after another, the agent's pane could finish drawing between the page's
  // height and its own, and the page then seemed to grow by something no pane had.
  const panes = () =>
    page.evaluate(() => {
      const h = (name: string) => Math.round(document.querySelector(`#main [data-pane="${name}"]`)!.getBoundingClientRect().height);
      return { page: document.documentElement.scrollHeight, chat: h("chat"), log: h("log"), main: h("main") };
    });
  const before = await panes();

  await flood(page, 60);
  await expect(pane(page, "chat").getByText("Working on it, step 60.")).toBeVisible();
  await expect.poll(async () => (await pane(page, "log").getByTestId("builder-log-line").count()) > 50).toBe(true);
  const after = await panes();
  expect(after.chat).toBe(before.chat);
  expect(after.log).toBe(before.log);
  // Whatever the page grew by is the agent's pane, not 60 messages and 60 steps.
  expect(after.page - before.page).toBe(Math.max(0, after.main - before.main));

  // Each panel overflows inside itself, and sits at its newest entry.
  for (const name of ["chat", "log"] as const) {
    expect(await area(page, name).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await expect.poll(() => atEnd(area(page, name))).toBe(true);
  }
  // The answer box stays on screen.
  await expect(pane(page, "chat").getByLabel("Message the assistant")).toBeInViewport();

  // Scrolling one does not scroll the other.
  const logTop = await scrollTop(area(page, "log"));
  await area(page, "chat").evaluate((el) => (el.scrollTop = 0));
  expect(await scrollTop(area(page, "chat"))).toBe(0);
  expect(await scrollTop(area(page, "log"))).toBe(logTop);

  // Scrolled up, a new entry does not pull the reader down: a pill says it arrived, and takes them there.
  await area(page, "log").evaluate((el) => (el.scrollTop = 0));
  await area(page, "log").dispatchEvent("scroll");
  await area(page, "chat").dispatchEvent("scroll");
  await flood(page, 2);
  await expect(pane(page, "chat").getByRole("button", { name: "New messages" })).toBeVisible();
  await expect(pane(page, "log").getByRole("button", { name: "New steps" })).toBeVisible();
  expect(await scrollTop(area(page, "chat"))).toBe(0);
  expect(await scrollTop(area(page, "log"))).toBe(0);
  await pane(page, "chat").getByRole("button", { name: "New messages" }).click();
  await expect.poll(() => atEnd(area(page, "chat"))).toBe(true);
  await expect(pane(page, "chat").getByRole("button", { name: "New messages" })).toHaveCount(0);
  const last = await panes();
  expect(last.chat).toBe(before.chat);
  expect(last.log).toBe(before.log);


  // The page opened again on that long history starts at the newest entry, in both panels.
  const at = new URL(page.url()).pathname;
  const go = (to: string) =>
    page.evaluate((path) => {
      window.history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, to);
  // Away first, and drawn there, so the builder really mounts again rather than staying as it was.
  await go("/agents");
  await expect(main(page).getByTestId("split-panes")).toHaveCount(0);
  await go(at);
  await expect(pane(page, "chat").getByText("Working on it, step 60.")).toBeAttached();
  for (const name of ["chat", "log"] as const) await expect.poll(() => atEnd(area(page, name))).toBe(true);

  await settled(page);
  expect(await axe(page, "#main")).toEqual([]);
});

// ---- OpenAgenticFramework#610: "Build and publish without asking" beside the buttons that send --

test("on the start form, the switch beside Start building gives a build with no cards, publish included", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&agent_builder&theme=light&at=${encodeURIComponent("/agents/build")}`);
  const main = page.locator("#main");
  await expect(main.getByRole("button", { name: "Start building" })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByTestId("build-switch")).toHaveCount(1);
  await main.getByLabel("What should the agent do?").fill(PLAIN);
  await main.getByTestId("build-switch").check();
  await main.getByRole("button", { name: "Start building" }).click();
  await expect(main.getByTestId("split-panes")).toBeVisible();

  // The run went on by the build's rule: published, and not one card on the way.
  await expect.poll(async () => (await calls(page)).filter((c) => c.operation === "publishAgent").length).toBe(1);
  await expect(pane(page, "main").getByTestId("approval-card")).toHaveCount(0);
  // In the builder it is beside Send, once, and on.
  await expect(main.getByTestId("build-switch")).toHaveCount(1);
  await expect(main.getByTestId("build-switch")).toBeChecked();
  await expect(pane(page, "chat").getByTestId("build-switch")).toBeVisible();
  await settled(page);
  expect(await axe(page, "#main")).toEqual([]);
});

test("in the chat, flipping the switch beside Send changes what the next turn does", async ({ page }) => {
  await visit(page);
  await build(page, PLAIN);
  // Off: the build asks to test, and the switch beside Send says so.
  const card = pane(page, "main").getByTestId("approval-card");
  await expect(card).toContainText("Test");
  const toggle = pane(page, "chat").getByTestId("build-switch");
  await expect(toggle).not.toBeChecked();
  await expect(page.locator("#main").getByTestId("build-switch")).toHaveCount(1);
  // On, then the test approved: the next request, publish, is answered by the switch, not a card.
  // A click, not check(): the box shows the server's answer, which arrives a moment later.
  await toggle.click();
  await expect(toggle).toBeChecked();
  await approve(page, card);
  await expect.poll(async () => (await calls(page)).filter((c) => c.operation === "publishAgent").length).toBe(1);
  await expect(pane(page, "main").getByTestId("approval-card")).toHaveCount(0);
});

// ---- OpenAgenticFramework#624: the agent's panel is held while the assistant works on it --------

test("while a turn runs the agent's panel is held, its approval card stays usable, and it frees after", async ({ page }) => {
  // The "filled in" line fades in with each re-read. One arriving after `settled` was checked for contrast
  // at the start of its fade.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page);
  await build(page, PLAIN);
  const busy = pane(page, "main").getByTestId("busy-panel");
  // The build asked to test: held, saying why, and the card above it is not held.
  await expect(busy).toHaveAttribute("data-busy", "approval");
  await expect(pane(page, "main").getByTestId("busy-status")).toHaveText("Waiting for your approval");

  // A field in the held panel takes no typing: a real click and keys change nothing.
  const field = busy.getByLabel("Instructions");
  const before = await field.inputValue();
  const box = await field.boundingBox();
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.type("typed into a held panel");
  expect(await field.inputValue()).toBe(before);
  expect(await field.evaluate((el) => el.closest("[inert]") !== null)).toBe(true);

  // Approve still works, twice, and then nothing holds the panel any more.
  await approve(page, pane(page, "main").getByTestId("approval-card"));
  await expect(pane(page, "main").getByTestId("approval-card")).toContainText("Publish");
  await approve(page, pane(page, "main").getByTestId("approval-card"));
  await expect(busy).toHaveAttribute("data-busy", "no");
  await expect(pane(page, "main").getByTestId("busy-status")).toHaveCount(0);
  expect(await field.evaluate((el) => el.closest("[inert]") !== null)).toBe(false);
  // The publish's own re-read: the profile shows it.
  await expect(busy.getByText("Published", { exact: true }).first()).toBeVisible();
  await settled(page);
  expect(await axe(page, "#main")).toEqual([]);
});

test("a turn still being written holds the panel as working, and the reply frees it", async ({ page }) => {
  await visit(page, "theme=light&turn_ms=2500");
  await build(page, PLAIN);
  const busy = pane(page, "main").getByTestId("busy-panel");
  // No request left, and no turn owed: free.
  await reject(page, pane(page, "main").getByTestId("approval-card"));
  await expect(busy).toHaveAttribute("data-busy", "no", { timeout: 10_000 });
  // A message whose turn is written only after a while: held as working until the reply lands.
  await pane(page, "chat").getByLabel("Message the assistant").fill("Make it more formal.");
  await pane(page, "chat").getByRole("button", { name: "Send" }).click();
  await expect(busy).toHaveAttribute("data-busy", "working");
  await expect(pane(page, "main").getByTestId("busy-status")).toHaveText("The assistant is working on this…");
  // The chat stays usable meanwhile.
  await expect(pane(page, "chat").getByLabel("Message the assistant")).toBeEditable();
  await expect(busy).toHaveAttribute("data-busy", "no", { timeout: 10_000 });
});
