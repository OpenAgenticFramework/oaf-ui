// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The message box stays in view** (oaf-ui#141, real-login pass A4), over `FakeApi`: after several
 * exchanges the conversation scrolls inside the panel and the composer's dock stays at its bottom, at
 * 1440 and on a phone; and an address naming the tab (`?tab=chat`) opens the phone's sheet on Chat
 * instead of folding it to its peek.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";

/** Opens the agent's page from the agents list, with `query` on its address. */
async function openAgent(page: Page, name: string, query = "") {
  await page.goto(`${HARNESS}?screens&providers&profile&at=${encodeURIComponent("/agents")}`);
  const link = page.locator("#main").getByRole("link", { name, exact: true });
  const href = await link.getAttribute("href");
  // In-app navigation, as a link with that address would do (the builder's "Try it" adds `?tab=chat`).
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `${href}${query}`);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

async function send(page: Page, text: string, count: number) {
  const form = page.getByRole("form", { name: "Message Triage bot" });
  await form.getByLabel("Your message").fill(text);
  await form.getByRole("button", { name: "Send" }).click();
  // The turn is in and the box is free again.
  await expect(page.getByTestId("chat-turn")).toHaveCount(count);
  await expect(form.getByRole("button", { name: "Send" })).toBeDisabled();
  await expect(form.getByLabel("Your message")).toHaveValue("");
  // And the run is over: its card shows it done, so the answer has stopped growing.
  await expect(page.getByTestId("chat-turn").last().getByTestId("live-run")).toHaveAttribute("data-look", "done");
}

/** The composer lies whole inside the viewport, and the document itself did not scroll. */
async function boxInView(page: Page) {
  const form = page.getByRole("form", { name: "Message Triage bot" });
  const box = (await form.boundingBox())!;
  const height = page.viewportSize()!.height;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
}

const LONG = "Summarize: The library will close for renovation in March. Books can be returned to the mobile van. The new building opens in September with a larger children's area.";

test("agent_chat_keeps_the_message_box_in_view_after_several_exchanges_at_1440", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Triage bot", "?tab=chat");
  for (let i = 1; i <= 4; i++) await send(page, `${LONG} (${i})`, i);
  await boxInView(page);
  // The conversation is what scrolls: the panel's view holds more than it shows.
  const view = page.getByRole("tabpanel", { name: "Chat" });
  expect(await view.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
});

test("agent_chat_on_a_phone_opens_on_chat_from_its_address_and_keeps_the_box_in_view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAgent(page, "Triage bot", "?tab=chat");
  // Asked for by the address: the sheet is open on Chat, not folded to its peek.
  await expect(page.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("form", { name: "Message Triage bot" })).toBeVisible();
  for (let i = 1; i <= 3; i++) await send(page, `${LONG} (${i})`, i);
  await boxInView(page);
});

/**
 * The latest answer ends inside the view, above the composer's dock (oaf-ui#145, N4). The view follows the answer
 * from a ResizeObserver, a frame after it grows, so the two boxes are read again until they agree.
 */
async function latestAnswerInView(page: Page) {
  const last = page.getByTestId("chat-turn").last();
  await expect(async () => {
    const answer = (await last.boundingBox())!;
    const dock = (await page.getByTestId("composer-dock").boundingBox())!;
    expect(answer.y + answer.height).toBeLessThanOrEqual(dock.y + 1);
    expect(answer.y + answer.height).toBeGreaterThan(0);
  }).toPass({ timeout: 5_000 });
}

test("agent_chat_on_a_phone_follows_the_latest_answer_and_leaves_a_person_who_scrolled_up_where_they_are", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAgent(page, "Triage bot", "?tab=chat");
  for (let i = 1; i <= 3; i++) {
    await send(page, `${LONG} (${i})`, i);
    await latestAnswerInView(page);
  }
  // Scrolled up to read the first answer: the next answer does not pull the view down.
  const view = page.getByRole("tabpanel", { name: "Chat" });
  await view.evaluate((el) => {
    el.scrollTop = 0;
  });
  const form = page.getByRole("form", { name: "Message Triage bot" });
  await form.getByLabel("Your message").fill("Facts: the printer is fixed.");
  // Typed but not sent: still where they scrolled.
  expect(await view.evaluate((el) => el.scrollTop)).toBe(0);
  // Sent: they chose to see the reply, so the view goes to the end and follows it.
  await form.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("chat-turn")).toHaveCount(4);
  await expect(form.getByRole("button", { name: "Send" })).toBeDisabled();
  await latestAnswerInView(page);
});
