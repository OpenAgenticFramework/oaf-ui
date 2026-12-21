// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The tests panel, testing in the panel's Chat (slice C3c: never in a modal) and publish with failing
 * tests in a real browser (oaf-ui#18), against `FakeApi` through the development harness, at the
 * screens' real intervals.
 *
 * `?agent_tests` plants "Tested bot", a draft nobody holds, with a saved test that fails and one
 * whose reviewer assertion is unavailable; with `&run_tools` it has the tools its runs call, and
 * `&run_step_ms=N` slows each step of a run so it is seen working.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, AXE_SWEEP_BUDGET_MS, inTheme, openSection, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function openTests(page: Page, query = "&theme=light") {
  await page.goto(`${HARNESS}?screens&providers&agent_tests&at=${encodeURIComponent("/agents")}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.locator("#main").getByRole("link", { name: "Tested bot" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tested bot" })).toBeVisible();
  // Opening a draft takes no lock (oaf-ui#112): the first change does (slice C3b), and a draft opens on Edit.
  await expect(page.getByTestId("autosave-hint")).toBeVisible();
  await openSection(page, "Tests");
}

/** The draft's conversation in the panel's Chat. */
const draftChat = (page: Page) => page.getByTestId("chat-draft");

test("test_lands_in_chat_on_draft_with_the_message_ready_and_no_dialog", async ({ page }) => {
  await openTests(page);
  await page.getByRole("tabpanel", { name: "Tests" }).getByRole("button", { name: "Test", exact: true }).click();
  await expect(page.getByRole("tab", { name: /^Chat/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(draftChat(page).getByTestId("composer-target")).toHaveText("To: Draft");
  await expect(draftChat(page).getByLabel("Your message")).toBeFocused();
  // Nothing was sent by itself.
  await expect(page.getByTestId("draft-turn")).toHaveCount(0);
});

test("a_draft_run_streams_inline_with_steps_moves_on_the_diagram_and_saves_as_a_test", async ({ page }) => {
  test.setTimeout(60_000);
  await openTests(page, "&theme=light&run_tools&run_step_ms=900");
  await page.getByRole("tabpanel", { name: "Tests" }).getByRole("button", { name: "Test", exact: true }).click();
  await draftChat(page).getByLabel("Your message").fill("Where is my order?");
  await page.keyboard.press("Control+Enter");
  const turn = page.getByTestId("draft-turn");
  // Live: Working, its steps in the turn, and the diagram marks where the run is.
  await expect(turn.getByTestId("live-run").locator('[data-state="running"]').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.oaf-ad__node[data-run="live"]')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator('.oaf-ad__line[data-run="live"]')).toHaveCount(1);
  await expect(page.getByTestId("edge-flow")).toHaveCount(1);
  await expect(turn.getByTestId("draft-step").first()).toBeVisible({ timeout: 15_000 });
  // Done: the answer, nothing works any more, and the path it took stays marked: the way in and the ways out.
  // Each tool it calls has a pair of lines, the call and the result, and with the run over neither is the moment:
  // both are dim, except a result that came back failed, which stays red.
  await expect(turn.getByTestId("run-answer")).toContainText("Re: Where is my order?", { timeout: 30_000 });
  await expect(turn.getByTestId("live-run")).toHaveAttribute("aria-busy", "false", { timeout: 30_000 });
  await expect(turn.getByTestId("live-run").getByText("Done", { exact: true }).first()).toBeVisible();
  await expect(page.locator('.oaf-ad__node[data-run="live"]')).toHaveCount(0);
  await expect(page.getByTestId("edge-flow")).toHaveCount(0);
  expect(await page.locator('g:not([data-pair]) > .oaf-ad__line[data-run="run"]').count()).toBeGreaterThanOrEqual(3);
  const calls = await page.locator('g[data-pair="call"]').count();
  expect(calls).toBeGreaterThan(0);
  await expect(page.locator('g[data-pair="result"]')).toHaveCount(calls);
  await expect(page.locator('g[data-pair] > .oaf-ad__line[data-moment]')).toHaveCount(0);
  await expect(page.locator('g[data-pair] > .oaf-ad__line[data-run="live"]')).toHaveCount(0);
  await expect(page.locator('g[data-pair="result"] > .oaf-ad__line[data-run="failed"]')).toHaveCount(1);
  await expect(page.locator('g[data-pair] > .oaf-ad__line:not([data-run]):not([data-dim="true"])')).toHaveCount(0);
  // The way to the whole trace.
  await expect(turn.getByRole("link", { name: "Open the run" })).toHaveAttribute("href", /^\/runs\//);
  // A step's details open in place (already open for whoever chose technical details).
  const tool = turn.getByTestId("trace-tool").first();
  const toggle = tool.getByRole("button", { name: /details/ });
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  await expect(tool.locator("pre")).toBeVisible();

  await turn.getByRole("button", { name: "Save as test" }).click();
  await expect(turn.getByText(/Saved as Test \d+\./)).toBeVisible();
  await openSection(page, "Tests");
  await expect(page.getByTestId("saved-test")).toHaveCount(3);
  await expect(page.getByTestId("saved-test").last()).toContainText("Where is my order?");
});

test("run_in_chat_sends_a_saved_test_to_the_draft", async ({ page }) => {
  await openTests(page);
  await page.getByRole("button", { name: "Run in Chat: Says hello" }).click();
  await expect(page.getByRole("tab", { name: /^Chat/ })).toHaveAttribute("aria-selected", "true");
  const turn = page.getByTestId("draft-turn");
  await expect(turn).toHaveCount(1);
  await expect(turn).toContainText("Hi");
  await expect(turn.getByTestId("run-answer")).toContainText("Re: Hi", { timeout: 30_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("new_test_is_a_form_in_place_that_saves", async ({ page }) => {
  await openTests(page);
  await page.getByRole("button", { name: "New test" }).click();
  const form = page.getByRole("region", { name: "New test" });
  await expect(form).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await form.getByLabel(/^Name/).fill("Order status");
  await form.getByLabel("Message").fill("Where is order 42?");
  await form.getByLabel("Text it must contain").fill("42");
  await form.getByRole("button", { name: "Save test" }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole("button", { name: "New test" })).toBeFocused();
  await expect(page.getByTestId("saved-test").filter({ hasText: "Order status" })).toBeVisible();
});

test("publish_blocked_then_override_with_reason", async ({ page }) => {
  await openTests(page);
  // Publish asks once (oaf-ui#145, N6); failing tests turn that same step into the reason it needs.
  await page.getByRole("button", { name: "Publish" }).click();
  await page.getByTestId("publish-step").getByRole("button", { name: "Publish" }).click();
  const dialog = page.getByRole("dialog", { name: "Publish with failing tests?" });
  await expect(dialog.getByRole("list", { name: "Failing tests" })).toContainText("Says hello");
  await expect(dialog.getByRole("list", { name: "Failing tests" })).toContainText("Friendly tone");
  await dialog.getByRole("button", { name: "Publish anyway" }).click();
  await expect(dialog.getByText("Give a reason to publish anyway.")).toBeVisible();
  await dialog.getByLabel("Why publish anyway?").fill("Greeting copy changes next week.");
  await dialog.getByRole("button", { name: "Publish anyway" }).click();
  await expect(dialog).toBeHidden();
  // Published: the panel is back on Chat, now with the published version to talk to.
  await expect(page.getByRole("radiogroup", { name: "Send messages to" }).getByRole("radio", { name: "Published v1" })).toBeChecked();
  const override = await page.evaluate(() => (window as unknown as { __oafPublishOverride(): { reason: string; failing: string[] } }).__oafPublishOverride());
  expect(override.reason).toBe("Greeting copy changes next week.");
  expect(override.failing).toHaveLength(2);
});

test("reviewer_assertion_shows_as_unavailable", async ({ page }) => {
  await openTests(page);
  const row = page.getByTestId("saved-test").filter({ hasText: "Friendly tone" });
  await expect(row.getByText("A reviewer agent judges (unavailable for now)")).toBeVisible();
});

test("test_tests_panel_passes_axe_and_the_keyboard", async ({ page }) => {
  test.setTimeout(AXE_SWEEP_BUDGET_MS);
  for (const theme of ["light", "dark"] as const) {
    await openTests(page, `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(page.getByTestId("saved-test")).toHaveCount(2);
    await settled(page);
    expect(await axe(page), `${theme} tests tab`).toEqual([]);

    await page.getByRole("button", { name: "Edit Says hello" }).click();
    await expect(page.getByRole("region", { name: "Edit test" })).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} test editor`).toEqual([]);
    await page.getByRole("region", { name: "Edit test" }).getByRole("button", { name: "Cancel" }).click();

    // Testing is the panel's Chat: the run with its steps, inline.
    await page.getByRole("tabpanel", { name: "Tests" }).getByRole("button", { name: "Test", exact: true }).click();
    await draftChat(page).getByLabel("Your message").fill("Hi");
    await page.keyboard.press("Control+Enter");
    await expect(page.getByTestId("draft-turn").getByTestId("run-answer")).toBeVisible({ timeout: 30_000 });
    await settled(page);
    expect(await axe(page), `${theme} test run in Chat`).toEqual([]);
    await openSection(page, "Tests");

    await page.getByRole("button", { name: "Publish" }).click();
    const step = page.getByTestId("publish-step");
    await expect(step).toBeVisible();
    await settled(page);
    expect(await axe(page, "[role=dialog]"), `${theme} publish step`).toEqual([]);
    await step.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByRole("dialog", { name: "Publish with failing tests?" })).toBeVisible();
    await settled(page);
    expect(await axe(page, "[role=dialog]"), `${theme} publish dialog`).toEqual([]);
    await page.keyboard.press("Escape");
  }

  // Keyboard: Test lands in the composer, which sends without a pointer.
  await openTests(page);
  await page.getByRole("tabpanel", { name: "Tests" }).getByRole("button", { name: "Test", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(draftChat(page).getByLabel("Your message")).toBeFocused();
  await page.keyboard.type("Hello there");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByTestId("draft-turn").getByTestId("run-answer")).toContainText("Re: Hello there", { timeout: 30_000 });
});
