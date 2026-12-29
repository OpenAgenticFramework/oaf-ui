// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The display face (TOKENS.md "Display face"): h1 and h2 draw IBM Plex Sans SemiBold from the app's own origin, the
 * body stays on the system stack, and at 200 % text the titles wrap inside their boxes.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";
const screen = (path: string, query = "") => `${HARNESS}?screens&path=${encodeURIComponent(path)}&theme=light${query}`;
const HOME = screen("/");
const AGENT = screen("/agents/agt_1", "&chat_agent");

async function openWithFonts(page: Page, url: string) {
  await page.goto(url);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.locator("h1").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test("h1 and h2 draw IBM Plex Sans SemiBold from the app's origin; the body stays on the system stack", async ({ page, baseURL }) => {
  const fonts: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "font" || /\.(woff2?|ttf|otf)(\?|$)/.test(r.url())) fonts.push(r.url());
  });
  await openWithFonts(page, HOME);
  // The face is loaded, not only declared: check() is true once every face the string needs is ready.
  await expect.poll(() => page.evaluate(() => document.fonts.check('600 1em "IBM Plex Sans"'))).toBe(true);
  expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/"/g, "") === "IBM Plex Sans" && f.status === "loaded"))).toBe(true);

  const families = await page.evaluate(() => {
    const family = (el: Element | null) => (el ? getComputedStyle(el).fontFamily : null);
    return { h1: family(document.querySelector("h1")), h2: family(document.querySelector("h2:not(.text-xs, .text-caption, .text-sm, .text-ui)")), body: family(document.body) };
  });
  expect(families.h1).toMatch(/^"?IBM Plex Sans"?,/);
  expect(families.h2).toMatch(/^"?IBM Plex Sans"?,/);
  expect(families.body).toMatch(/^ui-sans-serif,/);
  expect(families.body).not.toContain("Plex");

  // An h2 drawn at label size keeps the system face; at title size it takes the display face.
  const bySize = await page.evaluate(() =>
    ["text-sm", "text-ui", "text-caption", "text-title"].map((size) => {
      const h = document.createElement("h2");
      h.className = `${size} font-semibold`;
      h.textContent = "Probe";
      document.body.append(h);
      const family = getComputedStyle(h).fontFamily;
      h.remove();
      return [size, /^"?IBM Plex Sans"?,/.test(family)];
    }),
  );
  expect(bySize).toEqual([["text-sm", false], ["text-ui", false], ["text-caption", false], ["text-title", true]]);

  // Every font comes from this origin: no CDN, nothing the CSP (`font-src 'self' data:`) would have to allow.
  expect(fonts.length).toBeGreaterThan(0);
  const origin = new URL(baseURL!).origin;
  for (const url of fonts) expect(url.startsWith("data:") || new URL(url).origin === origin, url).toBe(true);
  // An English page needs the latin file only (IBM's unicode-range).
  expect(fonts.some((u) => u.includes("IBMPlexSans-SemiBold-Latin1"))).toBe(true);
});

/** Each visible h1 and h2: whether its text fits its box and whether it overlaps a sibling. */
async function titles(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("h1, h2")]
      .filter((h) => h.offsetParent !== null && h.getClientRects().length && h.innerText.trim() && !h.closest(".sr-only"))
      .map((h) => {
        const r = h.getBoundingClientRect();
        const siblings = [...(h.parentElement?.children ?? [])].filter((s) => s !== h && (s as HTMLElement).offsetParent !== null);
        const overlaps = siblings.some((s) => {
          const o = s.getBoundingClientRect();
          return o.width > 0 && o.height > 0 && o.left < r.right - 1 && o.right > r.left + 1 && o.top < r.bottom - 1 && o.bottom > r.top + 1;
        });
        return { text: h.innerText.trim().slice(0, 40), fits: h.scrollWidth <= h.clientWidth + 1, overlaps };
      }),
  );
}

for (const [name, url] of [["Home", HOME], ["the agent page", AGENT]] as const) {
  test(`at 200 % text the titles on ${name} wrap in their boxes and overlap nothing`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openWithFonts(page, url);
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    await page.evaluate(() => document.fonts.ready);
    const found = await titles(page);
    expect(found.length).toBeGreaterThan(0);
    for (const t of found) expect(t).toEqual({ text: t.text, fits: true, overlaps: false });
    // The page does not scroll sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
}
