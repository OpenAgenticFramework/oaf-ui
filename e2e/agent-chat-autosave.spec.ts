// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One Chat for the published version and the draft, and autosave** (slice C3b) in a real browser, over
 * `FakeApi` through the development harness, at the screen's real timings (800 ms pause, 30 s renewal,
 * 2.5 s viewer poll):
 *
 * - the Chat target "Published v1 | Draft", remembered across a reload, the suggestion coming from Edit,
 *   and a message to the draft as one live test run;
 * - autosave's states in the panel head: Saving… → All changes saved, Not saved: fix the marked field,
 *   Offline, will retry (and back), Conflict with Keep mine, and the lock lost with the change kept;
 * - axe in both themes on the draft conversation and on the conflict.
 *
 * `?profile` plants "Invoice reader" (Bruno Díaz is editing it), "Open draft" (nobody holds it) and
 * "Triage bot" (published). `__oafNetworkDown`, `__oafSaveBehind` and `__oafLockAs` act behind the screen.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, openSection, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function openAgent(page: Page, name: string, query = "&theme=light") {
  await page.goto(`${HARNESS}?screens&providers&profile&at=${encodeURIComponent("/agents")}${query}`);
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

const saveState = (page: Page) => page.getByTestId("save-state");
const target = (page: Page) => page.getByRole("radiogroup", { name: "Send messages to" });
const behind = <T extends unknown[]>(page: Page, hook: string, ...args: T) =>
  page.evaluate(([name, values]) => (window as unknown as Record<string, (...a: unknown[]) => void>)[name as string](...(values as unknown[])), [hook, args] as const);

test("chat_target_is_published_or_draft_remembered_and_a_draft_message_is_one_live_test_run", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Triage bot");
  await expect(target(page).getByRole("radio", { name: "Published v1" })).toBeChecked();
  await expect(page.getByTestId("composer-target")).toHaveText("To: Published v1");
  await target(page).getByText("Draft", { exact: true }).click();
  const draftBox = page.getByRole("form", { name: "Message the Triage bot draft" });
  await expect(draftBox).toHaveAttribute("data-target", "draft");
  await expect(draftBox.getByTestId("composer-target")).toHaveText("To: Draft");
  await expect(page.getByTestId("draft-memory")).toHaveText("Doesn't remember earlier messages: each message stands on its own.");

  // Remembered for this agent: opened again, it is on Draft.
  await openAgent(page, "Triage bot");
  await expect(target(page).getByRole("radio", { name: "Draft" })).toBeChecked();

  // Enter (or ⌘/Ctrl+Enter) sends; the turn shows the run live until its answer.
  const box = page.getByRole("form", { name: "Message the Triage bot draft" }).getByLabel("Your message");
  await box.fill("Sort this request.");
  await box.press("ControlOrMeta+Enter");
  const turn = page.getByTestId("draft-turn");
  await expect(turn).toContainText("Sort this request.");
  await expect(turn.getByTestId("live-run")).toHaveAttribute("data-look", "done", { timeout: 15_000 });
  await expect(box).toHaveValue("");
});

test("chat_suggests_the_draft_coming_from_edit_with_changes_and_never_switches_by_itself", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Triage bot");
  await openSection(page, "Configuration");
  await page.getByLabel("Instructions").fill("Sort by urgency.");
  await expect(saveState(page)).toHaveText("All changes saved", { timeout: 10_000 });
  await page.getByRole("tab", { name: "Chat" }).click();
  const suggestion = page.getByTestId("suggest-draft");
  await expect(suggestion).toHaveText(/Your changes aren't published\. To try them, send to Draft\./);
  await expect(target(page).getByRole("radio", { name: "Published v1" })).toBeChecked();
  await suggestion.getByRole("button", { name: "Send to Draft" }).click();
  await expect(target(page).getByRole("radio", { name: "Draft" })).toBeChecked();
});

test("autosave_saves_after_the_pause_and_refuses_an_invalid_field_without_a_save_button", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Open draft");
  for (const gone of ["Save changes", "Edit", "Done"]) await expect(page.getByRole("button", { name: gone, exact: true })).toHaveCount(0);
  await openSection(page, "Configuration");
  await page.getByLabel("Instructions").fill("Answer briefly.");
  await expect(saveState(page)).toHaveText(/^Saving/);
  await expect(saveState(page)).toHaveText("All changes saved", { timeout: 10_000 });
  await expect(page.getByRole("button", { name: /^Instructions/ })).toContainText("Answer briefly.");

  await page.getByRole("textbox", { name: "Name" }).first().fill("");
  await expect(saveState(page)).toHaveText("Not saved: fix the marked field");
  await expect(page.getByRole("button", { name: "Publish" })).toBeDisabled();
  await page.getByRole("textbox", { name: "Name" }).first().fill("Open draft 2");
  await expect(saveState(page)).toHaveText("All changes saved", { timeout: 10_000 });
});

test("autosave_offline_keeps_the_change_retries_and_saves_when_back", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Open draft");
  await openSection(page, "Configuration");
  await page.getByLabel("Instructions").fill("First.");
  await expect(saveState(page)).toHaveText("All changes saved", { timeout: 10_000 });
  await behind(page, "__oafNetworkDown", true);
  await page.getByLabel("Instructions").fill("Written offline.");
  await expect(saveState(page)).toHaveText("Offline, will retry", { timeout: 10_000 });
  await expect(page.getByTestId("save-offline")).toContainText("kept in this tab");
  await behind(page, "__oafNetworkDown", false);
  // The backoff's next try (or the browser's online event) writes it.
  await expect(saveState(page)).toHaveText("All changes saved", { timeout: 15_000 });
  await expect(page.getByLabel("Instructions")).toHaveValue("Written offline.");
});

test("autosave_conflict_pauses_shows_both_sides_and_keep_mine_saves_mine", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Open draft");
  await openSection(page, "Configuration");
  await page.getByLabel("Guidelines").fill("Mine first.");
  await expect(saveState(page)).toHaveText("All changes saved", { timeout: 10_000 });
  await behind(page, "__oafSaveBehind", "Open draft", "Theirs.");
  await page.getByLabel("Instructions").fill("Mine.");
  await expect(saveState(page)).toHaveText("Saving paused: someone else changed it", { timeout: 10_000 });
  const notice = page.getByTestId("save-conflict");
  await notice.getByRole("button", { name: "View changes" }).click();
  await expect(notice.getByRole("group", { name: "Differences" })).toContainText("Theirs.");
  await notice.getByRole("button", { name: "Keep mine" }).click();
  await expect(saveState(page)).toHaveText("All changes saved", { timeout: 10_000 });
  await expect(page.getByLabel("Instructions")).toHaveValue("Mine.");
});

test("autosave_lock_lost_keeps_the_change_and_names_who_has_it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Open draft");
  await openSection(page, "Configuration");
  await page.getByLabel("Guidelines").fill("Saved before.");
  await expect(saveState(page)).toHaveText("All changes saved", { timeout: 10_000 });
  await behind(page, "__oafLockAs", "Open draft");
  await page.getByLabel("Instructions").fill("Not lost.");
  await expect(saveState(page)).toHaveText("Not saved: Bruno Díaz is editing", { timeout: 15_000 });
  await expect(page.getByTestId("kept-edits")).toContainText("Your latest changes were not saved");
  await expect(page.getByTestId("kept-edits").getByRole("button", { name: "Copy my changes" })).toBeVisible();
  await expect(page.getByLabel("Instructions")).toHaveAttribute("readonly", "");
});

for (const theme of ["light", "dark"] as const) {
  test(`axe_on_the_draft_conversation_and_the_conflict (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAgent(page, "Triage bot", `&theme=${theme}`);
    await inTheme(page, theme);
    await target(page).getByText("Draft", { exact: true }).click();
    const box = page.getByRole("form", { name: "Message the Triage bot draft" }).getByLabel("Your message");
    await box.fill("Hello.");
    await box.press("ControlOrMeta+Enter");
    await expect(page.getByTestId("draft-turn").getByTestId("live-run")).toHaveAttribute("data-look", "done", { timeout: 15_000 });
    await settled(page);
    expect(await axe(page)).toEqual([]);

    await openSection(page, "Configuration");
    await page.getByLabel("Guidelines").fill("Mine first.");
    await expect(saveState(page)).toHaveText("All changes saved", { timeout: 10_000 });
    await behind(page, "__oafSaveBehind", "Triage bot", "Theirs.");
    await page.getByLabel("Instructions").fill("Mine.");
    await expect(saveState(page)).toHaveText("Saving paused: someone else changed it", { timeout: 10_000 });
    await page.getByTestId("save-conflict").getByRole("button", { name: "View changes" }).click();
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}
