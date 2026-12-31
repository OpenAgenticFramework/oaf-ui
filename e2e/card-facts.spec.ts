// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What an agent's and a workflow's card say (oaf-ui#104, `src/screens/shared/cardFacts.tsx`): Created by, Last run
 * and Last changed, in that order and the same words on both lists, in English and Spanish, on a desktop and a
 * phone. Last run's date opens that run with the pointer, while the card stays one link and one Tab stop.
 */
import { expect, test, type Page } from "./fixtures";

async function visit(page: Page, path: string, seed: string, ready: string) {
  await page.goto(`/ds-gallery.html?screens&at=${encodeURIComponent(path)}&theme=light${seed}`);
  await expect(page.locator("#main").getByRole("link", { name: ready, exact: true })).toBeVisible({ timeout: 15_000 });
}

const card = (page: Page, list: string, name: string) =>
  page.locator("#main").getByRole("list", { name: list }).getByRole("listitem").filter({ has: page.getByRole("link", { name, exact: true }) });

const WORDS = {
  en: { facts: ["Created by", "Last run", "Last changed"], you: "You", none: "No runs yet", agents: "Agents", workflows: "Workflows", lang: "" },
  es: { facts: ["Creado por", "Última ejecución", "Último cambio"], you: "Tú", none: "Aún sin ejecuciones", agents: "Agentes", workflows: "Flujos de trabajo", lang: "&lang=es" },
};

for (const [lang, w] of Object.entries(WORDS)) {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    test(`agents (${lang}, ${width} px): who made each one and its last run, the date a shortcut to the run`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await visit(page, "/agents", `&chat_agent${w.lang}`, "Support bot");
      const bot = card(page, w.agents, "Support bot");
      await expect(bot.locator("dt")).toHaveText(w.facts);
      await expect(bot.locator("dd").first()).toHaveText(w.you);
      await expect(card(page, w.agents, "Draft helper").getByText(w.none)).toBeVisible();
      // The card is still one link (the date is out of the accessibility tree) and nothing scrolls sideways.
      await expect(bot.getByRole("link")).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const date = bot.getByTestId("last-run-link");
      await expect(date).toBeVisible();
      await date.click();
      await expect(page).toHaveURL(/\/runs\/[^/?]+$/);
    });

    test(`workflows (${lang}, ${width} px): who made each one and its last run, the date a shortcut to the run`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await visit(page, "/workflows", `&mapping${w.lang}`, "Lead routing");
      const leads = card(page, w.workflows, "Lead routing");
      await expect(leads.locator("dt")).toHaveText(w.facts);
      await expect(leads.locator("dd").first()).toHaveText(w.you);
      await expect(leads.getByRole("link")).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const date = leads.getByTestId("last-run-link");
      await expect(date).toBeVisible();
      await date.click();
      await expect(page).toHaveURL(/\/runs\/[^/?]+$/);
    });
  }
}

test("Tab goes from one card to the next: the date shortcut takes no focus", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visit(page, "/agents", "&chat_agent", "Support bot");
  const cards = page.locator("#main").getByRole("list", { name: "Agents" }).getByRole("listitem");
  await expect(cards.nth(0).getByTestId("last-run-link").or(cards.nth(1).getByTestId("last-run-link"))).toBeVisible();
  await cards.nth(0).getByRole("link").focus();
  await page.keyboard.press("Tab");
  await expect(cards.nth(1).getByRole("link")).toBeFocused();
});
