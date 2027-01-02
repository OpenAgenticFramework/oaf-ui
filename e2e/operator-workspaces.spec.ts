// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Server, Workspaces (oaf-ui#61): suspend a workspace after a question in its row, and reactivate it, from a wide screen
 * down to a 390-px phone, in English and Spanish, light and dark.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const CODE = "123456";

/** Opens Workspaces as the operator and answers the step-up the first operator read asks for. */
async function visitWorkspaces(page: Page, query = "&theme=light", spanish = false) {
  await page.goto(`${HARNESS}?screens&operator&at=${encodeURIComponent("/operator/workspaces")}${query}`);
  const dialog = page.getByRole("dialog", { name: spanish ? "Confirma que eres tú" : "Confirm it's you" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(spanish ? "Código" : "Code").fill(CODE);
  await dialog.getByRole("button", { name: spanish ? "Confirmar" : "Confirm" }).click();
  await expect(dialog).toBeHidden();
}

const row = (page: Page, name: string) => page.getByRole("row").filter({ has: page.getByRole("cell", { name, exact: true }) });

test("a workspace is suspended after a question in its row, and reactivated without one (oaf-ui#61)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitWorkspaces(page);
  await expect(row(page, "Acme")).toContainText("Your current workspace");
  await expect(row(page, "Acme").getByRole("button")).toHaveCount(0);

  await row(page, "Beta Labs").getByRole("button", { name: "Suspend Beta Labs…" }).click();
  const question = page.getByRole("group", { name: "Suspend Beta Labs?" });
  await expect(question).toContainText("Only its owners can still sign in");
  // In the list, not in a dialog (decision 20); the reason field has the focus, not Cancel or Suspend (oaf-ui#437).
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(question.getByLabel("Reason")).toBeFocused();
  await settled(page);
  expect(await axe(page)).toEqual([]);

  await question.getByLabel("Reason").fill("Unpaid invoice");
  await question.getByRole("button", { name: "Suspend" }).click();
  await expect(page.getByText("Beta Labs is suspended.")).toBeVisible();
  await expect(question).toBeHidden();
  await expect(row(page, "Beta Labs")).toContainText("Suspended");
  // The directory lists the plain dashed UUID, as oaf-api's does; the call goes out in the `ten_` form (oaf-api#221).
  const calls = await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());
  expect(calls).toContain("POST /v1/operator/workspaces/ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62/suspension");
  expect(calls.filter((c) => c.includes("/v1/operator/workspaces/0193f1a0-"))).toEqual([]);
  const reactivate = row(page, "Beta Labs").getByRole("button", { name: "Reactivate Beta Labs" });
  await expect(reactivate).toBeFocused();

  await reactivate.click();
  await expect(page.getByText("Beta Labs is active again.")).toBeVisible();
  await expect(row(page, "Beta Labs")).toContainText("Active");
  await expect(row(page, "Beta Labs").getByRole("button", { name: "Suspend Beta Labs…" })).toBeFocused();
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (workspaces with a suspend question open, ${theme})`, async ({ page }) => {
    await visitWorkspaces(page, `&theme=${theme}`);
    await inTheme(page, theme);
    await row(page, "New Co").getByRole("button", { name: "Suspend New Co…" }).click();
    await expect(page.getByRole("group", { name: "Suspend New Co?" })).toBeVisible();
    await settled(page);
    expect(await axe(page), theme).toEqual([]);
  });
}

test.describe("in Spanish on a 390 px phone (oaf-ui#61)", () => {
  test.use({ locale: "es-ES", viewport: { width: 390, height: 844 } });

  test("the stacked list and the question fit the screen, with full-size targets", async ({ page }) => {
    await visitWorkspaces(page, "&theme=light&lang=es", true);
    const suspend = page.getByRole("button", { name: "Suspender Beta Labs…" });
    await expect(suspend).toBeVisible();
    await settled(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await suspend.click();
    const question = page.getByRole("group", { name: "¿Suspender Beta Labs?" });
    await expect(question).toContainText("Solo sus propietarios podrán seguir entrando");
    for (const control of [question.getByLabel("Motivo"), question.getByRole("button", { name: "Cancelar" }), question.getByRole("button", { name: "Suspender" })])
      expect(Math.round((await control.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(await axe(page)).toEqual([]);
    await question.getByRole("button", { name: "Suspender" }).click();
    await expect(page.getByText("Beta Labs quedó suspendido.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Reactivar Beta Labs" })).toBeVisible();
  });
});
