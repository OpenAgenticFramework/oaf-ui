// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Closing the Share dialog with unsaved changes asks first (oaf-ui#457), in a real browser against `FakeApi`
 * through the development harness: a click outside asks and, while it asks, does nothing; Esc keeps editing;
 * Discard changes closes and the focus goes back to ⋯, as a close with nothing changed does; on a phone at
 * 200 % text the question fits without sideways scroll; axe on the dialog while it asks.
 */
import { expect, test, type Locator, type Page } from "./fixtures";
import { axe } from "./helpers";

const HARNESS = "/ds-gallery.html";

/** Words of an element's text that the browser broke across two lines (each word should sit on one line). */
async function brokenWords(el: Locator): Promise<string[]> {
  return el.evaluate((root) => {
    const broken: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      for (const match of text.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
        if (tops.size > 1) broken.push(match[0]);
      }
    }
    return broken;
  });
}

async function openShare(page: Page, query = "") {
  await page.goto(`${HARNESS}?screens&chat_agent&teams&role=admin&at=${encodeURIComponent("/agents")}&theme=light${query}`);
  await page.getByRole("link", { name: "Support bot" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Support bot" })).toBeVisible();
  await page.getByRole("button", { name: /More actions|Más acciones/ }).click();
  await page.getByRole("menuitem", { name: /^(Share|Compartir)$/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("combobox").first()).toBeVisible();
  return dialog;
}

test("share_discard_nothing_changed_closes_at_once_and_focus_goes_back_to_more", async ({ page }) => {
  const dialog = await openShare(page);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "More actions" })).toBeFocused();
});

test("share_discard_click_outside_asks_esc_keeps_editing_discard_returns_focus", async ({ page }) => {
  const dialog = await openShare(page);
  await dialog.getByRole("combobox", { name: "Add a person or a team" }).selectOption({ label: "Support" });
  await dialog.getByRole("button", { name: "Add", exact: true }).click();

  await page.mouse.click(8, 8);
  const question = dialog.getByRole("group", { name: "Discard your changes?" });
  await expect(question).toBeVisible();
  await expect(question).toBeFocused();
  await expect(question).toHaveAccessibleDescription("You added the Support team. None of it is saved yet.");
  expect(await axe(page, "[role=dialog]")).toEqual([]);
  // While it asks, a click outside does nothing.
  await page.mouse.click(8, 8);
  await expect(question).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await expect(dialog.getByRole("combobox", { name: "Access for the Support team" })).toBeEnabled();

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await question.getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "More actions" })).toBeFocused();

  // Nothing was saved: the team is not there when the dialog opens again.
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Share" }).click();
  await expect(page.getByRole("dialog").getByRole("combobox", { name: "Add a person or a team" })).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("combobox", { name: "Access for the Support team" })).toHaveCount(0);
});

test("share_discard_workflow_page_focus_goes_back_to_more", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&mapping&role=admin&theme=light&at=${encodeURIComponent("/workflows")}`);
  await page.locator("#main").getByRole("link", { name: "Lead routing", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lead routing" })).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("workflow-menu").click();
  await page.getByRole("menuitem", { name: "Share" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("combobox", { name: "Add a person or a team" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("workflow-menu")).toBeFocused();
});

test("share_discard_axe_spanish_dark_while_asking", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const dialog = await openShare(page, "&lang=es&theme=dark");
  await dialog.getByRole("combobox", { name: "Agregar a una persona o un equipo" }).selectOption({ label: "Support" });
  await dialog.getByRole("button", { name: "Agregar", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("group", { name: "¿Descartar tus cambios?" })).toBeFocused();
  expect(await axe(page, "[role=dialog]")).toEqual([]);
});

for (const lang of ["en", "es"] as const) {
  test(`share_discard_phone_200_percent_text_${lang}: the question fits, buttons stacked, no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const dialog = await openShare(page, `&lang=${lang}`);
    const en = lang === "en";
    const picker = dialog.getByRole("combobox", { name: en ? "Add a person or a team" : "Agregar a una persona o un equipo" });
    for (const team of ["Finance", "Support"]) {
      await picker.selectOption({ label: team });
      await dialog.getByRole("button", { name: en ? "Add" : "Agregar", exact: true }).click();
    }
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    await dialog.getByRole("button", { name: en ? "Cancel" : "Cancelar" }).click();
    const question = dialog.getByRole("group", { name: en ? "Discard your changes?" : "¿Descartar tus cambios?" });
    await expect(question).toBeFocused();
    await expect(question).toBeInViewport();
    const keep = question.getByRole("button", { name: en ? "Keep editing" : "Seguir editando" });
    const discard = question.getByRole("button", { name: en ? "Discard changes" : "Descartar cambios" });
    // Stacked on a phone, the primary on top (DialogFooter).
    expect((await discard.boundingBox())!.y).toBeLessThan((await keep.boundingBox())!.y);
    for (const button of [keep, discard]) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(36);
      // The touch target is the ds's hit-target (44 px min), wider than the drawn button when the button is short.
      const targetHeight = await button.evaluate((el) => parseFloat(getComputedStyle(el, "::after").height));
      expect(targetHeight).toBeGreaterThanOrEqual(44);
    }
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(await question.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    // Lines break between words, never inside one ("Descarta / r cambios").
    expect(await brokenWords(question)).toEqual([]);
  });
}
