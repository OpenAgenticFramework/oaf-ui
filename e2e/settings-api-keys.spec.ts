// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Settings → API keys (oaf-ui#23, the part the API serves today) in a real browser, against `FakeApi`
 * through the development harness: a key made with a role and an expiry, its value shown once, Replace
 * (a new key, the old one kept until it is revoked), Revoke behind a confirmation, Spanish, a phone,
 * axe in both themes, and the section kept from anybody below admin.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const PATH = "/settings/api-keys";

async function visit(page: Page, query = "", theme: "light" | "dark" = "light") {
  await page.goto(`${HARNESS}?screens&at=${encodeURIComponent(PATH)}&theme=${theme}${query}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const table = (page: Page, name = "API keys in this workspace") => page.getByRole("table", { name });
const row = (page: Page, key: string) => table(page).getByRole("row").filter({ hasText: key });

test("create_key_value_shown_once", async ({ page }) => {
  await visit(page);
  await expect(page.getByRole("heading", { name: "No API keys yet" })).toBeVisible();
  await page.getByRole("button", { name: "New key" }).click();

  // The lowest role to start with; the expiry is a choice, and its date is said.
  await expect(page.getByRole("combobox", { name: "Role" })).toHaveText("Viewer");
  await page.getByLabel("Name").fill("Nightly export");
  await page.getByRole("combobox", { name: "Role" }).click();
  await page.getByRole("option", { name: "Builder" }).click();
  await expect(page.getByText(/^Expires on .+\. A key lasts at most a year\.$/)).toBeVisible();
  await page.getByRole("button", { name: "Create key" }).click();

  const value = page.getByTestId("api-key-value");
  await expect(value).toHaveValue(/^oaf_ak_/);
  const secret = await value.inputValue();
  await expect(page.getByText("Copy this key now. It is shown only once.")).toBeVisible();
  await expect(row(page, "Nightly export")).toContainText("Builder");
  await expect(row(page, "Nightly export")).toContainText("Active");

  await page.getByRole("button", { name: "I've saved it" }).click();
  await expect(value).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(secret);
});

test("replace_keeps_old_until_revoked", async ({ page }) => {
  await visit(page, "&api_keys");
  await expect(row(page, "CI deploy")).toContainText("Expires in 9 days");
  // Only the keys that still work have actions.
  await expect(row(page, "Old Zapier").getByRole("button")).toHaveCount(0);
  await expect(row(page, "Ana's test").getByRole("button")).toHaveCount(0);

  await page.getByRole("button", { name: "Replace CI deploy" }).click();
  await expect(page.getByTestId("api-key-value")).toHaveValue(/^oaf_ak_/);
  await expect(page.getByText(/The old key keeps working until you revoke it/)).toBeVisible();
  // Two keys named CI deploy now: the new one and the old one, both working.
  await expect(row(page, "CI deploy")).toHaveCount(2);

  await page.getByRole("button", { name: "Revoke the old one" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Revoke “CI deploy”?");
  await dialog.getByRole("button", { name: "Revoke key" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("The old key is revoked.")).toBeVisible();
  await expect(row(page, "CI deploy").filter({ hasText: "Revoked" })).toHaveCount(1);
  await expect(row(page, "CI deploy").filter({ hasText: "Active" })).toHaveCount(1);
});

test("revoke_asks_first", async ({ page }) => {
  await visit(page, "&api_keys");
  await page.getByRole("button", { name: "Revoke Nightly export" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("This cannot be undone.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(row(page, "Nightly export")).toContainText("Active");

  await page.getByRole("button", { name: "Revoke Nightly export" }).click();
  await dialog.getByRole("button", { name: "Revoke key" }).click();
  await expect(row(page, "Nightly export")).toContainText("Revoked");
  await expect(row(page, "Nightly export").getByRole("button")).toHaveCount(0);
});

test("api_keys_in_spanish", async ({ page }) => {
  await visit(page, "&lang=es&api_keys");
  const sections = page.getByRole("navigation", { name: "Secciones de la configuración" });
  await expect(sections.getByRole("link", { name: "Claves de API", exact: true })).toHaveAttribute("aria-current", "page");
  const es = page.getByRole("table", { name: "Claves de API de este espacio de trabajo" });
  await expect(es.getByRole("row").filter({ hasText: "CI deploy" })).toContainText("Vence en 9 días");
  await expect(es.getByRole("row").filter({ hasText: "Ana's test" })).toContainText("Revocada");
  await page.getByRole("button", { name: "Nueva clave" }).click();
  await expect(page.getByRole("combobox", { name: "Rol" })).toHaveText("Lector");
  await page.getByLabel("Nombre").fill("Panel");
  await page.getByRole("button", { name: "Crear clave" }).click();
  await expect(page.getByText("Copia esta clave ahora. Se muestra solo una vez.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ya la guardé" })).toBeVisible();
});

test("non_admin_does_not_see_api_keys", async ({ page }) => {
  for (const role of ["builder", "operator", "viewer"]) {
    await visit(page, `&role=${role}&api_keys`);
    const sections = page.getByRole("navigation", { name: "Settings sections" });
    await expect(sections.getByRole("link", { name: "General", exact: true }), role).toHaveAttribute("aria-current", "page");
    await expect(sections.getByRole("link", { name: "API keys", exact: true }), role).toHaveCount(0);
    await expect(page.getByText("CI deploy"), role).toHaveCount(0);
  }
});

test("on a phone each key is a card and the page does not scroll sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "&api_keys");
  await expect(row(page, "CI deploy")).toBeVisible();
  const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: window.innerWidth }));
  expect(widths.page).toBeLessThanOrEqual(widths.screen);
  // A card: the column names are said beside the values.
  await expect(row(page, "CI deploy")).toContainText("Expires");
  const box = (await row(page, "CI deploy").boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  for (const name of ["Replace CI deploy", "Revoke CI deploy"]) {
    const b = (await page.getByRole("button", { name }).boundingBox())!;
    expect(b.x + b.width, name).toBeLessThanOrEqual(390);
  }
});

test("on a phone the value shown once comes into view with the focus on it (review-424 P2-3)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "&api_keys");
  // CI deploy's card is below the fold at 390 px; its Replace is pressed from there.
  const replace = page.getByRole("button", { name: "Replace CI deploy" });
  await replace.scrollIntoViewIfNeeded();
  await replace.click();
  const value = page.getByTestId("api-key-value");
  await expect(value).toBeFocused();
  await expect(value).toBeInViewport();
});

test("the focus returns to Revoke when its dialog is closed with Escape (review-424 P2-1)", async ({ page }) => {
  await visit(page, "&api_keys");
  const revoke = page.getByRole("button", { name: "Revoke Nightly export" });
  await revoke.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(revoke).toBeFocused();
});

for (const theme of ["light", "dark"] as const) {
  test(`api keys pass axe (${theme})`, async ({ page }) => {
    await visit(page, "&api_keys", theme);
    await inTheme(page, theme);
    await expect(row(page, "CI deploy")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} list`).toEqual([]);

    await page.getByRole("button", { name: "New key" }).click();
    await expect(page.getByRole("combobox", { name: "Role" })).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} form`).toEqual([]);
    await page.getByLabel("Name").fill("Axe");
    await page.getByRole("button", { name: "Create key" }).click();
    await expect(page.getByTestId("api-key-value")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} shown once`).toEqual([]);

    await page.getByRole("button", { name: "Revoke CI deploy" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await settled(page);
    expect(await axe(page, '[role="dialog"]'), `${theme} dialog`).toEqual([]);
  });
}
