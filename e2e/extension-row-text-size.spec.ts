// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The Extensions rows on the narrowest phone at an enlarged text size (oaf-ui#468, WCAG 1.4.4 and 1.4.10): with
 * the root text at 200% on a 320 px window, in English and Spanish, every row's name, state and tools fit inside
 * the row, nothing in it reaches past its right edge and the page does not scroll sideways. The page's header drops
 * under the menu button there, since a word of its intro is wider than the room beside the button. At the default
 * text size the row keeps its layout (the name with its line under it, the tools badge under them, the tools folded)
 * and the header stays beside the menu button.
 */
import { expect, test, type Page } from "./fixtures";

async function open(page: Page, width: number, options: { lang: string; zoom: boolean }) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/ds-gallery.html?screens&path=%2Fconnections%2Fextensions&connections&lang=${options.lang}`);
  await expect(page.locator("#main li").first()).toBeVisible({ timeout: 15_000 });
  if (options.zoom) await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  // Two frames: the container query settles after the text grows.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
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
  test(`extension rows at 200% text, 320 px, ${lang}: everything fits inside the row`, async ({ page }) => {
    await open(page, 320, { lang, zoom: true });
    // Open every tools list too: its chips are part of the row.
    for (const summary of await page.locator("#main li summary").all()) await summary.click();
    const report = await spills(page);
    expect(report.rows).toBeGreaterThan(0);
    expect(report.scroll[0], "the page does not scroll sideways").toBeLessThanOrEqual(report.scroll[1]);
    expect(report.outside, "parts past the row's edge").toEqual([]);
    expect(report.spill, "content inside its row").toEqual([]);
  });
}

for (const lang of ["en", "es"]) {
  test(`at 200% text on a 320 px phone the Connections header drops under the menu button, ${lang}`, async ({ page }) => {
    await open(page, 320, { lang, zoom: true });
    const menu = (await page.getByRole("button", { name: /^(Open menu|Abrir menú)$/ }).boundingBox())!;
    const placed = await page.evaluate(() => {
      const head = document.querySelector<HTMLElement>("#main [data-page] > :first-child")!;
      const words = [...head.querySelectorAll<HTMLElement>("h1, p > span")].filter((e) => e.getClientRects().length > 0);
      const ctx = document.createElement("canvas").getContext("2d")!;
      return {
        top: head.querySelector("h1")!.getBoundingClientRect().top,
        // Each line's longest word fits its own box, whatever the font's exact widths.
        tight: words.filter((e) => {
          ctx.font = getComputedStyle(e).font;
          const longest = Math.max(...(e.textContent ?? "").split(/\s+/).map((w) => ctx.measureText(w).width));
          return e.getBoundingClientRect().width < longest - 1;
        }).map((e) => e.textContent),
      };
    });
    expect(placed.top, "the title under the menu button").toBeGreaterThanOrEqual(menu.y + menu.height - 1);
    expect(placed.tight, "no word of the header wider than its line").toEqual([]);
  });
}

test("at the default text size the extension row keeps its layout", async ({ page }) => {
  await open(page, 320, { lang: "es", zoom: false });
  const row = page.getByRole("listitem").filter({ hasText: "acme-lookup" }).first();
  const title = (await row.locator("div.font-medium").first().boundingBox())!;
  const badge = (await row.getByText(/1 (tool|herramienta)/).boundingBox())!;
  const summary = (await row.locator("summary").boundingBox())!;
  expect(badge.y, "the tools badge under the name").toBeGreaterThan(title.y + title.height - 1);
  expect(summary.y, "the folded tools under the badge").toBeGreaterThan(badge.y + badge.height - 1);
  expect(await row.locator("summary").evaluate((s) => s.getBoundingClientRect().height < 50), "the summary on one line").toBe(true);
  expect((await spills(page)).outside).toEqual([]);
  // The header keeps its place beside the menu button: without the drop hook the page is the same, box for box.
  const boxes = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("#main *")].slice(0, 150).map((e) => {
        const b = e.getBoundingClientRect();
        return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)].join(",");
      }),
    );
  const withRule = await boxes();
  await page.evaluate(() => document.querySelector("#main [data-page] > :first-child")!.removeAttribute("data-menu-drop"));
  expect(await boxes(), "no box moves at the default size").toEqual(withRule);
});
