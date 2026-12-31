// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Turning a phone keeps the panel's contents** (oaf-ui#151), over `FakeApi` in a real browser: at 844 x 390
 * (a phone on its side, docked panel) a message is answered in Chat and the next one half written; turned to
 * 390 x 844 (the sheet) the same turn and the same words are there, the same elements, and back again. The panel
 * was a different element tree on each side of 600 px, so the turn mounted it again, empty.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";

async function openAgent(page: Page, name: string, query = "") {
  await page.goto(`${HARNESS}?screens&providers&profile&at=${encodeURIComponent("/agents")}`);
  const link = page.locator("#main").getByRole("link", { name, exact: true });
  const href = await link.getAttribute("href");
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `${href}${query}`);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test("agent_panel_keeps_chat_and_the_composer_when_a_phone_turns_from_844x390_to_390x844_and_back", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await openAgent(page, "Triage bot", "?tab=chat");
  const panel = page.locator("#main section.oaf-rpanel, #main section.oaf-bsheet").first();
  await expect(panel).toHaveClass(/oaf-rpanel/);

  const form = page.getByRole("form", { name: "Message Triage bot" });
  await form.getByLabel("Your message").fill("Sort this ticket.");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("chat-turn")).toHaveCount(1);
  await expect(page.getByTestId("chat-turn").getByTestId("live-run")).toHaveAttribute("data-look", "done");
  await form.getByLabel("Your message").fill("And the next one");
  // Marks on the elements: an element mounted again would not carry them.
  await page.getByTestId("chat-turn").evaluate((el) => el.setAttribute("data-kept", "turn"));
  await form.getByLabel("Your message").evaluate((el) => el.setAttribute("data-kept", "box"));

  for (const [width, height, look] of [
    [390, 844, /oaf-bsheet/],
    [844, 390, /oaf-rpanel/],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(panel).toHaveClass(look);
    await expect(page.getByTestId("chat-turn")).toHaveCount(1);
    await expect(page.getByTestId("chat-turn")).toHaveAttribute("data-kept", "turn");
    await expect(page.getByTestId("chat-turn")).toContainText("Sort this ticket.");
    await expect(form.getByLabel("Your message")).toHaveAttribute("data-kept", "box");
    await expect(form.getByLabel("Your message")).toHaveValue("And the next one");
    await expect(form.getByLabel("Your message")).toBeVisible();
  }
});
