// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The card grid at an enlarged text size (oaf-ui#361, WCAG 1.4.4 and 1.4.10): with the root text at 200%, on a
 * 320 px phone, a phone and a desktop, the cards of the lists that use `LinkCard` (Workflows, Agents) fit the viewport (the page does
 * not scroll sideways), no card name is cut (the two-line clamp is lifted once the card is narrow), and the status,
 * the facts' labels and their values each keep room for whole words instead of a letter per line.
 */
import { expect, test, type Page } from "./fixtures";

const LISTS = [
  { name: "Workflows", at: "/workflows", seed: "&workflow_trios&long_run" },
  { name: "Agents", at: "/agents", seed: "&chat_agent" },
];

async function open(page: Page, width: number, at: string, seed: string) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/ds-gallery.html?screens${seed}&theme=light&at=${encodeURIComponent(at)}`);
  await expect(page.locator("#main h1")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#main .oaf-link-card").first()).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  // Two frames: the container query settles after the text grows.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

for (const { name, at, seed } of LISTS) {
  for (const width of [320, 390, 1440]) {
    test(`${name} at 200% text and ${width} px: the cards fit and no name is cut`, async ({ page }) => {
      await open(page, width, at, seed);
      const report = await page.evaluate(() => {
        const root = document.documentElement;
        const cards = [...document.querySelectorAll<HTMLElement>("#main .oaf-link-card")];
        return {
          scroll: [root.scrollWidth, root.clientWidth],
          cards: cards.length,
          outside: cards.filter((c) => c.getBoundingClientRect().right > root.clientWidth + 0.5 || c.getBoundingClientRect().left < -0.5).length,
          // A card's own content wider than the card: a child that runs past its edge.
          spill: cards.filter((c) => c.scrollWidth > c.clientWidth + 1).length,
          cut: cards.flatMap((c) => [...c.querySelectorAll<HTMLElement>(".oaf-link-card__title > a")].filter((a) => a.scrollHeight > a.clientHeight + 1).map((a) => a.textContent)),
          // A name or a value broken inside a word: its box is narrower than its longest word, at its own font. (A
          // short name is naturally narrow, so the box is compared with the word, not with a fixed size.)
          thin: cards.flatMap((c) =>
            [...c.querySelectorAll<HTMLElement>(".oaf-link-card__title > a, dd")]
              .filter((e) => {
                const ctx = document.createElement("canvas").getContext("2d")!;
                ctx.font = getComputedStyle(e).font;
                const longest = Math.max(...(e.textContent ?? "").split(/\s+/).map((word) => ctx.measureText(word).width));
                return e.getBoundingClientRect().width < longest - 1;
              })
              .map((e) => e.textContent),
          ),
        };
      });
      expect(report.cards).toBeGreaterThan(0);
      expect(report.scroll[0], "the page does not scroll sideways").toBeLessThanOrEqual(report.scroll[1]);
      expect(report.outside, "cards inside the viewport").toBe(0);
      expect(report.spill, "content inside its card").toBe(0);
      expect(report.cut, "names cut by the clamp").toEqual([]);
      expect(report.thin, "words broken across lines").toEqual([]);
    });
  }
}

test("a narrow card puts the status under its name and each value under its label; a wide card keeps them side by side", async ({ page }) => {
  await open(page, 320, "/workflows", "&workflow_trios");
  const narrow = page.locator("#main .oaf-link-card", { hasText: "Lead finder" });
  const title = (await narrow.locator(".oaf-link-card__title").boundingBox())!;
  const status = (await narrow.locator(".oaf-link-card__status").boundingBox())!;
  expect(status.y, "status under the name").toBeGreaterThanOrEqual(title.y + title.height - 1);
  const dt = (await narrow.locator("dt").first().boundingBox())!;
  const dd = (await narrow.locator("dd").first().boundingBox())!;
  expect(dd.y, "value under its label").toBeGreaterThanOrEqual(dt.y + dt.height - 1);

  // At the default text size, the same card on a phone is not touched: status beside the name, two columns.
  await page.setViewportSize({ width: 390, height: 900 });
  await page.evaluate(() => (document.documentElement.style.fontSize = ""));
  const wide = page.locator("#main .oaf-link-card", { hasText: "Lead finder" });
  const t2 = (await wide.locator(".oaf-link-card__title").boundingBox())!;
  const s2 = (await wide.locator(".oaf-link-card__status").boundingBox())!;
  expect(s2.y, "status beside the name").toBeLessThan(t2.y + t2.height);
  expect(s2.x).toBeGreaterThan(t2.x);
  const dt2 = (await wide.locator("dt").first().boundingBox())!;
  const dd2 = (await wide.locator("dd").first().boundingBox())!;
  expect(dd2.x, "value beside its label").toBeGreaterThan(dt2.x + dt2.width - 1);
});
