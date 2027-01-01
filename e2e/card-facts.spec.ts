// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What an agent's and a workflow's card say (oaf-ui#104, `src/screens/shared/cardFacts.tsx`): Created by, Last run
 * and Last changed, in that order and the same words on both lists, in English and Spanish, on a desktop and a
 * phone. With a mouse, Last run's date opens that run while the card stays one link and one Tab stop; on a touch
 * screen the date is text and a tap anywhere on the card, the date included, opens the card.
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

const LISTS = [
  { kind: "agents", path: "/agents", seed: "&chat_agent", name: "Support bot", opens: /\/agents\/agt_[^/?]+/ },
  { kind: "workflows", path: "/workflows", seed: "&mapping", name: "Lead routing", opens: /\/workflows\/wf_[^/?]+/ },
] as const;

const listName = (w: (typeof WORDS)["en"], kind: "agents" | "workflows") => (kind === "agents" ? w.agents : w.workflows);

for (const [lang, w] of Object.entries(WORDS)) {
  for (const l of LISTS) {
    test(`${l.kind} (${lang}, 1440 px, mouse): who made each one and its last run, the date a shortcut to the run`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await visit(page, l.path, `${l.seed}${w.lang}`, l.name);
      const item = card(page, listName(w, l.kind), l.name);
      await expect(item.locator("dt")).toHaveText(w.facts);
      await expect(item.locator("dd").first()).toHaveText(w.you);
      if (l.kind === "agents") await expect(card(page, w.agents, "Draft helper").getByText(w.none)).toBeVisible();
      // The card is still one link: the date is out of the accessibility tree.
      await expect(item.getByRole("link")).toHaveCount(1);
      await item.getByTestId("last-run-link").click();
      await expect(page).toHaveURL(/\/runs\/[^/?]+$/);
    });
  }
}

test.describe("on a phone's touch screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  for (const [lang, w] of Object.entries(WORDS)) {
    for (const l of LISTS) {
      test(`${l.kind} (${lang}, 390 px, touch): the same facts, the date is text, and a tap on it opens the card`, async ({ page }) => {
        await visit(page, l.path, `${l.seed}${w.lang}`, l.name);
        const item = card(page, listName(w, l.kind), l.name);
        await expect(item.locator("dt")).toHaveText(w.facts);
        await expect(item.locator("dd").first()).toHaveText(w.you);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
        const date = item.locator("dd").nth(1).locator("time");
        await expect(date).toBeVisible();
        // No shortcut on touch: the date is plain text under the card's stretched link, so the card's own link is
        // what sits at the date's spot, and a tap there opens the card.
        await expect(item.getByTestId("last-run-link")).toHaveCount(0);
        const box = (await date.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        const top = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest("a")?.getAttribute("href") ?? "", [x, y]);
        expect(top).toMatch(l.opens);
        await page.touchscreen.tap(x, y);
        await expect(page).toHaveURL(l.opens);
      });
    }
  }
});

test("Tab goes from one card to the next and never stops on the date shortcut", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visit(page, "/agents", "&chat_agent", "Support bot");
  const cards = page.locator("#main").getByRole("list", { name: "Agents" }).getByRole("listitem");
  await expect(cards.getByTestId("last-run-link")).toHaveCount(1);
  await cards.nth(0).getByRole("link").focus();
  await page.keyboard.press("Tab");
  await expect(cards.nth(1).getByRole("link")).toBeFocused();
  // Shift+Tab back, then on past the last card: the date is never the focused element.
  await page.keyboard.press("Shift+Tab");
  await expect(cards.nth(0).getByRole("link")).toBeFocused();
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? "")).not.toBe("last-run-link");
  }
});
