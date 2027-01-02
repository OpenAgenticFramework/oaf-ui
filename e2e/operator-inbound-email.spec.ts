// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Server, Email, inbound email (oaf-ui#61): turn it on with a mail domain, turn it off after a question in place, and
 * the group when the service is not running, from a wide screen down to a 390-px phone, in English and Spanish.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const CODE = "123456";

async function visitEmail(page: Page, query = "&theme=light", spanish = false) {
  await page.goto(`${HARNESS}?screens&operator&at=${encodeURIComponent("/operator/email")}${query}`);
  const dialog = page.getByRole("dialog", { name: spanish ? "Confirma que eres tú" : "Confirm it's you" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(spanish ? "Código" : "Code").fill(CODE);
  await dialog.getByRole("button", { name: spanish ? "Confirmar" : "Confirm" }).click();
  await expect(dialog).toBeHidden();
}

test("inbound email is turned on with a domain and off after a question in place (oaf-ui#61)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitEmail(page);
  const group = page.getByRole("region", { name: "Inbound email" });
  await expect(group.getByText("Off", { exact: true })).toBeVisible();
  await group.getByLabel("Mail domain").fill("mail.acme.example");
  await expect(group).toContainText("a7k2…@in.mail.acme.example");
  await group.getByRole("button", { name: "Turn on inbound email" }).click();
  await expect(group.getByText("Inbound email is on for mail.acme.example.")).toBeVisible();
  await expect(group.getByRole("status")).toBeFocused();
  await expect(group.getByText("On", { exact: true })).toBeVisible();
  await settled(page);
  expect(await axe(page)).toEqual([]);

  await group.getByRole("button", { name: "Turn off inbound email" }).click();
  const question = group.getByRole("group", { name: "Turn off inbound email?" });
  // The question has the focus, never Cancel or the confirm (oaf-ui#437).
  await expect(question).toBeFocused();
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(group.getByRole("button", { name: "Turn off inbound email" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await axe(page)).toEqual([]);
  await question.getByRole("button", { name: "Turn off inbound email" }).click();
  await expect(group.getByText("Inbound email is off.")).toBeVisible();
  await expect(group.getByRole("status")).toBeFocused();
  await expect(group.getByText("Off", { exact: true })).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (inbound email on, and unreadable, ${theme})`, async ({ page }) => {
    await visitEmail(page, `&theme=${theme}&inbound=mail.acme.example`);
    await inTheme(page, theme);
    await expect(page.getByRole("region", { name: "Inbound email" }).getByLabel("Mail domain")).toHaveValue("mail.acme.example");
    await settled(page);
    expect(await axe(page), theme).toEqual([]);
    await visitEmail(page, `&theme=${theme}&inbound_down`);
    await expect(page.getByText("Inbound email cannot be read right now")).toBeVisible();
    await settled(page);
    expect(await axe(page), theme).toEqual([]);
  });
}

test("a refused save puts the keyboard on the field, and a failed one on the alert (review-441b)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitEmail(page, "&theme=light&inbound_refused");
  const group = page.getByRole("region", { name: "Inbound email" });
  const field = group.getByLabel("Mail domain");
  await field.fill("mail.acme.example");
  await field.press("Enter");
  await expect(group.getByText("The mail domain is not valid.")).toBeVisible();
  await expect(field).toBeFocused();

  await visitEmail(page, "&theme=light&inbound_failed");
  await group.getByLabel("Mail domain").fill("mail.acme.example");
  await group.getByRole("button", { name: "Turn on inbound email" }).press("Enter");
  const alert = group.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert.locator("..")).toBeFocused();
  await settled(page);
  expect(await axe(page)).toEqual([]);
});

test("at 200 % text on a 320 px screen the group adds no sideways scroll: full labels and the address shape wrap (review-441b)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await visitEmail(page, "&theme=light&inbound=mail.acme.example");
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  const group = page.getByRole("region", { name: "Inbound email" });
  await expect(group.getByText("On", { exact: true })).toBeVisible();
  // The page may be wider than the screen for reasons outside this group; this group must not add to it.
  const pageWidth = () => page.evaluate(() => document.documentElement.scrollWidth);
  const withoutGroup = async () => {
    const element = await group.elementHandle();
    await element!.evaluate((g) => ((g as HTMLElement).style.display = "none"));
    const width = await pageWidth();
    await element!.evaluate((g) => ((g as HTMLElement).style.display = ""));
    return width;
  };
  const baseline = await withoutGroup();
  expect(await pageWidth()).toBeLessThanOrEqual(baseline);
  for (const name of ["Save domain", "Turn off inbound email"]) expect((await group.getByRole("button", { name }).boundingBox())!.height, name).toBeGreaterThanOrEqual(44);
  await group.getByRole("button", { name: "Turn off inbound email" }).click();
  await expect(group.getByRole("group", { name: "Turn off inbound email?" })).toBeVisible();
  expect(await pageWidth()).toBeLessThanOrEqual(baseline);
});

test.describe("in Spanish on a 390 px phone (oaf-ui#61)", () => {
  test.use({ locale: "es-ES", viewport: { width: 390, height: 844 } });

  test("the group and the question fit the screen, with full-size targets", async ({ page }) => {
    await visitEmail(page, "&theme=light&lang=es&inbound=correo.acme.example", true);
    const group = page.getByRole("region", { name: "Correo entrante" });
    await expect(group.getByText("Encendido", { exact: true })).toBeVisible();
    await settled(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    for (const control of [group.getByLabel("Dominio de correo"), group.getByRole("button", { name: "Guardar dominio" }), group.getByRole("button", { name: "Apagar correo entrante" })])
      expect(Math.round((await control.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
    await group.getByRole("button", { name: "Apagar correo entrante" }).click();
    await expect(group.getByRole("group", { name: "¿Apagar el correo entrante?" })).toContainText("Puedes volver a encenderlo con el mismo dominio.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(await axe(page)).toEqual([]);
  });
});
