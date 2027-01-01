// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The Connections rows at an enlarged text size (oaf-ui#452, WCAG 1.4.4 and 1.4.10): with the root text at 200%,
 * on a 1280 px window and a 390 px phone, in English and Spanish, in both themes, no provider name, address or
 * reason breaks inside a word, the page does not scroll sideways, and the row's actions sit under the name once
 * there is no room beside it. At the default text size the rows stay as they were: the four columns on a wide
 * window, the name and its action on one line on a phone.
 */
import { expect, test, type Page } from "./fixtures";

async function open(page: Page, width: number, options: { lang: string; theme: string; zoom: boolean }) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/ds-gallery.html?screens&path=%2Fconnections&providers&long_providers&theme=${options.theme}&lang=${options.lang}`);
  await expect(page.getByRole("list", { name: /./ }).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#main li").first()).toBeVisible({ timeout: 15_000 });
  if (options.zoom) await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  // Two frames: the container query settles after the text grows.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

for (const width of [1280, 390]) {
  for (const { lang, theme } of [
    { lang: "en", theme: "light" },
    { lang: "en", theme: "dark" },
    { lang: "es", theme: "light" },
    { lang: "es", theme: "dark" },
  ]) {
    test(`provider rows at 200% text, ${width} px, ${lang}, ${theme}: no word is broken and nothing spills`, async ({ page }) => {
      await open(page, width, { lang, theme, zoom: true });
      const report = await page.evaluate(() => {
        const root = document.documentElement;
        const rows = [...document.querySelectorAll<HTMLElement>("#main li")];
        const ctx = document.createElement("canvas").getContext("2d")!;
        // A word is broken across lines when its box is narrower than the longest word at its own font.
        const thin = rows.flatMap((row) =>
          [...row.querySelectorAll<HTMLElement>("div, p, span")]
            // Text that is not drawn (the screen-reader-only words, a column the row leaves out) has no box to compare.
            .filter((e) => e.getBoundingClientRect().width > 0 && !e.closest(".sr-only"))
            .filter((e) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== ""))
            .filter((e) => {
              ctx.font = getComputedStyle(e).font;
              const longest = Math.max(...(e.textContent ?? "").split(/\s+/).map((word) => ctx.measureText(word).width));
              return e.getBoundingClientRect().width < longest - 1;
            })
            .map((e) => e.textContent),
        );
        return {
          rows: rows.length,
          scroll: [root.scrollWidth, root.clientWidth],
          thin,
          spill: rows.filter((r) => r.scrollWidth > r.clientWidth + 1).length,
          outside: rows.flatMap((r) => [...r.querySelectorAll<HTMLElement>("button")]).filter((b) => b.getBoundingClientRect().right > root.clientWidth + 0.5).length,
        };
      });
      expect(report.rows).toBeGreaterThan(2);
      expect(report.thin, "words broken across lines").toEqual([]);
      expect(report.scroll[0], "the page does not scroll sideways").toBeLessThanOrEqual(report.scroll[1]);
      expect(report.spill, "content inside its row").toBe(0);
      expect(report.outside, "actions inside the window").toBe(0);
    });
  }
}

test("at 200% text the action goes under the name when there is no room beside it, and stays beside it when there is", async ({ page }) => {
  await open(page, 390, { lang: "en", theme: "light", zoom: true });
  let row = page.getByRole("listitem").filter({ hasText: "OpenAI spare" });
  let title = (await row.locator("div.font-medium").first().boundingBox())!;
  let action = (await row.getByRole("button", { name: /Replace the key/ }).boundingBox())!;
  expect(action.y, "the action under the name on a phone").toBeGreaterThanOrEqual(title.y + title.height - 1);

  // A wide window has room for the name and the action on one line, so nothing moves below.
  await open(page, 1280, { lang: "en", theme: "light", zoom: true });
  row = page.getByRole("listitem").filter({ hasText: "OpenAI spare" });
  title = (await row.locator("div.font-medium").first().boundingBox())!;
  action = (await row.getByRole("button", { name: /Replace the key/ }).boundingBox())!;
  expect(action.x, "the action beside the name on a wide window").toBeGreaterThan(title.x + title.width - 1);
  expect(title.width, "the name keeps room for whole words").toBeGreaterThan(200);
});

test("at the default text size the rows keep their columns", async ({ page }) => {
  await open(page, 1280, { lang: "en", theme: "light", zoom: false });
  const wide = page.getByRole("listitem").filter({ hasText: "OpenAI spare" });
  const title = (await wide.locator("div.font-medium").first().boundingBox())!;
  const badge = (await wide.getByText("Key refused").boundingBox())!;
  const action = (await wide.getByRole("button", { name: /Replace the key/ }).boundingBox())!;
  const when = (await wide.locator("time").boundingBox())!;
  expect(badge.x, "state beside the name").toBeGreaterThan(title.x + title.width - 1);
  expect(when.x, "time beside the state").toBeGreaterThan(badge.x);
  expect(action.x, "action at the end").toBeGreaterThan(when.x + when.width - 1);
  expect(Math.abs(action.y - title.y), "one line").toBeLessThan(title.height);

  // On a phone a row whose action is the ⋯ menu alone keeps the name and the menu on one line, the state under them.
  // (A row with the "Replace the key" button had its name squeezed to a sliver here; that is the bug, not the layout.)
  await open(page, 390, { lang: "en", theme: "light", zoom: false });
  const phone = page.getByRole("listitem").filter({ hasText: "Anthropic prod" });
  const t2 = (await phone.locator("div.font-medium").first().boundingBox())!;
  const a2 = (await phone.getByRole("button", { name: /Actions for/ }).boundingBox())!;
  const b2 = (await phone.getByText("Key works").boundingBox())!;
  expect(a2.x, "the menu beside the name").toBeGreaterThan(t2.x + t2.width - 1);
  expect(a2.y, "on the first line").toBeLessThan(t2.y + t2.height + 20);
  expect(b2.y, "state under them").toBeGreaterThan(t2.y + t2.height - 1);
});
