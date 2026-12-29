// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow list's flow trio** (morph plan S4) in a real browser against `FakeApi` through the development
 * harness (`?workflow_trios`): each card whose summary carries a `trio` (oaf-api#164) shows it as its header, still at
 * rest, moving only while its card is hovered or holds the focus, still under reduced motion with its arrows drawn; a
 * card with no trio or a null one has no header; a published workflow shows its live version's trio; a full page of
 * 25 cards costs next to nothing at rest; axe in both themes.
 */
import { expect, test, type CDPSession, type Page } from "./fixtures";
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
  const trio = card(page, "Lead finder").getByRole("img", { name: "Manual start, then Agent, then Document." });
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
  await expect(live.getByRole("img", { name: "API call, then Tool, then Record." })).toBeVisible();
});

test("the header comes with the card and never moves the card: no jump when it loads or when it animates", async ({ page }) => {
  await visit(page);
  const header = card(page, "Lead finder").locator(".oaf-flow-trio");
  // Drawn in the same paint as the card's title: never added after it.
  expect(await card(page, "Lead finder").evaluate((el) => el.firstElementChild?.classList.contains("oaf-flow-trio"))).toBe(true);
  // Fully in view first, so the hover below does not scroll the page and only the header could move.
  await card(page, "Lead finder").scrollIntoViewIfNeeded();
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

test("a draft with an unclassified slot shows the incomplete draft state; a published one with old data keeps the generic symbol", async ({ page }) => {
  await visit(page);
  const half = card(page, "Half built").getByRole("img", {
    name: "Incomplete draft. Manual start, then Under construction, then Under construction.",
  });
  await expect(half).toBeVisible();
  await expect(half).toHaveAttribute("data-flow-state", "incomplete");
  await expect(half.locator('use[href="#oaf-flow-incomplete"]')).toHaveCount(2);
  // Symbols only: the words are in its name and its tooltips, not in sight.
  expect(await half.innerText()).toBe("");
  for (const arrow of await half.locator(".oaf-flow-arrow").all()) await expect(arrow).toBeVisible();
  const old = card(page, "Old import").getByRole("img", { name: "API call, then Tool, then Not classified." });
  await expect(old).toBeVisible();
  await expect(old.locator('use[href="#oaf-flow-unclassified"]')).toHaveCount(1);
  await expect(old.locator('use[href="#oaf-flow-incomplete"]')).toHaveCount(0);
});

test("the incomplete draft moves like any header on hover, in the data's direction, and not under reduced motion", async ({ page }) => {
  await visit(page);
  await card(page, "Half built").hover();
  await expect.poll(() => moving(page, "Half built")).toBeGreaterThan(0);
  await page.mouse.move(0, 0);
  await expect.poll(() => moving(page, "Half built")).toBe(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await card(page, "Half built").hover();
  await page.waitForTimeout(300);
  expect(await moving(page, "Half built")).toBe(0);
  for (const arrow of await card(page, "Half built").locator(".oaf-flow-arrow").all()) await expect(arrow).toBeVisible();
});

test("the incomplete draft is said in Spanish", async ({ page }) => {
  await page.goto(`/ds-gallery.html?screens&at=${encodeURIComponent("/workflows")}&lang=es&workflow_trios`);
  const spanish = page.locator("#main").getByRole("list", { name: "Flujos de trabajo" });
  const half = spanish.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Half built", exact: true }) });
  await expect(
    half.getByRole("img", { name: "Borrador incompleto. Inicio manual, luego En construcción, luego En construcción." }),
  ).toBeVisible({ timeout: 15_000 });
});

for (const theme of ["light", "dark"] as const) {
  test(`every header has a visible border with the card's radius, incomplete drafts too (${theme})`, async ({ page }) => {
    await visit(page, "", "Order sync", theme);
    await inTheme(page, theme);
    for (const name of ["Lead finder", "Half built", "Old import"]) {
      const header = card(page, name).locator(".oaf-flow-trio");
      const look = await header.evaluate((el) => {
        const style = getComputedStyle(el);
        // The card is the list item that holds the header first (CardGrid's `LinkCard`).
        const cardStyle = getComputedStyle(el.parentElement!);
        return { width: style.borderTopWidth, line: style.borderTopStyle, color: style.borderTopColor, radius: style.borderTopLeftRadius, cardRadius: cardStyle.borderTopLeftRadius };
      });
      expect(look.width, name).toBe("1px");
      expect(look.line, name).toBe("solid");
      expect(look.color, name).not.toBe("rgba(0, 0, 0, 0)");
      expect(look.radius, name).toBe(look.cardRadius);
    }
  });
}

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

test("symbols only: no word in any header, arrows hidden from assistive technology", async ({ page }) => {
  await visit(page);
  const headers = list(page).locator(".oaf-flow-trio");
  expect(await headers.count()).toBeGreaterThan(3);
  for (const text of await headers.allInnerTexts()) expect(text).toBe("");
  for (const arrow of await list(page).locator(".oaf-flow-link").all()) await expect(arrow).toHaveAttribute("aria-hidden", "true");
});

test("resting the pointer on a symbol names its step, and a click there still opens the card", async ({ page }) => {
  await visit(page);
  // The card's stretched link lies over the symbols (one link per card), so the pointer goes to where they are drawn.
  const centre = async (stage: string) => {
    const box = (await card(page, "Lead finder").locator(`[data-flow-step="${stage}"] .oaf-flow-symbol`).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  await card(page, "Lead finder").scrollIntoViewIfNeeded();
  const process = await centre("process");
  await page.mouse.move(process.x, process.y, { steps: 3 });
  await expect(page.getByRole("tooltip", { name: "Agent", exact: true })).toBeVisible();
  const output = await centre("output");
  await page.mouse.move(output.x, output.y, { steps: 3 });
  await expect(page.getByRole("tooltip", { name: "Document", exact: true })).toBeVisible();
  // Escape hides it with the pointer still there (content on hover is dismissible).
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.mouse.move(output.x - 4, output.y, { steps: 2 });
  await page.waitForTimeout(600);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.mouse.click(process.x, process.y);
  await expect(page).toHaveURL(/\/workflows\/wf_/);
});

test("the card's keyboard focus names the steps in one tooltip, with one stop per card", async ({ page }) => {
  await visit(page);
  await page.mouse.move(0, 0);
  await expect(card(page, "Lead finder").locator("[tabindex]")).toHaveCount(0);
  const link = card(page, "Lead finder").getByRole("link", { name: "Lead finder", exact: true });
  await link.focus();
  await expect(page.getByRole("tooltip", { name: "Manual start, then Agent, then Document." })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test(`every header is the same height and titles line up across a row (${viewport.name})`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await visit(page);
    const boxes = await list(page)
      .getByRole("listitem")
      .evaluateAll((cards) =>
        cards
          .filter((c) => c.querySelector(".oaf-flow-trio"))
          .map((c) => ({ top: Math.round(c.getBoundingClientRect().top), header: c.querySelector(".oaf-flow-trio")!.getBoundingClientRect().height, title: Math.round(c.querySelector("h2, h3")!.getBoundingClientRect().top) })),
      );
    expect(boxes.length).toBeGreaterThan(3);
    expect(new Set(boxes.map((b) => b.header)).size, JSON.stringify(boxes)).toBe(1);
    // Cards in one row: their titles start at the same height.
    const rows = new Map<number, number[]>();
    for (const box of boxes) rows.set(box.top, [...(rows.get(box.top) ?? []), box.title]);
    for (const titles of rows.values()) expect(new Set(titles).size, JSON.stringify(boxes)).toBe(1);
  });
}

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test(`a mixed row: cards with and without a strip start their titles at the same height (${viewport.name})`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await visit(page);
    // "Blank hooks" and "Old service" have no trio; the others do.
    const cards = await list(page)
      .getByRole("listitem")
      .evaluateAll((all) =>
        all.map((c) => ({
          strip: !!c.querySelector(".oaf-flow-trio"),
          top: Math.round(c.getBoundingClientRect().top),
          offset: Math.round(c.querySelector("h2, h3")!.getBoundingClientRect().top - c.getBoundingClientRect().top),
        })),
      );
    expect(cards.some((c) => c.strip) && cards.some((c) => !c.strip)).toBe(true);
    // The title sits at the same distance from each card's top, strip or not, so a row lines up.
    expect(new Set(cards.map((c) => c.offset)).size, JSON.stringify(cards)).toBe(1);
    // The space has nothing in sight: no line, no fill.
    const space = list(page).locator("[data-flow-space]").first();
    await expect(space).toHaveAttribute("aria-hidden", "true");
    const look = await space.evaluate((el) => ({ line: getComputedStyle(el).borderTopWidth, fill: getComputedStyle(el).backgroundColor, text: el.textContent }));
    expect(look).toEqual({ line: "0px", fill: "rgba(0, 0, 0, 0)", text: "" });
  });
}
