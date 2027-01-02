// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * oaf-ui#13: the words load by language. The app's own page (`index.html`, `src/main.tsx`) fetches the
 * catalogue of the reader's language and only that one, and renders nothing before it is in: no text the
 * page ever paints, and no label, title or placeholder it ever sets, is a bare catalogue key. If the
 * catalogue cannot be fetched, the page says the service cannot be reached, in the reader's language,
 * with Try again.
 *
 * A person whose saved language is not the browser's sees the shell in their own language from its first
 * paint, never the browser's first (review of #456, P1-1).
 *
 * On the app's page the API is out of reach (every call to it is refused), so the page ends on the words the
 * app shows for that; what is checked is how the words got there.
 */
import { expect, test, type Page } from "./fixtures";

// The address the repository's `public/config.json` names, which the CSP run's policy allows; nothing answers there.
const API = "http://localhost:8000";
// The development server's module, or the production build's chunk (the CSP run serves a build).
const CATALOGUE = (language: "en" | "es") => new RegExp(`/(src/i18n/${language}\\.json|assets/${language}-[\\w-]+\\.js)(\\?.*)?$`);
const HARNESS = "/ds-gallery.html";

interface Painted {
  text: string;
  /** Painted inside the navigation landmark. */
  nav: boolean;
}

/**
 * Every string the page paints from the first paint on, one entry per text node and per label, title or
 * placeholder: a render adds a whole tree at once, so each text node under an added node is read on its own.
 */
async function recordText(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: { text: string; nav: boolean }[] = [];
    (window as unknown as { __oafText: typeof seen }).__oafText = seen;
    const ATTRIBUTES = ["aria-label", "title", "placeholder"];
    const keep = (text: string | null | undefined, at: Node) => {
      const trimmed = text?.trim();
      const element = at instanceof Element ? at : at.parentElement;
      if (trimmed) seen.push({ text: trimmed, nav: element?.closest("nav") != null });
    };
    const readElement = (element: Element) => {
      for (const name of ATTRIBUTES) keep(element.getAttribute(name), element);
    };
    const read = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) return keep(root.nodeValue, root);
      if (!(root instanceof Element)) return;
      readElement(root);
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeType === Node.TEXT_NODE) keep(node.nodeValue, node);
        else readElement(node as Element);
      }
    };
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "childList") record.addedNodes.forEach(read);
        else if (record.type === "characterData") keep(record.target.nodeValue, record.target);
        else if (record.type === "attributes" && record.attributeName) keep((record.target as Element).getAttribute(record.attributeName), record.target);
      }
    }).observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
  });
}

async function painted(page: Page): Promise<Painted[]> {
  return page.evaluate(() => (window as unknown as { __oafText: Painted[] }).__oafText);
}

async function keysPainted(page: Page): Promise<string[]> {
  // A key is lower-case words joined by dots with nothing around it ("ds.retry", "boot_failure.retry").
  return (await painted(page)).map(({ text }) => text).filter((text) => /^[a-z0-9_]+(\.[a-z0-9_]+)+$/.test(text));
}

async function openApp(page: Page): Promise<string[]> {
  const fetched: string[] = [];
  page.on("request", (request) => fetched.push(request.url()));
  await page.route("**/config.json", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ apiBaseUrl: API }) }));
  // The catalogues arrive well after the config, so a page that rendered without waiting for its words would
  // paint keys first, and the key check would see them.
  for (const language of ["en", "es"] as const) {
    await page.route(CATALOGUE(language), async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.fallback();
    });
  }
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
      // Whatever the first paint holds is read before anything else is waited for.
      await expect(page.locator("#root")).not.toBeEmpty();
      expect(await keysPainted(page), "keys painted").toEqual([]);
      await expect(page.locator("#root")).toContainText(words);
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      expect(fetched.filter((url) => CATALOGUE(language).test(url)), `the ${language} catalogue`).toHaveLength(1);
      expect(fetched.filter((url) => CATALOGUE(other).test(url)), `the ${other} catalogue`).toEqual([]);
      expect(await keysPainted(page), "keys painted").toEqual([]);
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

test.describe("a person who saved Spanish, in an English browser", () => {
  test.use({ locale: "en-US" });

  test("the shell paints in Spanish from its first paint, never in English first", async ({ page }) => {
    await recordText(page);
    // `lang=es` is the saved language the signed-in person's account holds.
    await page.goto(`${HARNESS}?screens&theme=light&lang=es&at=${encodeURIComponent("/agents")}`);
    const nav = page.getByRole("navigation").first();
    await expect(nav.getByText("Agentes", { exact: true }).first()).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    const english = ["Home", "Agents", "Workflows", "Runs", "Connections", "Templates", "Settings"];
    expect((await painted(page)).filter(({ text, nav: inNav }) => inNav && english.includes(text)).map(({ text }) => text)).toEqual([]);
    expect(await keysPainted(page)).toEqual([]);
  });

  test("the next visit on the same device starts in Spanish: the app's page fetches only the Spanish words", async ({ page }) => {
    await page.goto(`${HARNESS}?screens&theme=light&lang=es&at=${encodeURIComponent("/agents")}`);
    await expect(page.getByRole("navigation").first().getByText("Agentes", { exact: true }).first()).toBeVisible();
    // The app's own page on the same device, signed out: the browser still says English.
    const fetched = await openApp(page);
    await expect(page.getByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    expect(fetched.filter((url) => CATALOGUE("es").test(url)), "the es catalogue").toHaveLength(1);
    expect(fetched.filter((url) => CATALOGUE("en").test(url)), "the en catalogue").toEqual([]);
    expect(await keysPainted(page)).toEqual([]);
  });
});

// The screens' own words load with each screen (oaf-ui#13), not with the first page: each screen still paints its
// words from its first paint, in either language, and never a key while its chunk and its words come in.
const SCREENS = [
  "/",
  "/agents",
  // The harness plants this agent only when asked.
  "/agents/agt_1&chat_agent",
  "/agents/build",
  "/workflows",
  "/workflows/build",
  "/runs",
  "/runs/run_1",
  "/runs/pending",
  "/connections",
  "/connections/services",
  "/templates/newsletter",
  "/settings",
  "/settings/people",
  "/settings/usage",
  "/operator/maintenance",
  "/operator/workspaces",
];

for (const [language, skip] of [
  ["en", "Skip to content"],
  ["es", "Ir al contenido"],
] as const) {
  test.describe(`each screen in ${language}`, () => {
    for (const at of SCREENS) {
      test(`${at} paints its words and never a key`, async ({ page }) => {
        await recordText(page);
        const [path, ...flags] = at.split("&");
        await page.goto(`${HARNESS}?screens&theme=light&lang=${language}&at=${encodeURIComponent(path)}${flags.map((flag) => `&${flag}`).join("")}`);
        // The shell is in the reader's language on every screen, the agent panel included, where the navigation is folded.
        // Read from the page, not the accessibility tree: /agents/build and /workflows/build open their New dialog, which
        // is modal and hides the shell behind it from assistive technology, the skip link included, by design.
        await expect(page.locator('a[href="#main"]')).toHaveText(skip);
        // A builder names its page with a level-2 heading; every screen has one heading at least.
        await expect(page.getByRole("heading").first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        expect(await keysPainted(page), "keys painted").toEqual([]);
      });
    }
  });
}
