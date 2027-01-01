// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Server, Sign-in (oaf-ui#61): who may sign up, then the sign-in providers, each set up or its credentials replaced in
 * its own row, from a wide screen down to a 390-px phone, in English and Spanish, light and dark.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const CODE = "123456";
const TENANT = "https://login.microsoftonline.com/1f0c9a2e-6b7d-4e1a-9c3f-2d8b5e4a7c10/v2.0";

/** Opens Sign-in as the operator with Google configured, and answers the step-up. */
async function visitSignIn(page: Page, query = "&theme=light", spanish = false) {
  await page.goto(`${HARNESS}?screens&operator&origins&providers=google&at=${encodeURIComponent("/operator/sign-up")}${query}`);
  const dialog = page.getByRole("dialog", { name: spanish ? "Confirma que eres tú" : "Confirm it's you" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(spanish ? "Código" : "Code").fill(CODE);
  await dialog.getByRole("button", { name: spanish ? "Confirmar" : "Confirm" }).click();
  await expect(dialog).toBeHidden();
}

test("setting up Microsoft: the return address, a field check, then saved and configured (oaf-ui#61)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitSignIn(page);
  await expect(page.getByRole("navigation", { name: "Server sections" }).getByRole("link", { name: "Sign-in" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Sign-in providers" })).toBeVisible();
  await settled(page);
  expect(await axe(page)).toEqual([]);

  await page.getByRole("button", { name: "Set up Microsoft" }).click();
  const form = page.getByRole("form", { name: "Microsoft" });
  await expect(form.getByTestId("redirect-address")).toHaveText("https://api.acme.example/v1/auth/callback/microsoft");
  await expect(form.getByRole("textbox", { name: "Client ID" })).toBeFocused();
  await form.getByRole("textbox", { name: "Client ID" }).fill("5b1e2c47-90af-4d3e-b1c2-7a9e33d0f611");
  await form.getByLabel("Client secret").fill("s3cret");
  await form.getByRole("textbox", { name: "Issuer" }).fill("https://login.microsoftonline.com/acme/v2.0");
  await form.getByRole("textbox", { name: "Issuer" }).press("Enter");
  await expect(form.getByText(/followed by the directory ID/)).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await form.getByRole("textbox", { name: "Issuer" }).fill(TENANT);
  await form.getByRole("button", { name: "Save Microsoft" }).click();
  await expect(page.getByText("Microsoft is set up")).toBeVisible();
  await expect(page.getByRole("button", { name: "Replace credentials for Microsoft" })).toBeFocused();
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (sign-in providers, replacing Google, ${theme})`, async ({ page }) => {
    await visitSignIn(page, `&theme=${theme}`);
    await inTheme(page, theme);
    await page.getByRole("button", { name: "Replace credentials for Google" }).click();
    await expect(page.getByRole("form", { name: "Google" }).getByRole("note")).toContainText("From the moment you save");
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}

test.describe("in Spanish on a 390 px phone (oaf-ui#61)", () => {
  test.use({ locale: "es-ES", viewport: { width: 390, height: 844 } });
  test("the rows and the form fit the screen, with full-size targets", async ({ page }) => {
    await visitSignIn(page, "&theme=light&lang=es", true);
    await expect(page.getByRole("navigation", { name: "Secciones del servidor" }).getByRole("link", { name: "Acceso" })).toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: "Configurar OpenID Connect" }).click();
    const form = page.getByRole("form", { name: "OpenID Connect" });
    await expect(form.getByText("Dirección de retorno para registrar en OpenID Connect")).toBeVisible();
    const wide = await page.evaluate(() =>
      [...document.querySelectorAll("body *")]
        .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
        .map((el) => `${el.tagName}.${(el.className || "").toString().slice(0, 40)} ${Math.round(el.getBoundingClientRect().right)} ${(el.textContent ?? "").slice(0, 40)}`),
    );
    expect(wide).toEqual([]);
    for (const control of [form.getByRole("textbox", { name: "ID de cliente" }), form.getByRole("textbox", { name: "Emisor" }), form.getByRole("button", { name: "Guardar OpenID Connect" })]) {
      const box = await control.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
});
