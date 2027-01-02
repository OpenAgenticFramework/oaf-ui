// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Server, Egress (oaf-ui#377): the egress allowlist listed, added to and removed from, from a wide screen down to a
 * 390-px phone, in English and Spanish.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const CODE = "123456";

/** Opens Egress as the operator, with two entries planted, and answers the step-up the first operator read asks for. */
async function visitEgress(page: Page, query = "&theme=light", spanish = false) {
  await page.goto(`${HARNESS}?screens&operator&egress&at=${encodeURIComponent("/operator/egress")}${query}`);
  const dialog = page.getByRole("dialog", { name: spanish ? "Confirma que eres tú" : "Confirm it's you" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(spanish ? "Código" : "Code").fill(CODE);
  await dialog.getByRole("button", { name: spanish ? "Confirmar" : "Confirm" }).click();
  await expect(dialog).toBeHidden();
}

test("an entry is added and removed, the whole list written back each time (oaf-ui#377)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitEgress(page);
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(table).toContainText("10.0.0.20:11434");
  await expect(table).toContainText("All workspaces");

  await page.getByLabel("Address").fill("ollama.internal");
  await page.getByLabel("Port").fill("11434");
  await page.getByLabel(/Use an AI provider/).check();
  await page.getByLabel(/Test a provider's key/).check();
  await page.getByLabel("Beta Labs").check();
  await page.getByLabel("Reason").fill("Second lab");
  await page.getByRole("button", { name: "Add entry" }).click();
  await expect(page.getByText("ollama.internal:11434 was added.")).toBeVisible();
  await expect(table.getByRole("row")).toHaveCount(4);
  await settled(page);
  expect(await axe(page)).toEqual([]);

  // Removing asks in the row, not in a dialog, and Cancel is the safe way out.
  await page.getByRole("button", { name: "Remove 10.0.0.20:11434" }).click();
  const question = page.getByRole("group", { name: "Remove 10.0.0.20:11434?" });
  await expect(question).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The question has the focus, never Cancel or Remove (oaf-ui#437); Tab reaches Cancel, then Remove.
  await expect(question).toBeFocused();
  expect(await axe(page)).toEqual([]);
  await question.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("10.0.0.20:11434 was removed.")).toBeVisible();
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(table).not.toContainText("10.0.0.20:11434");
  // The keyboard focus is on the next row's Remove, not lost to the page.
  await expect(page.getByRole("button", { name: "Remove 10.0.8.0/24:443" })).toBeFocused();
});

test("localhost is refused at the field while it is typed, and Add stays off (oaf-ui#377)", async ({ page }) => {
  await visitEgress(page);
  await page.getByLabel("Address").fill("localhost");
  await expect(page.getByText(/localhost can never be allowed/)).toBeVisible();
  await page.getByLabel("Port").fill("11434");
  await page.getByLabel(/Use an AI provider/).check();
  await page.getByLabel("Acme").check();
  await page.getByLabel("Reason").fill("Ollama");
  await expect(page.getByRole("button", { name: "Add entry" })).toBeDisabled();
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (egress allowlist with entries, ${theme})`, async ({ page }) => {
    await visitEgress(page, `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(page.getByRole("table").getByRole("row")).toHaveCount(3);
    await page.getByText("5 more route kinds").click();
    await settled(page);
    expect(await axe(page), theme).toEqual([]);
  });
}

test.describe("in Spanish on a 390 px phone (oaf-ui#377)", () => {
  test.use({ locale: "es-ES", viewport: { width: 390, height: 844 } });

  test("the stacked list and the form fit the screen, and removing still asks in the row", async ({ page }) => {
    await visitEgress(page, "&theme=light&lang=es", true);
    await expect(page.getByRole("heading", { name: "Lista permitida de salida" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Quitar 10.0.0.20:11434" })).toBeVisible();
    await settled(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    // Every control of the form is a full target on a phone.
    for (const control of [page.getByLabel("Dirección"), page.getByLabel("Puerto"), page.getByRole("button", { name: "Agregar entrada" })])
      expect(Math.round((await control.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
    await page.getByRole("button", { name: "Quitar 10.0.0.20:11434" }).click();
    const question = page.getByRole("group", { name: "¿Quitar 10.0.0.20:11434?" });
    await expect(question).toContainText("Las llamadas a esa dirección se rechazarán desde ahora");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(await axe(page)).toEqual([]);
  });

  test("at 200 % text the address and port fields stack instead of squeezing each other (review of #425)", async ({ page }) => {
    await visitEgress(page, "&theme=light&lang=es", true);
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    await settled(page);
    const address = (await page.getByLabel("Dirección").boundingBox())!;
    const port = (await page.getByLabel("Puerto").boundingBox())!;
    // Port sits below Address, and Address keeps a usable width.
    expect(port.y).toBeGreaterThanOrEqual(address.y + address.height);
    expect(address.width).toBeGreaterThan(200);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
