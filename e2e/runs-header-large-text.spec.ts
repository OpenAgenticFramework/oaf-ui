// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The Runs header at an enlarged text size on a phone (oaf-ui#402, follow-up of #417): beside the menu button the
 * title and meta line keep a column that grows narrower the larger the text, so "Ejecuciones" broke inside the word
 * and the Needs you button took three lines. When less than about 9 rem is left beside the button (the page is under
 * 12 rem wide) the header drops under the button and uses the page's width, and the button's decorative hand goes.
 * At the default text size nothing moves.
 */
import { expect, test, type Page } from "./fixtures";

async function open(page: Page, width: number, lang: "en" | "es", size: string) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/ds-gallery.html?screens&workflow_run&pending&lang=${lang}&theme=light&at=${encodeURIComponent("/runs")}`);
  await expect(page.locator("#main tbody tr").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#main [data-testid='needs-you-link']:visible")).toBeVisible({ timeout: 15_000 });
  await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
  // Two frames: the container query settles after the text grows.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

for (const lang of ["es", "en"] as const) {
  for (const width of [390, 320]) {
    test(`Runs header at 200% text, ${lang} and ${width} px: no word of the title is broken and Needs you takes one or two lines`, async ({ page }) => {
      await open(page, width, lang, "200%");
      const report = await page.evaluate(() => {
        const root = document.documentElement;
        const h1 = document.querySelector("#main h1")!;
        const text = [...h1.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)!;
        // A word is broken when its text spans more than one line box.
        const broken = [...(text.textContent ?? "").matchAll(/\S+/g)]
          .filter((m) => {
            const range = document.createRange();
            range.setStart(text, m.index!);
            range.setEnd(text, m.index! + m[0].length);
            return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1;
          })
          .map((m) => m[0]);
        const link = [...document.querySelectorAll<HTMLElement>("#main [data-testid='needs-you-link']")].find((e) => e.getClientRects().length > 0)!;
        // The lines of the button: the tops of its visible parts (words, count, hand), within a few pixels of each other.
        const parts: DOMRect[] = [];
        for (const node of link.childNodes) {
          if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "") {
            const range = document.createRange();
            range.selectNodeContents(node);
            parts.push(range.getBoundingClientRect());
          } else if (node instanceof HTMLElement && node.getClientRects().length > 0) parts.push(node.getBoundingClientRect());
        }
        const lines = parts.map((r) => r.top + r.height / 2).sort((a, b) => a - b).reduce<number[]>((tops, y) => (tops.length && y - tops[tops.length - 1] < 8 ? tops : [...tops, y]), []).length;
        const box = link.getBoundingClientRect();
        return { scroll: [root.scrollWidth, root.clientWidth], broken, lines, left: box.left, right: box.right, hand: link.querySelector("svg") !== null && getComputedStyle(link.querySelector("svg")!).display !== "none" };
      });
      expect(report.scroll[0], "the page does not scroll sideways").toBeLessThanOrEqual(report.scroll[1]);
      expect(report.broken, "no word of the title is broken").toEqual([]);
      expect(report.lines, "Needs you takes one or two lines").toBeLessThanOrEqual(2);
      expect(report.hand, "the decorative hand is gone").toBe(false);
      expect(report.left, "the button starts at the page's edge (the gutter is 32 px at this size)").toBeLessThanOrEqual(40);
      expect(report.right, "the button stays inside the screen").toBeLessThanOrEqual(report.scroll[1]);
    });
  }
}

for (const lang of ["es", "en"] as const) {
  test(`Runs header at the default text size, ${lang}: nothing moves, and the title still sits beside the menu button`, async ({ page }) => {
    for (const width of [320, 360, 390, 430, 599]) {
      await open(page, width, lang, "");
      const boxes = () =>
        page.evaluate(() => [...document.querySelectorAll<HTMLElement>("#main *")].slice(0, 150).map((e) => {
          const b = e.getBoundingClientRect();
          return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)].join(",");
        }));
      const placed = await page.evaluate(() => {
        const b = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        const link = [...document.querySelectorAll<HTMLElement>("#main [data-testid='needs-you-link']")].find((e) => e.getClientRects().length > 0)!;
        return { title: b("#main h1").left, meta: b("#main [data-page] > :first-child > p").left, button: link.getBoundingClientRect().left, hand: getComputedStyle(link.querySelector("svg")!).display };
      });
      expect(placed.title, `${width} px: the title is beside the menu button`).toBeGreaterThan(40);
      expect(placed.meta, `${width} px: the meta line keeps the title's column`).toBe(placed.title);
      expect(placed.button, `${width} px: the button starts at the page's edge, left of the title`).toBeLessThan(placed.title);
      expect(placed.hand, `${width} px: the hand stays`).not.toBe("none");
      // The drop rule keys on the header block's hook: without it the page is the same, box for box.
      const withRule = await boxes();
      await page.evaluate(() => document.querySelector("#main [data-page] > :first-child")!.removeAttribute("data-menu-drop"));
      expect(await boxes(), `${width} px: no box moves`).toEqual(withRule);
    }
  });
}
