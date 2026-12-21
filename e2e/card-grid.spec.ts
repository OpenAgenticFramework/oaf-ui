// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The card grid (`CardGrid`, `src/ds/LAYOUT.md` "Card grid") on the agents and workflows lists: as many
 * columns as the work area holds at the least card width (320 px), so a wide screen shows more cards and
 * no empty half; one column on a phone; one Tab stop per card; a click anywhere on a card opens it.
 *
 * jsdom lays nothing out, so the columns are measured here, against `FakeApi` through the harness.
 */
import { expect, test, type Page } from "@playwright/test";

const CARD_MIN = 320;
const GAP = 16;

async function visit(page: Page, path: string, seed: string, ready: string) {
  await page.goto(`/ds-gallery.html?screens&at=${encodeURIComponent(path)}&theme=light${seed}`);
  await expect(page.locator("#main").getByRole("link", { name: ready, exact: true })).toBeVisible({ timeout: 15_000 });
}

/** The work area: `#main`'s width less its padding. */
const area = (page: Page) =>
  page.locator("#main").evaluate((el) => {
    const style = getComputedStyle(el);
    return el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  });

for (const { path, seed, list, first } of [
  { path: "/agents", seed: "&chat_agent", list: "Agents", first: "Support bot" },
  { path: "/workflows", seed: "&workflows", list: "Workflows", first: "Order sync" },
]) {
  test(`${list}: the grid fills the work area, with as many columns as fit at 320 px`, async ({ page }) => {
    for (const width of [390, 1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 900 });
      await visit(page, path, seed, first);
      const grid = page.locator("#main").getByRole("list", { name: list });
      const room = await area(page);
      const columns = Math.max(1, Math.floor((room + GAP) / (CARD_MIN + GAP)));
      const box = (await grid.boundingBox())!;
      // No cap: the grid is as wide as the work area.
      expect(Math.abs(box.width - room), `${list} at ${width}`).toBeLessThanOrEqual(1);
      // Each card is one column wide: the area shared by the columns that fit.
      const card = (await grid.getByRole("listitem").first().boundingBox())!;
      const expected = (room - (columns - 1) * GAP) / columns;
      expect(Math.abs(card.width - expected), `${list} at ${width}: ${columns} columns`).toBeLessThanOrEqual(1);
      expect(card.width).toBeGreaterThanOrEqual(Math.min(CARD_MIN, room) - 1);
      // Nothing scrolls sideways.
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${list} at ${width}`).toBeLessThanOrEqual(width);
    }
  });
}

test("a phone shows the cards in one column, one under the other", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "/workflows", "&workflows", "Order sync");
  const cards = await page.locator("#main").getByRole("list", { name: "Workflows" }).getByRole("listitem").all();
  expect(cards.length).toBeGreaterThan(1);
  const boxes = await Promise.all(cards.map(async (c) => (await c.boundingBox())!));
  for (const b of boxes) expect(Math.round(b.x)).toBe(Math.round(boxes[0].x));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i].y).toBeGreaterThan(boxes[i - 1].y);
});

test("each card is one Tab stop, shows its focus around the card, and opens from anywhere on it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visit(page, "/agents", "&chat_agent", "Support bot");
  const cards = page.locator("#main").getByRole("list", { name: "Agents" }).getByRole("listitem");
  await expect(cards).toHaveCount(2);
  for (const card of await cards.all()) await expect(card.getByRole("link")).toHaveCount(1);
  // From the first card's link, Tab goes to the next card's link: nothing else in a card takes focus.
  const first = cards.nth(0).getByRole("link");
  const second = cards.nth(1).getByRole("link");
  await first.focus();
  await page.keyboard.press("Tab");
  await expect(second).toBeFocused();
  // The ring is on the card (the link draws none of its own).
  const outline = await cards.nth(1).evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).toBe("solid");
  // A click on the card's facts, away from the name, opens the agent.
  const name = (await first.textContent())!;
  const box = (await cards.nth(0).boundingBox())!;
  await cards.nth(0).click({ position: { x: 8, y: box.height - 8 } });
  await expect(page).toHaveURL(/\/agents\/agt_/);
  await expect(page.getByRole("heading", { level: 1 }).filter({ hasText: name })).toBeVisible({ timeout: 15_000 });
});

test("in a grid page or Connections, the empty state keeps to reading width (760), centred in the work area", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1300 });
  for (const [path, heading] of [["/agents", "No agents yet"], ["/workflows", "No workflows yet"], ["/connections", "No AI providers yet"]]) {
    await page.goto(`/ds-gallery.html?screens&at=${encodeURIComponent(path)}&theme=light`);
    const empty = page.locator("#main [data-card-grid-empty]");
    await expect(empty.getByRole("heading", { name: heading })).toBeVisible({ timeout: 15_000 });
    const box = (await empty.boundingBox())!;
    const main = (await page.locator('#main > div:not([data-testid="offline-banner"])').first().boundingBox())!;
    expect(Math.round(box.width), path).toBe(760);
    // Centred: as much room on each side.
    const left = box.x - main.x;
    const right = main.x + main.width - (box.x + box.width);
    expect(Math.abs(left - right), path).toBeLessThanOrEqual(1);
  }
});
