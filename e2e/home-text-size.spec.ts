// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Home at an enlarged text size (oaf-ui#403, WCAG 1.4.4 and 1.4.10): with the root text at 200%, a returning person
 * (away for weeks, so the link names a date, the longest wording) sees Home no wider than the window at 320, 390 and
 * 1280 px, in English and in Spanish, and "See runs since ..." wraps instead of pushing the page sideways.
 */
import { expect, test, type Page } from "./fixtures";

const AWAY_MS = 20 * 86_400_000;

async function openHome(page: Page, width: number, lang: "en" | "es", text = "200%") {
  await page.addInitScript((away) => {
    // A visit stored weeks ago: the link then carries a date, not a time of day.
    const real = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      if (key.startsWith("oaf.home.last-visit.")) return new Date(Date.now() - away).toISOString();
      return real.call(this, key);
    };
  }, AWAY_MS);
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/ds-gallery.html?screens&assistant=ready&onboarded&home_since=long&theme=light&lang=${lang}&at=${encodeURIComponent("/")}`);
  await expect(page.locator("#main")).toBeVisible();
  await expect(page.getByTestId("home-see-all")).toBeVisible({ timeout: 15_000 });
  await page.evaluate((size) => (document.documentElement.style.fontSize = size), text === "100%" ? "" : text);
  // Two frames: the container queries settle after the text grows.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

for (const lang of ["en", "es"] as const) {
  for (const width of [320, 390, 1280]) {
    test(`Home at 200% text, ${lang} and ${width} px: no sideways scroll, and "See runs since" wraps`, async ({ page }) => {
      await openHome(page, width, lang);
      const report = await page.evaluate(() => {
        const root = document.documentElement;
        const link = document.querySelector<HTMLElement>('[data-testid="home-see-all"]')!;
        const since = document.querySelector<HTMLElement>('[data-testid="home-since"]')!;
        const box = (e: HTMLElement) => e.getBoundingClientRect();
        // Whatever reaches past the window's right edge (the page's own scroll comes from the widest of these).
        const past = [...document.querySelectorAll<HTMLElement>("#main *")]
          .filter((e) => box(e).width > 0 && box(e).right > root.clientWidth + 1)
          .slice(0, 5)
          .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)}`);
        return {
          scroll: [root.scrollWidth, root.clientWidth],
          past,
          link: { text: link.textContent, right: box(link).right, whiteSpace: getComputedStyle(link).whiteSpace },
          sinceWidth: box(since).width,
        };
      });
      expect(report.scroll[0], `the page does not scroll sideways (past the edge: ${report.past.join(", ")})`).toBeLessThanOrEqual(report.scroll[1]);
      expect(report.link.right, `"${report.link.text}" stays inside the window`).toBeLessThanOrEqual(report.scroll[1] + 1);
      expect(report.link.whiteSpace, "the link may wrap").not.toBe("nowrap");
      // The block keeps most of the window (the shell's gutter is the rest), not the 150 px sliver it had.
      expect(report.sinceWidth, "the block keeps room").toBeGreaterThan(Math.min(report.scroll[1] * 0.6, 500));
    });
  }
}

test("Home's two columns stay at the default text size from 1200 px, and fold to one at 200% text", async ({ page }) => {
  const place = () =>
    page.evaluate(() => {
      const box = (s: string) => document.querySelector<HTMLElement>(s)!.getBoundingClientRect();
      const start = box(".home-start");
      const since = box('[data-testid="home-since"]');
      return { beside: since.left >= start.right - 1, below: since.top >= start.bottom - 1, width: since.width };
    });
  for (const width of [1200, 1280, 1440]) {
    await openHome(page, width, "en", "100%");
    expect(await place(), `${width} px, default text: columns side by side`).toMatchObject({ beside: true });
  }
  await openHome(page, 1280, "en");
  const folded = await place();
  expect(folded, "200% text at 1280 px: one column").toMatchObject({ beside: false, below: true });
  expect(folded.width, "the list has the page's width, not a sliver").toBeGreaterThan(500);
});

/** The words of Home's heading that a line break falls inside (a word's text spans more than one line box). */
async function brokenWords(page: Page) {
  return page.evaluate(() => {
    const h1 = document.querySelector("#main h1")!;
    const node = [...h1.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)!;
    const text = node.textContent ?? "";
    const broken: string[] = [];
    for (const m of text.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(node, m.index!);
      range.setEnd(node, m.index! + m[0].length);
      const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
      if (tops.size > 1) broken.push(m[0]);
    }
    return broken;
  });
}

for (const [lang, width] of [["en", 390], ["es", 390], ["en", 320], ["es", 320]] as const) {
  test(`Home's heading at 200% text and ${width} px (${lang}): no word is broken, and it sits under the menu button`, async ({ page }) => {
    await openHome(page, width, lang);
    expect(await brokenWords(page), "words broken across lines").toEqual([]);
    const { heading, button } = await page.evaluate(() => {
      const el = document.querySelector("#main h1")!;
      const h1 = el.getBoundingClientRect();
      const menu = [...document.querySelectorAll<HTMLElement>("button")].find((b) => b.getBoundingClientRect().left < 40 && b.getBoundingClientRect().top < 40 && b.getBoundingClientRect().width > 0);
      // Where the words start: the box less its padding.
      return { heading: { top: h1.top + parseFloat(getComputedStyle(el).paddingTop), left: h1.left + parseFloat(getComputedStyle(el).paddingLeft) }, button: menu ? { bottom: menu.getBoundingClientRect().bottom } : null };
    });
    expect(button, "the menu button is found").not.toBeNull();
    expect(heading.top, "the heading starts under the button, not beside it").toBeGreaterThanOrEqual(button!.bottom - 1);
  });
}

test("Home's heading keeps its place beside the menu button at the default text size on a phone", async ({ page }) => {
  await openHome(page, 390, "es", "100%");
  const { heading, menu } = await page.evaluate(() => {
    const el = document.querySelector("#main h1")!;
    const box = el.getBoundingClientRect();
    const h1 = { left: box.left + parseFloat(getComputedStyle(el).paddingLeft), top: box.top + parseFloat(getComputedStyle(el).paddingTop) };
    const b = [...document.querySelectorAll<HTMLElement>("button")].find((e) => e.getBoundingClientRect().left < 40 && e.getBoundingClientRect().top < 40 && e.getBoundingClientRect().width > 0)!;
    return { heading: h1, menu: b.getBoundingClientRect() };
  });
  expect(heading.left, "beside the button").toBeGreaterThanOrEqual(menu.right - 1);
  expect(heading.top, "level with the button").toBeLessThan(menu.bottom);
});

test("a role without New agent or New workflow: the groups sit side by side at the default text size and fold at 200%, with no sideways scroll", async ({ page }) => {
  await page.addInitScript((away) => {
    const real = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      return key.startsWith("oaf.home.last-visit.") ? new Date(Date.now() - away).toISOString() : real.call(this, key);
    };
  }, AWAY_MS);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/ds-gallery.html?screens&assistant=ready&onboarded&home_since=long&role=operator&theme=light&at=${encodeURIComponent("/")}`);
  await expect(page.getByTestId("home-see-all")).toBeVisible({ timeout: 15_000 });
  const groups = () =>
    page.evaluate(() => {
      const g = [...document.querySelectorAll<HTMLElement>(".home-group")].map((e) => e.getBoundingClientRect());
      return { count: g.length, beside: g.length > 1 && g[1].left >= g[0].right - 1, wide: document.documentElement.scrollWidth <= document.documentElement.clientWidth };
    });
  const at100 = await groups();
  expect(at100.count, "two or more groups").toBeGreaterThan(1);
  expect(at100, "default text").toMatchObject({ beside: true, wide: true });
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  expect(await groups(), "200% text").toMatchObject({ beside: false, wide: true });
});
