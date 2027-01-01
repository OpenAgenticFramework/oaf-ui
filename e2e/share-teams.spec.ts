// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Sharing an agent with a team (oaf-ui#436) in a real browser, against `FakeApi` through the development
 * harness: a team picked from the Teams heading of the one picker, saved at Can use and read back; its
 * level changed and the share removed in Spanish; the dialog on a phone without sideways scroll; axe on
 * the open dialog.
 */
import { expect, test, type Page } from "./fixtures";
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
