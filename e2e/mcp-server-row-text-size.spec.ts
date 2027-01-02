// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The MCP server rows on the narrowest phone at an enlarged text size (oaf-ui#475, WCAG 1.4.4 and 1.4.10), as the
 * Extensions rows (oaf-ui#468): with the root text at 200% on a 320 px window, in English and Spanish, with the tools
 * open, every part of a server row (the folded tools summary and each tool chip with its effect) fits inside the row,
 * nothing reaches past its right edge and the page does not scroll sideways. At the default text size the summary stays
 * on one line and each chip keeps its tool name and effect side by side.
 */
import { expect, test, type Page } from "./fixtures";

async function open(page: Page, width: number, options: { lang: string; zoom: boolean }) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/ds-gallery.html?screens&path=%2Fconnections%2Fmcp&connections&mcp_server&lang=${options.lang}`);
  await expect(page.locator("#main li").first()).toBeVisible({ timeout: 15_000 });
  if (options.zoom) await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  // Two frames: the container query settles after the text grows.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

/** Opens every row's tools and waits for its chips: they are part of the row. */
async function openTools(page: Page) {
  for (const summary of await page.locator("#main li summary").all()) await summary.click();
  await expect(page.locator("#main li li").filter({ hasText: "create_ticket" })).toBeVisible();
}

/** What spills: the row's own overflow, and any of its parts whose right edge passes the row's. */
async function spills(page: Page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const rows = [...document.querySelectorAll<HTMLElement>("#main li:has(> div)")];
    return {
      rows: rows.length,
      scroll: [root.scrollWidth, root.clientWidth],
      spill: rows.filter((r) => r.scrollWidth > r.clientWidth + 1).map((r) => r.textContent),
      outside: rows.flatMap((r) => {
        const edge = r.getBoundingClientRect().right;
        return [...r.querySelectorAll<HTMLElement>("*")]
          .filter((e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().right > edge + 0.5)
          .map((e) => `${e.tagName.toLowerCase()}: ${e.textContent}`);
      }),
    };
  });
}

for (const lang of ["en", "es"]) {
  test(`MCP server rows at 200% text, 320 px, ${lang}: everything fits inside the row`, async ({ page }) => {
    await open(page, 320, { lang, zoom: true });
    await openTools(page);
    const report = await spills(page);
    expect(report.rows).toBeGreaterThan(0);
    expect(report.scroll[0], "the page does not scroll sideways").toBeLessThanOrEqual(report.scroll[1]);
    expect(report.outside, "parts past the row's edge").toEqual([]);
    expect(report.spill, "content inside its row").toEqual([]);
  });
}

test("at the default text size the MCP server row keeps its layout", async ({ page }) => {
  await open(page, 320, { lang: "es", zoom: false });
  const row = page.getByRole("listitem").filter({ hasText: "Docs search" }).first();
  expect(await row.locator("summary").evaluate((s) => s.getBoundingClientRect().height < 50), "the summary on one line").toBe(true);
  await openTools(page);
  // Each chip: the tool name and its effect on one line, side by side.
  for (const chip of await row.locator("li").all()) {
    const name = (await chip.locator("span.font-mono").boundingBox())!;
    const effect = (await chip.locator(":scope > :last-child").boundingBox())!;
    expect(effect.x, "the effect beside the tool name").toBeGreaterThanOrEqual(name.x + name.width - 1);
    expect(Math.abs(effect.y + effect.height / 2 - (name.y + name.height / 2)), "on one line").toBeLessThan(4);
  }
  expect((await spills(page)).outside).toEqual([]);
});
