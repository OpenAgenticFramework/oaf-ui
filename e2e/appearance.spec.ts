// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The appearance (TOKENS.md › Themes, C1b; DS-3). The default follows the device, signed in or out,
 * from the first paint: `public/theme-boot.js` sets the class before the app loads, so the page never
 * shows the other theme first. Light or dark is the person's override, from the account menu's theme
 * group, which marks the current choice (as the language group does); it wins over the system and
 * survives a reload with no flash.
 *
 * "No flash" is measured on the root's class over the whole load: a recorder installed before any of
 * the page's scripts notes every change of the `dark` class and whether `<body>` existed yet. A change
 * before `<body>` is parsed comes before anything is painted (the first paint's theme); a change after
 * it is a flash, since the page may already show the other theme.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, finishTransitions, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
type Scheme = "light" | "dark";
const other = (s: Scheme): Scheme => (s === "dark" ? "light" : "dark");

/** Records each change of the root's theme, and whether it came before `<body>` (before any paint). */
async function recordThemes(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: { theme: string; early: boolean }[] = [];
    (window as unknown as { __themes: typeof seen }).__themes = seen;
    let last = "light";
    new MutationObserver(() => {
      const now = document.documentElement?.classList.contains("dark") ? "dark" : "light";
      if (now !== last) seen.push({ theme: now, early: document.body === null });
      last = now;
    }).observe(document, { attributes: true, attributeFilter: ["class"], subtree: true });
  });
}

/** The theme of the first paint, and every change after it (a flash, if any). */
async function painted(page: Page): Promise<{ first: string; later: string[] }> {
  const seen = await page.evaluate(() => (window as unknown as { __themes: { theme: string; early: boolean }[] }).__themes);
  return { first: seen.filter((s) => s.early).at(-1)?.theme ?? "light", later: seen.filter((s) => !s.early).map((s) => s.theme) };
}

/** The page's background is dark (luminance under half), read from the root as painted (the page ground lives there; the body is transparent). */
async function backgroundIsDark(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const [r, g, b] = getComputedStyle(document.documentElement).backgroundColor.match(/[\d.]+/g)!.map(Number);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
  });
}

/** Painted in `scheme` from the start, with no change after. */
function onlyIn(scheme: Scheme) {
  return { first: scheme, later: [] };
}

async function openAccountMenu(page: Page) {
  await page.getByRole("button", { name: /your account$/ }).click();
  await expect(page.getByRole("menu")).toBeVisible();
}

/** The check of a menu item, as drawn: present, and big enough to see (not a 0 x 0 inline span). */
async function markBox(page: Page, item: ReturnType<Page["getByRole"]>) {
  const mark = item.locator("svg[data-selected-mark]");
  if ((await mark.count()) === 0) return null;
  return mark.boundingBox();
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`system ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test("the app's own page paints the system's theme before the app loads", async ({ page }) => {
      // The app's module never runs: what is on screen is index.html and theme-boot.js alone.
      await page.route("**/src/main.tsx*", (route) => route.abort());
      await page.goto("/");
      await expect(page.locator("html")).toHaveClass(scheme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b).*$/);
      await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content", "light dark");
    });

    test("sign-in follows the system from the first paint, with no flash", async ({ page }) => {
      await recordThemes(page);
      await page.goto(`${HARNESS}?signedout&at=/sign-in`);
      await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
      await settled(page);
      await finishTransitions(page);
      expect(await painted(page)).toEqual(onlyIn(scheme));
      expect(await backgroundIsDark(page)).toBe(scheme === "dark");
      expect(await axe(page), `${scheme} /sign-in`).toEqual([]);
    });

    test("signed in on 'Follow the system', the page follows it, and the menu marks theme and language", async ({ page }) => {
      await recordThemes(page);
      await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/agents")}`);
      await expect(page.locator("#main h1")).toBeVisible();
      await settled(page);
      await finishTransitions(page);
      expect(await painted(page)).toEqual(onlyIn(scheme));
      expect(await backgroundIsDark(page)).toBe(scheme === "dark");

      await openAccountMenu(page);
      const menu = page.getByRole("menu");
      await expect(menu.getByText("Theme", { exact: true })).toBeVisible();
      const items = ["Light", "Dark", "Follow the system"].map((name) => menu.getByRole("menuitemradio", { name }));
      for (const item of items) await expect(item).toBeVisible();
      await expect(items[2]).toHaveAttribute("aria-checked", "true");
      await expect(items[0]).toHaveAttribute("aria-checked", "false");
      await expect(items[1]).toHaveAttribute("aria-checked", "false");
      const box = await markBox(page, items[2]);
      expect(box, "the current theme shows a mark").not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(12);
      expect(box!.height).toBeGreaterThanOrEqual(12);
      expect(await markBox(page, items[0])).toBeNull();

      const english = menu.getByRole("menuitemradio", { name: "English" });
      await expect(english).toHaveAttribute("aria-checked", "true");
      const lang = await markBox(page, english);
      expect(lang, "the current language shows a mark").not.toBeNull();
      expect(lang!.width).toBeGreaterThanOrEqual(12);
      await finishTransitions(page);
      // An open menu hides the page behind it (aria-hidden), so the scan is the menu.
      expect(await axe(page, "[role=menu]"), `${scheme} account menu`).toEqual([]);
    });

    test("choosing the other theme overrides the system and survives a reload with no flash", async ({ page }) => {
      const chosen = other(scheme);
      const label = chosen === "dark" ? "Dark" : "Light";
      await recordThemes(page);
      await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/agents")}`);
      await expect(page.locator("#main h1")).toBeVisible();
      await openAccountMenu(page);
      await page.getByRole("menuitemradio", { name: label }).click();
      await expect(page.locator("html")).toHaveClass(chosen === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b).*$/);
      expect(await page.evaluate(() => localStorage.getItem("oaf.theme"))).toBe(chosen);

      await page.reload();
      await expect(page.locator("#main h1")).toBeVisible();
      await settled(page);
      await finishTransitions(page);
      expect(await painted(page), "the reload painted the chosen theme from the start").toEqual(onlyIn(chosen));
      expect(await backgroundIsDark(page)).toBe(chosen === "dark");
      await openAccountMenu(page);
      const item = page.getByRole("menuitemradio", { name: label });
      await expect(item).toHaveAttribute("aria-checked", "true");
      expect(await markBox(page, item)).not.toBeNull();

      // Signed out on this device, the sign-in page keeps the choice from its first paint.
      await page.goto(`${HARNESS}?signedout&at=/sign-in`);
      await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
      await settled(page);
      expect(await painted(page)).toEqual(onlyIn(chosen));

      // Back to following the system: the device's copy goes, and the next load follows the system.
      await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/agents")}`);
      await expect(page.locator("#main h1")).toBeVisible();
      await openAccountMenu(page);
      await page.getByRole("menuitemradio", { name: "Follow the system" }).click();
      await expect(page.locator("html")).toHaveClass(scheme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b).*$/);
      expect(await page.evaluate(() => localStorage.getItem("oaf.theme"))).toBeNull();
      await page.reload();
      await expect(page.locator("#main h1")).toBeVisible();
      await settled(page);
      expect(await painted(page)).toEqual(onlyIn(scheme));
    });
  });
}

test("on 'Follow the system', a change of the system while the page is open changes the theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/agents")}`);
  await expect(page.locator("#main h1")).toBeVisible();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
});
