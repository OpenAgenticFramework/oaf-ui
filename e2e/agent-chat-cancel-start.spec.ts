// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Cancel while a run starts** (oaf-ui#99, option B), over `FakeApi`: every start is held
 * (`?hold_run_start`) so the starting card turns slow at 5 s and offers Cancel run. One press, from the
 * keyboard: the card says Cancelling, the focus moves to its line instead of the page, and once the start
 * is let go the run's card says it stopped as soon as it started, with the message still in the box.
 * On a phone with reduced motion the button is a full 44 px target and the working ring is the dashed twin.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";

async function openChat(page: Page) {
  await page.goto(`${HARNESS}?screens&providers&profile&hold_run_start&at=${encodeURIComponent("/agents")}`);
  const link = page.locator("#main").getByRole("link", { name: "Triage bot", exact: true });
  const href = await link.getAttribute("href");
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `${href}?tab=chat`);
  await expect(page.getByRole("heading", { level: 1, name: "Triage bot" })).toBeVisible();
  await expect(page.getByTestId("chat-memory")).toBeVisible();
  const form = page.getByRole("form", { name: "Message Triage bot" });
  await expect(form.getByLabel("Your message")).toBeEnabled();
  await form.getByLabel("Your message").fill("Summarise this week");
  await form.getByRole("button", { name: "Send" }).click();
  return form;
}

const release = (page: Page) => page.evaluate(() => (window as unknown as { __oafReleaseRunStart(): void }).__oafReleaseRunStart());

test("agent_chat_a_slow_start_is_cancelled_from_the_keyboard_and_says_it_stopped", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const form = await openChat(page);
  const card = page.getByTestId("run-starting");
  await expect(card).toContainText("Starting");
  const cancel = card.getByRole("button", { name: "Cancel run" });
  await expect(cancel).toBeVisible({ timeout: 9000 });
  await cancel.focus();
  await page.keyboard.press("Enter");

  await expect(card).toHaveAttribute("data-phase", "cancelling");
  const line = card.getByTestId("run-start-cancelling");
  await expect(line).toHaveText("It stops as soon as it starts. Keep this page open until then.");
  // The button went away: focus is on the line that replaced it, not on the page.
  await expect(line).toBeFocused();
  await expect(page.getByTestId("composer-note")).toHaveText("Wait until this run has stopped.");

  await release(page);
  const note = page.getByTestId("chat-turn").getByTestId("run-cancel-note");
  await expect(note).toHaveText("It stopped as soon as it started. Nothing else will run.", { timeout: 9000 });
  await expect(form.getByLabel("Your message")).toHaveValue("Summarise this week");
  await expect(page.getByTestId("composer-note")).toHaveText("Your message is back in the box, ready to send again.");
});

test("agent_chat_cancel_run_on_a_phone_with_reduced_motion_is_a_full_target_on_the_dashed_ring", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openChat(page);
  const card = page.getByTestId("run-starting");
  const cancel = card.getByRole("button", { name: "Cancel run" });
  await expect(cancel).toBeVisible({ timeout: 9000 });
  // Reduced motion: no sweep, the 2 px dashed ring no other state has; the state is in the words.
  expect(await card.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("dashed");
  // The visible button is 28 px; its hit area reaches the 44 px minimum.
  const hit = await cancel.evaluate((el) => {
    const after = getComputedStyle(el, "::after");
    return [parseFloat(after.height), parseFloat(after.width)];
  });
  expect(hit[0]).toBeGreaterThanOrEqual(44);
  expect(hit[1]).toBeGreaterThanOrEqual(44);
  await cancel.click();
  await expect(card).toHaveAttribute("data-phase", "cancelling");
  await release(page);
  await expect(page.getByTestId("chat-turn").getByTestId("run-cancel-note")).toHaveText(/It stopped as soon as it started/, { timeout: 9000 });
});
