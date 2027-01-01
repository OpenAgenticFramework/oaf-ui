// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Server, Keys (oaf-ui#61): the vault's health and master keys, the installation rotation with no question, the master
 * rotation and the destruction after a dialog, a refused destruction said in words, from a wide screen down to a 390-px
 * phone, in English and Spanish.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const CODE = "123456";
// The gallery's seeded keys, oldest first (`FakeApi.seedVault`).
const DESTROYED = "mk-000000000001";
const RETIRED = "mk-000000000002";
const ACTIVE = "mk-000000000003";

async function visitKeys(page: Page, query = "&theme=light&vault", spanish = false) {
  await page.goto(`${HARNESS}?screens&operator&at=${encodeURIComponent("/operator/keys")}${query}`);
  const dialog = page.getByRole("dialog", { name: spanish ? "Confirma que eres tú" : "Confirm it's you" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(spanish ? "Código" : "Code").fill(CODE);
  await dialog.getByRole("button", { name: spanish ? "Confirmar" : "Confirm" }).click();
  await expect(dialog).toBeHidden();
}

test("installation rotation goes at once; master rotation asks, then shows the new key and asks for its backup (oaf-ui#61)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitKeys(page);
  await expect(page.getByRole("link", { name: "Keys" })).toHaveAttribute("aria-current", "page");
  const health = page.getByRole("region", { name: "Health" });
  await expect(health.getByText("Readable")).toBeVisible();
  await expect(page.getByTestId(`master-key-${RETIRED}`).getByRole("button", { name: `Destroy ${RETIRED}…` })).toBeVisible();
  await expect(page.getByTestId(`master-key-${DESTROYED}`).getByRole("button")).toHaveCount(0);
  await settled(page);
  expect(await axe(page)).toEqual([]);

  await page.getByRole("button", { name: "Rotate installation key" }).click();
  await expect(page.getByText("The installation key is rotated.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const calls = await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());
  expect(calls.filter((c) => c === "POST /v1/operator/vault/installation-key-rotations")).toHaveLength(1);

  const rotate = page.getByRole("button", { name: "Rotate master key…" });
  await rotate.click();
  const dialog = page.getByRole("dialog", { name: "Rotate the master key?" });
  await expect(dialog).toContainText(`${ACTIVE} is retired`);
  await settled(page);
  expect(await axe(page)).toEqual([]);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(rotate).toBeFocused();
  await rotate.click();
  await dialog.getByRole("button", { name: "Rotate master key" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("mk-000000000004 is the active master key. Back it up below.")).toBeVisible();
  await expect(page.getByTestId("backup-needed")).toContainText("Back up mk-000000000004 now: your earlier backup does not open it.");
  await expect(page.getByTestId(`master-key-${ACTIVE}`).getByText("Retired", { exact: true })).toBeVisible();
  await settled(page);
  expect(await axe(page)).toEqual([]);
});

test("destroying a retired key asks first; a refusal says what is missing and OK closes it (oaf-ui#61)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitKeys(page, "&theme=light&vault=unconfirmed&vault_waits");
  await page.getByRole("button", { name: `Destroy ${RETIRED}…` }).click();
  const dialog = page.getByRole("dialog", { name: `Destroy key ${RETIRED}?` });
  await expect(dialog).toContainText("This cannot be undone.");
  await dialog.getByRole("button", { name: "Destroy key" }).click();
  const refused = dialog.getByTestId("destroy-refused");
  await expect(refused.getByRole("listitem")).toHaveText(["The grace period must pass.", `Confirm the backup of the active key, ${ACTIVE}.`, "The retention period must pass."]);
  const ok = dialog.getByRole("button", { name: "OK" });
  await expect(ok).toBeFocused();
  await settled(page);
  expect(await axe(page)).toEqual([]);
  await ok.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: `Destroy ${RETIRED}…` })).toBeFocused();

  // Without the waits, the same key is destroyed.
  await visitKeys(page);
  await page.getByRole("button", { name: `Destroy ${RETIRED}…` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Destroy key" }).click();
  await expect(page.getByText(`${RETIRED} is destroyed.`)).toBeVisible();
  await expect(page.getByTestId(`master-key-${RETIRED}`).getByText("Destroyed", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Master keys" })).toBeFocused();
});

test("the backup of the active key downloads a sealed file and opens it again (oaf-ui#61)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitKeys(page, "&theme=light&vault=unconfirmed");
  await page.getByRole("button", { name: "Back up new key" }).click();
  await page.getByLabel("Passphrase for the backup").fill("a long backup passphrase");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download backup" }).click()]);
  expect(download.suggestedFilename()).toBe(`${ACTIVE}.sealed`);
  const file = await download.path();
  await page.getByLabel("Check the backup file").setInputFiles(file!);
  await expect(page.getByTestId("keys-notice")).toHaveText(`The backup of ${ACTIVE} is confirmed.`);
  await expect(page.getByTestId("backup-needed")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Health" })).toContainText("Confirmed on");
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (keys, rotation running, ${theme})`, async ({ page }) => {
    await visitKeys(page, `&theme=${theme}&vault=unconfirmed&vault_rotating`);
    await inTheme(page, theme);
    await expect(page.getByRole("region", { name: "Health" })).toContainText("Re-encrypting: 1,240 secrets left");
    await expect(page.getByRole("button", { name: "Rotate master key…" })).toHaveAttribute("aria-disabled", "true");
    await settled(page);
    expect(await axe(page), theme).toEqual([]);
  });
}

test("at 200 % text on a 640 px screen, Health stacks its answers and the rotation buttons stay in their cards (review-443 P1-2, P2-4)", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 900 });
  await visitKeys(page, "&theme=light&lang=es&vault=unconfirmed", true);
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  const health = page.getByRole("region", { name: "Estado" });
  await expect(health.getByText("Se puede leer")).toBeVisible();
  await settled(page);
  // Each answer keeps room for words (it was about 20 px wide, a letter a line).
  for (const dd of await health.locator("dd").all()) expect((await dd.boundingBox())!.width).toBeGreaterThanOrEqual(200);
  for (const [card, name] of [
    ["Rotar la clave maestra", "Rotar clave maestra…"],
    ["Rotar la clave de instalación", "Rotar clave de instalación"],
  ]) {
    const box = (await page.getByRole("region", { name: card }).boundingBox())!;
    const button = (await page.getByRole("button", { name }).boundingBox())!;
    expect(button.x + button.width, name).toBeLessThanOrEqual(box.x + box.width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(640);
});

test("a rotation whose pass left damaged rows says so, and axe is clean (review-443 P2-1)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitKeys(page, "&theme=dark&vault&vault_rotating&vault_damaged=stopped");
  await expect(page.getByRole("region", { name: "Health" })).toContainText("Stopped: 3 secrets could not be re-encrypted");
  await expect(page.getByText("Secrets are still on the old key. Rotate again once they are repaired.")).toBeVisible();
  await settled(page);
  expect(await axe(page)).toEqual([]);
});

test.describe("in Spanish on a 390 px phone (oaf-ui#61)", () => {
  test.use({ locale: "es-ES", viewport: { width: 390, height: 844 } });

  test("the section and the destroy dialog fit the screen, with full-size targets", async ({ page }) => {
    await visitKeys(page, "&theme=light&lang=es&vault=unconfirmed&vault_waits", true);
    await expect(page.getByRole("heading", { name: "Claves de cifrado" })).toBeVisible();
    await settled(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    for (const name of ["Rotar clave maestra…", "Rotar clave de instalación", "Respaldar clave nueva"])
      expect(Math.round((await page.getByRole("button", { name }).boundingBox())!.height), name).toBeGreaterThanOrEqual(44);
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: `Destruir ${RETIRED}…` }).click();
    const dialog = page.getByRole("dialog", { name: `¿Destruir la clave ${RETIRED}?` });
    await dialog.getByRole("button", { name: "Destruir clave" }).click();
    await expect(dialog.getByTestId("destroy-refused")).toContainText("Todavía no se puede destruir esta clave antigua.");
    // The focus moves a frame after the refusal is drawn; give it room on a loaded runner (review-443b P3-3).
    await expect(dialog.getByRole("button", { name: "Entendido" })).toBeFocused({ timeout: 10_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(await axe(page)).toEqual([]);
  });
});
