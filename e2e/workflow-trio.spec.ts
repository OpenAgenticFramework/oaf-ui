// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow list's flow trio** (morph plan S4) in a real browser against `FakeApi` through the development
 * harness (`?workflow_trios`): each card whose summary carries a `trio` (oaf-api#164) shows it as its header, still at
 * rest, moving only while its card is hovered or holds the focus, still under reduced motion with its arrows drawn; a
 * card with no trio or a null one has no header; a published workflow shows its live version's trio; a full page of
 * 25 cards costs next to nothing at rest; axe in both themes.
 */
import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { axe, inTheme, settled } from "./helpers";

async function visit(page: Page, query = "", ready = "Order sync", theme: "light" | "dark" = "light") {
  await page.goto(`/ds-gallery.html?screens&at=${encodeURIComponent("/workflows")}&theme=${theme}&workflow_trios${query}`);
  await expect(list(page).getByRole("link", { name: ready, exact: true })).toBeVisible({ timeout: 15_000 });
}

const list = (page: Page) => page.locator("#main").getByRole("list", { name: "Workflows" });
const card = (page: Page, name: string) => list(page).getByRole("listitem").filter({ has: page.getByRole("link", { name, exact: true }) });

/** The CSS animations running in a card's header right now. */
const moving = (page: Page, name: string) =>
  card(page, name).evaluate((el) =>
    [...el.querySelectorAll(".oaf-flow-symbol, .oaf-flow-pulse")].flatMap((part) => part.getAnimations()).filter((a) => a.playState === "running").length,
  );

test("a card with a trio has a still header with arrows; one with none or a null one has no header", async ({ page }) => {
  await visit(page);
  const trio = card(page, "Lead finder").getByRole("img", { name: "Input: Manual start. Process: Agent. Output: Document." });
  await expect(trio).toBeVisible();
  await expect(trio.locator(".oaf-flow-symbol")).toHaveCount(3);
  await expect(trio.locator(".oaf-flow-arrow")).toHaveCount(2);
  for (const arrow of await trio.locator(".oaf-flow-arrow").all()) await expect(arrow).toBeVisible();
  for (const name of ["Old service", "Blank hooks"]) {
    await expect(card(page, name)).toBeVisible();
    await expect(card(page, name).locator(".oaf-flow-trio")).toHaveCount(0);
  }
  // Still one link per card, and nothing moves at rest.
  await expect(card(page, "Lead finder").getByRole("link")).toHaveCount(1);
  await page.mouse.move(0, 0);
  expect(await moving(page, "Lead finder")).toBe(0);
});

test("a published workflow shows the trio of its live version, not of its changed draft", async ({ page }) => {
  await visit(page);
  const live = card(page, "Order sync");
  await expect(live.getByText("Published")).toBeVisible();
  await expect(live.getByRole("img", { name: "Input: API call. Process: Tool. Output: Record." })).toBeVisible();
});

test("the header comes with the card and never moves the card: no jump when it loads or when it animates", async ({ page }) => {
  await visit(page);
  const header = card(page, "Lead finder").locator(".oaf-flow-trio");
  // Drawn in the same paint as the card's title: never added after it.
  expect(await card(page, "Lead finder").evaluate((el) => el.firstElementChild?.classList.contains("oaf-flow-trio"))).toBe(true);
  await settled(page);
  const before = await card(page, "Lead finder").boundingBox();
  const title = await card(page, "Lead finder").getByRole("heading").boundingBox();
  await card(page, "Lead finder").hover();
  await expect.poll(() => moving(page, "Lead finder")).toBeGreaterThan(0);
  await page.waitForTimeout(400);
  // Transform and opacity only: the card and its title stay where they were.
  expect(await card(page, "Lead finder").boundingBox()).toEqual(before);
  expect(await card(page, "Lead finder").getByRole("heading").boundingBox()).toEqual(title);
  await expect(header).toBeVisible();
});

test("the header moves while its card is hovered, and stops when the pointer leaves", async ({ page }) => {
  await visit(page);
  await card(page, "Lead finder").hover();
  await expect.poll(() => moving(page, "Lead finder")).toBeGreaterThan(0);
  expect(await moving(page, "Form intake")).toBe(0);
  await page.mouse.move(0, 0);
  await expect.poll(() => moving(page, "Lead finder")).toBe(0);
});

test("the header moves while its card holds the keyboard focus", async ({ page }) => {
  await visit(page);
  await page.mouse.move(0, 0);
  const link = card(page, "Form intake").getByRole("link", { name: "Form intake", exact: true });
  await link.focus();
  await expect(link).toBeFocused();
  await expect.poll(() => moving(page, "Form intake")).toBeGreaterThan(0);
  expect(await moving(page, "Lead finder")).toBe(0);
});

test("under reduced motion nothing moves on hover or focus, and the arrows stay", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page);
  const lead = card(page, "Lead finder");
  await lead.hover();
  await lead.getByRole("link", { name: "Lead finder", exact: true }).focus();
  await page.waitForTimeout(300);
  expect(await moving(page, "Lead finder")).toBe(0);
  for (const arrow of await lead.locator(".oaf-flow-arrow").all()) await expect(arrow).toBeVisible();
});

/** The main thread's busy time so far, in seconds (Chromium's `TaskDuration`). */
async function busy(cdp: CDPSession): Promise<number> {
  const { metrics } = (await cdp.send("Performance.getMetrics")) as { metrics: { name: string; value: number }[] };
  return metrics.find((m) => m.name === "TaskDuration")!.value;
}

test("a full page of 25 cards with headers costs next to nothing at rest", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "measured through Chromium's DevTools protocol");
  await visit(page, "=25", "Workflow 1");
  await expect(list(page).getByRole("listitem")).toHaveCount(25);
  await expect(list(page).locator(".oaf-flow-trio")).toHaveCount(25);
  await page.mouse.move(0, 0);
  await settled(page);
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);
  expect(running).toBe(0);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const start = await busy(cdp);
  await page.waitForTimeout(6_000);
  const spent = (await busy(cdp)) - start;
  test.info().annotations.push({ type: "idle main-thread time in 6 s", description: `${Math.round(spent * 1000)} ms` });
  expect(spent).toBeLessThan(0.25);
});

for (const theme of ["light", "dark"] as const) {
  test(`the list with headers passes axe (${theme})`, async ({ page }) => {
    await visit(page, "", "Order sync", theme);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}
