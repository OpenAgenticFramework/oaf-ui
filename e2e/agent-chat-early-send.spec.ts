// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Send pressed while the agent page opens** (oaf-ui#340 follow-up), over `FakeApi`: the published
 * version's read is held (`?hold_version_read`) so the person can type and press Send before the page
 * knows the version does not remember the conversation. When the conversation that does not remember
 * takes the place of the first one, the Send that had focus goes with it: focus lands on the new
 * message box, not on the page. Focus on Attach files goes to Attach files in the new composer, and
 * focus the person moved off the composer stays where they put it.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";

async function openHeld(page: Page) {
  await page.goto(`${HARNESS}?screens&providers&profile&hold_version_read&at=${encodeURIComponent("/agents")}`);
  const link = page.locator("#main").getByRole("link", { name: "Triage bot", exact: true });
  const href = await link.getAttribute("href");
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `${href}?tab=chat`);
  await expect(page.getByRole("heading", { level: 1, name: "Triage bot" })).toBeVisible();
  const form = page.getByRole("form", { name: "Message Triage bot" });
  await expect(form.getByLabel("Your message")).toBeEnabled();
  // Still the first conversation: the line of the one that does not remember is not there yet.
  await expect(page.getByTestId("chat-memory")).toHaveCount(0);
  return form;
}

const release = (page: Page) => page.evaluate(() => (window as unknown as { __oafReleaseVersionRead(): void }).__oafReleaseVersionRead());

test("agent_chat_send_pressed_early_puts_focus_on_the_new_box_after_the_swap", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const form = await openHeld(page);
  await form.getByLabel("Your message").fill("hello");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(form.getByRole("button", { name: /Send/ })).toBeFocused();
  await expect(form).toHaveAttribute("aria-busy", "true");

  await release(page);
  await expect(page.getByTestId("chat-memory")).toBeVisible();
  await expect(page.getByTestId("chat-turn")).toContainText("hello");
  const box = page.getByRole("form", { name: "Message Triage bot" }).getByLabel("Your message");
  await expect(box).toBeFocused();
  // The next keys land in the box.
  await page.keyboard.type("next");
  await expect(box).toHaveValue("next");
});

test("agent_chat_focus_moved_off_the_composer_stays_put_after_the_swap", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const form = await openHeld(page);
  await form.getByLabel("Your message").fill("hello");
  // A click elsewhere on the page (the agent's name): focus leaves the composer.
  await page.getByRole("heading", { level: 1, name: "Triage bot" }).click();
  await expect(form.getByLabel("Your message")).not.toBeFocused();
  const before = await page.evaluate(() => {
    document.activeElement?.setAttribute("data-e2e-focus", "");
    return document.activeElement?.tagName;
  });

  await release(page);
  await expect(page.getByTestId("chat-memory")).toBeVisible();
  const box = page.getByRole("form", { name: "Message Triage bot" }).getByLabel("Your message");
  await expect(box).toHaveValue("hello");
  // Settled, and still not pulled back.
  await page.waitForTimeout(300);
  await expect(box).not.toBeFocused();
  // Focus is where the person put it.
  expect(await page.evaluate(() => [document.activeElement?.tagName, document.activeElement?.hasAttribute("data-e2e-focus")])).toEqual([before, true]);
});

test("agent_chat_focus_on_attach_files_moves_to_its_twin_after_the_swap", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const form = await openHeld(page);
  await form.getByLabel("Your message").fill("hello");
  // Not sending: the person tabs on to Attach files.
  await form.getByLabel("Your message").focus();
  await page.keyboard.press("Tab");
  await expect(form.getByRole("button", { name: "Attach files" })).toBeFocused();

  await release(page);
  await expect(page.getByTestId("chat-memory")).toBeVisible();
  const next = page.getByRole("form", { name: "Message Triage bot" });
  await expect(next.getByRole("button", { name: "Attach files" })).toBeFocused();
  await expect(next.getByLabel("Your message")).not.toBeFocused();
  await expect(next.getByLabel("Your message")).toHaveValue("hello");
});
