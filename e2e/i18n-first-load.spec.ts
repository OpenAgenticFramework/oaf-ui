// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * oaf-ui#13: the words load by language. The app's own page (`index.html`, `src/main.tsx`) fetches the
 * catalogue of the reader's language and only that one, and renders nothing before it is in: no text
 * node the page ever paints is a bare catalogue key. If the catalogue cannot be fetched, the page says
 * the service cannot be reached, in the reader's language, with Try again.
 *
 * The API is out of reach here (every call to it is refused), so the page ends on the words the app
 * shows for that; what is checked is how the words got there.
 */
import { expect, test, type Page } from "./fixtures";

// The address the repository's `public/config.json` names, which the CSP run's policy allows; nothing answers there.
const API = "http://localhost:8000";
// The development server's module, or the production build's chunk (the CSP run serves a build).
const CATALOGUE = (language: "en" | "es") => new RegExp(`/(src/i18n/${language}\\.json|assets/${language}-[\\w-]+\\.js)(\\?.*)?$`);

/** Every text node the page adds, from the first paint on, kept for the test to read. */
async function recordText(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __oafText: string[] }).__oafText = seen;
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          const text = node.textContent?.trim();
          if (text) seen.push(text);
        }
        if (record.type === "characterData" && record.target.textContent) seen.push(record.target.textContent.trim());
      }
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
}

async function keysPainted(page: Page): Promise<string[]> {
  const seen = await page.evaluate(() => (window as unknown as { __oafText: string[] }).__oafText);
  // A key is lower-case words joined by dots with nothing around it ("ds.retry", "boot_failure.retry").
  return seen.filter((text) => /^[a-z0-9_]+(\.[a-z0-9_]+)+$/.test(text));
}

async function openApp(page: Page): Promise<string[]> {
  const fetched: string[] = [];
  page.on("request", (request) => fetched.push(request.url()));
  await page.route("**/config.json", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ apiBaseUrl: API }) }));
  await page.route(`${API}/**`, (route) => route.abort("connectionrefused"));
  await recordText(page);
  await page.goto("/");
  return fetched;
}

for (const [language, locale, other, words] of [
  ["en", "en-GB", "es", /Sign in/],
  ["es", "es-ES", "en", /Iniciar sesión/],
] as const) {
  test.describe(`a reader in ${locale}`, () => {
    test.use({ locale });

    test(`the page fetches the ${language} words alone and never paints a key`, async ({ page }) => {
      const fetched = await openApp(page);
      await expect(page.locator("#root")).toContainText(words);
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      expect(fetched.filter((url) => CATALOGUE(language).test(url)), `the ${language} catalogue`).toHaveLength(1);
      expect(fetched.filter((url) => CATALOGUE(other).test(url)), `the ${other} catalogue`).toEqual([]);
      expect(await keysPainted(page)).toEqual([]);
    });
  });
}

test.describe("a reader in es-ES whose catalogue cannot be fetched", () => {
  test.use({ locale: "es-ES" });

  test("the page says the service cannot be reached, in Spanish, with Try again", async ({ page }) => {
    await page.route(CATALOGUE("es"), (route) => route.abort("connectionrefused"));
    await openApp(page);
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("No se puede contactar al servicio");
    await expect(alert.getByRole("button", { name: "Intentar de nuevo" })).toBeVisible();
    expect(await keysPainted(page)).toEqual([]);
  });
});
