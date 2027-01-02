// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Sharing an agent with a team (oaf-ui#436) in a real browser, against `FakeApi` through the development
 * harness: a team picked from the Teams heading of the one picker, saved at Can use and read back; its
 * level changed and the share removed in Spanish; the dialog on a phone without sideways scroll; axe on
 * the open dialog.
 */
import { expect, test, type Locator, type Page } from "./fixtures";
import { axe } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function openShare(page: Page, query = "") {
  await page.goto(`${HARNESS}?screens&chat_agent&teams&role=admin&at=${encodeURIComponent("/agents")}&theme=light${query}`);
  await page.getByRole("link", { name: "Support bot" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Support bot" })).toBeVisible();
  await page.getByRole("button", { name: /More actions|Más acciones/ }).click();
  await page.getByRole("menuitem", { name: /^(Share|Compartir)$/ }).click();
  return page.getByRole("dialog");
}

test("share_agent_with_team", async ({ page }) => {
  const dialog = await openShare(page);
  await expect(dialog).toHaveAccessibleName("Share Support bot");
  const picker = dialog.getByRole("combobox", { name: "Add a person or a team" });
  // Teams first, each group under its own heading.
  await expect(picker.locator("optgroup")).toHaveCount(2);
  await expect(picker.locator("optgroup").first()).toHaveAttribute("label", "Teams");
  await expect(picker.locator("optgroup").nth(1)).toHaveAttribute("label", "People");
  await picker.selectOption({ label: "Support" });
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.getByRole("combobox", { name: "Access for the Support team" })).toHaveValue("use");
  await expect(dialog.getByRole("button", { name: "Remove the Support team" })).toBeVisible();
  expect(await axe(page, "[role=dialog]")).toEqual([]);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Read back: the team is there when the dialog opens again.
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Share" }).click();
  await expect(page.getByRole("dialog").getByRole("combobox", { name: "Access for the Support team" })).toHaveValue("use");
});

test("share_team_level_and_remove_in_spanish", async ({ page }) => {
  const dialog = await openShare(page, "&lang=es");
  const picker = dialog.getByRole("combobox", { name: "Agregar a una persona o un equipo" });
  await expect(picker.locator("optgroup").first()).toHaveAttribute("label", "Equipos");
  for (const team of ["Finance", "Support"]) {
    await picker.selectOption({ label: team });
    await dialog.getByRole("button", { name: "Agregar", exact: true }).click();
  }
  await dialog.getByRole("combobox", { name: "Acceso del equipo Finance" }).selectOption({ label: "Puede editar" });
  await dialog.getByRole("button", { name: "Quitar al equipo Support" }).click();
  await expect(dialog.getByRole("combobox", { name: "Acceso del equipo Support" })).toHaveCount(0);
  await expect(dialog.getByText("Equipo", { exact: true })).toHaveCount(1);
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Más acciones" }).click();
  await page.getByRole("menuitem", { name: "Compartir" }).click();
  const again = page.getByRole("dialog");
  await expect(again.getByRole("combobox", { name: "Acceso del equipo Finance" })).toHaveValue("edit");
  await expect(again.getByRole("combobox", { name: "Acceso del equipo Support" })).toHaveCount(0);
});

test("share_dialog_on_a_phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const dialog = await openShare(page);
  await dialog.getByRole("combobox", { name: "Add a person or a team" }).selectOption({ label: "Support" });
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  const level = dialog.getByRole("combobox", { name: "Access for the Support team" });
  await expect(level).toBeVisible();
  // The controls sit under the name on a phone, and nothing scrolls sideways.
  const name = dialog.getByText("Support", { exact: true });
  expect((await level.boundingBox())!.y).toBeGreaterThan((await name.boundingBox())!.y);
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

/**
 * How many pixels of a select's chosen words do not fit in it: the browser sizes an auto-width copy that
 * holds only the chosen option, in the same place and font, and the select is compared with it. A
 * native select cannot wrap, so words that do not fit are cut.
 */
async function cutBy(select: Locator): Promise<number> {
  return select.evaluate((el: HTMLSelectElement) => {
    const copy = document.createElement("select");
    copy.className = el.className;
    copy.style.cssText = "position:absolute;visibility:hidden;width:auto;min-width:0;max-width:none;flex:none";
    copy.append(new Option(el.selectedOptions[0]?.textContent ?? ""));
    el.parentElement!.append(copy);
    const needs = copy.getBoundingClientRect().width;
    copy.remove();
    return Math.max(0, Math.ceil(needs - el.getBoundingClientRect().width));
  });
}

for (const lang of ["en", "es"] as const) {
  test(`share_dialog_phone_200_percent_text_${lang}: no level and no prompt is cut`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const dialog = await openShare(page, `&lang=${lang}`);
    const picker = dialog.getByRole("combobox", { name: lang === "en" ? "Add a person or a team" : "Agregar a una persona o un equipo" });
    for (const team of ["Finance", "Support"]) {
      await picker.selectOption({ label: team });
      await dialog.getByRole("button", { name: lang === "en" ? "Add" : "Agregar", exact: true }).click();
    }
    await dialog.getByRole("combobox", { name: lang === "en" ? "Access for the Finance team" : "Acceso del equipo Finance" }).selectOption("edit");
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const selects = dialog.getByRole("combobox");
    await expect(selects).toHaveCount(4);
    for (const select of await selects.all()) {
      const name = await select.getAttribute("aria-label") ?? await select.evaluate((el) => el.id);
      expect(await cutBy(select), `${name} is cut`).toBe(0);
    }
    // Names wrap rather than end in an ellipsis.
    for (const name of await dialog.getByRole("listitem").locator(".font-medium").all())
      expect(await name.evaluate((el) => el.scrollWidth - el.clientWidth), await name.textContent() ?? "").toBeLessThanOrEqual(0);
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });
}
