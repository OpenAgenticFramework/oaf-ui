// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Server, Addresses (oaf-ui#61): the API address and the interface addresses, with the review a save that cuts access
 * gets first, from a wide screen down to a 390-px phone, in English and Spanish, light and dark.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const CODE = "123456";
const LAN = "http://oaf.lan:8080";

/** Opens Addresses as the operator, with this page's address and a plain-http one, and answers the step-up. */
async function visitAddresses(page: Page, query = "&theme=light", spanish = false) {
  await page.goto(`${HARNESS}?screens&operator&origins&at=${encodeURIComponent("/operator/addresses")}${query}`);
  const dialog = page.getByRole("dialog", { name: spanish ? "Confirma que eres tú" : "Confirm it's you" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(spanish ? "Código" : "Code").fill(CODE);
  await dialog.getByRole("button", { name: spanish ? "Confirmar" : "Confirm" }).click();
  await expect(dialog).toBeHidden();
}

test("removing an address is reviewed in the page, then saved; the page's own address cannot be removed (oaf-ui#61)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitAddresses(page);
  await expect(page.getByRole("heading", { name: "Public addresses" })).toBeVisible();
  await expect(page.getByLabel("API address")).toHaveValue("https://api.acme.example");
  await expect(page.getByTestId("origin-here")).toContainText("You are using it now");
  await expect(page.getByTestId("origin-here").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("note")).toContainText("An address uses http, not https.");
  await settled(page);
  expect(await axe(page)).toEqual([]);

  // A typing mistake is said at the field once it is left, and Save sends nothing while it stands.
  await page.getByRole("button", { name: "Add address" }).click();
  const added = page.getByRole("textbox", { name: "Interface address 3" });
  await expect(added).toBeFocused();
  await added.fill("https://oaf.acme.example/");
  await added.blur();
  await expect(page.getByText("Leave out the path and the slash at the end.")).toBeVisible();
  await added.fill("https://oaf.acme.example");
  await page.getByRole("button", { name: `Remove ${LAN}` }).click();

  await page.getByRole("button", { name: "Save addresses" }).click();
  const review = page.getByRole("group", { name: "Review before saving" });
  await expect(review).toContainText(`Anyone who opens the interface from ${LAN} will no longer be able to use it.`);
  await expect(review.getByRole("heading", { name: "Review before saving" })).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await axe(page)).toEqual([]);
  await review.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Addresses saved.")).toBeVisible();
  await expect(review).toBeHidden();
  await expect(page.getByRole("textbox", { name: "Interface address 2" })).toHaveValue("https://oaf.acme.example");
});

test("typing the page's own address again stays an editable row with its error, and Save answers (oaf-ui#61)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitAddresses(page);
  const here = new URL(page.url()).origin;
  // The first address is what provider sign-in and emailed links use, and says so.
  await expect(page.getByTestId("origin-here").locator("..")).toContainText("emailed links");
  await page.getByRole("button", { name: "Add address" }).click();
  const added = page.getByRole("textbox", { name: "Interface address 3" });
  await added.fill(here);
  await expect(added).toBeFocused();
  await expect(page.getByTestId("origin-here")).toHaveCount(1);
  // Enter saves from the field: the duplicate is said there and the field keeps the focus.
  await added.press("Enter");
  await expect(page.getByText("This address is already in the list.")).toBeVisible();
  await expect(added).toBeFocused();
  // Save by pointer answers the same way.
  await page.getByRole("button", { name: "Save addresses" }).click();
  await expect(added).toBeFocused();
  await expect(page.getByRole("group", { name: "Review before saving" })).toHaveCount(0);
  await page.getByRole("button", { name: `Remove ${here}` }).click();
  await page.getByRole("button", { name: "Save addresses" }).click();
  await expect(page.getByText("Addresses saved.")).toBeVisible();
});

test("with the page's own address second, typing it into the first row is flagged there and Save answers (review-439b)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitAddresses(page, "&theme=light&lan-first");
  const here = new URL(page.url()).origin;
  const first = page.getByRole("textbox", { name: "Interface address 1" });
  await first.fill(here);
  await first.press("Enter");
  await expect(first).toBeFocused();
  await expect(page.getByText("This address is already in the list.")).toBeVisible();
  await expect(page.getByRole("group", { name: "Review before saving" })).toHaveCount(0);
});

test("putting another address first, with nothing removed, is reviewed before saving (review-439b)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitAddresses(page, "&theme=light&lan-first");
  await page.getByRole("textbox", { name: "Interface address 1" }).fill("https://oaf.acme.example");
  await page.getByRole("button", { name: "Add address" }).click();
  await page.getByRole("textbox", { name: "Interface address 3" }).fill(LAN);
  await page.getByRole("button", { name: "Save addresses" }).click();
  const review = page.getByRole("group", { name: "Review before saving" });
  await expect(review).toContainText("Sign-in with a provider and emailed links will use https://oaf.acme.example from now on.");
  await review.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Addresses saved.")).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (addresses with the review open, ${theme})`, async ({ page }) => {
    await visitAddresses(page, `&theme=${theme}`);
    await inTheme(page, theme);
    await page.getByLabel("API address").fill("https://api.oaf.acme.example");
    await page.getByRole("button", { name: "Save addresses" }).click();
    await expect(page.getByRole("group", { name: "Review before saving" })).toContainText("https://api.acme.example → https://api.oaf.acme.example");
    await settled(page);
    expect(await axe(page), theme).toEqual([]);
  });
}

test.describe("in Spanish on a 390 px phone (oaf-ui#61)", () => {
  test.use({ locale: "es-ES", viewport: { width: 390, height: 844 } });

  test("the fields and the review fit the screen, with full-size targets", async ({ page }) => {
    await visitAddresses(page, "&theme=light&lang=es", true);
    await expect(page.getByRole("heading", { name: "Direcciones públicas" })).toBeVisible();
    await settled(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    for (const control of [page.getByLabel("Dirección de la API"), page.getByRole("textbox", { name: "Dirección de la interfaz 2" }), page.getByRole("button", { name: "Guardar direcciones" })])
      expect(Math.round((await control.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
    await page.getByRole("button", { name: `Quitar ${LAN}` }).click();
    await page.getByRole("button", { name: "Guardar direcciones" }).click();
    const review = page.getByRole("group", { name: "Revisa antes de guardar" });
    await expect(review).toContainText(`Quien abra la interfaz desde ${LAN} dejará de poder usarla.`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(await axe(page)).toEqual([]);
    await review.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Direcciones guardadas.")).toBeVisible();
  });
});
