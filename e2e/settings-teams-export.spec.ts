// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Settings → Teams and Settings → Export data (oaf-ui#60) in a real browser, against `FakeApi` through the
 * development harness: a team made, filled, emptied with Undo, renamed and deleted behind a confirmation; an export
 * prepared, waited for and downloaded; one started elsewhere; Spanish; a phone; axe in both themes; and each section
 * kept from the roles the API refuses.
 */
import { expect, test, type Page } from "./fixtures";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, path: string, query = "", theme: "light" | "dark" = "light") {
  await page.goto(`${HARNESS}?screens&at=${encodeURIComponent(path)}&theme=${theme}${query}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const sections = (page: Page, name = "Settings sections") => page.getByRole("navigation", { name });
const teamRow = (page: Page, team: string) => page.getByRole("table", { name: "Teams in this workspace" }).getByRole("row").filter({ hasText: team });

test("teams_make_fill_rename_delete", async ({ page }) => {
  await visit(page, "/settings/teams", "&teams");
  await expect(teamRow(page, "Support")).toContainText("3 people");
  await expect(teamRow(page, "Testing")).toContainText("Nobody yet");

  await page.getByRole("button", { name: "New team" }).click();
  await page.getByLabel("Name").fill("Support");
  await page.getByRole("button", { name: "Create team" }).click();
  await expect(page.getByText("A team with this name already exists.")).toBeVisible();
  await page.getByLabel("Name").fill("Sales");
  await page.getByRole("button", { name: "Create team" }).click();

  await expect(page.getByRole("heading", { level: 2, name: "Sales" })).toBeVisible();
  await expect(page).toHaveURL(/\/settings\/teams\/team_\d+$/);
  await expect(page.locator("#main p:not([role=status])").getByText("You created the team “Sales”.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Add a person" })).toBeFocused();

  await page.getByRole("combobox", { name: "Add a person" }).click();
  await page.getByRole("option", { name: /Nina Soto/ }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("heading", { level: 3, name: "In this team (1)" })).toBeVisible();

  await page.getByRole("button", { name: "Remove Nina Soto from the team" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#main p:not([role=status])").getByText("You removed Nina Soto from Sales.")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("heading", { level: 3, name: "In this team (1)" })).toBeVisible();

  await page.getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Team name").fill("Sales and partners");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Sales and partners" })).toBeVisible();

  await page.getByRole("button", { name: "Delete team" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("The one person in it stays in the workspace.");
  // It opens on itself, not on Cancel; the confirm the person chose is the normal primary (oaf-ui#437, HIG `alerts.md`).
  await expect(dialog).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Delete team" })).toHaveClass(/\bbg-accent\b/);
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Delete team" }).click();
  await expect(page).toHaveURL(/\/settings\/teams$/);
  await expect(page.locator("#main p:not([role=status])").getByText("You deleted the team “Sales and partners”.")).toBeVisible();
  await expect(teamRow(page, "Sales")).toHaveCount(0);
});

test("teams_in_spanish", async ({ page }) => {
  await visit(page, "/settings/teams", "&teams&lang=es");
  await expect(sections(page, "Secciones de la configuración").getByRole("link", { name: "Equipos", exact: true })).toHaveAttribute("aria-current", "page");
  const table = page.getByRole("table", { name: "Equipos de este espacio de trabajo" });
  await expect(table.getByRole("row").filter({ hasText: "Support" })).toContainText("3 personas");
  await expect(table.getByRole("row").filter({ hasText: "Testing" })).toContainText("Nadie todavía");
  await table.getByRole("link", { name: "Finance" }).click();
  await expect(page.getByRole("heading", { level: 3, name: "En este equipo (1)" })).toBeVisible();
  await page.getByRole("button", { name: "Eliminar equipo" }).click();
  await expect(page.getByRole("dialog")).toContainText("¿Eliminar el equipo «Finance»?");
  await expect(page.getByRole("dialog")).toContainText("No se puede deshacer.");
});

test("sections_hidden_from_roles_the_api_refuses", async ({ page }) => {
  for (const role of ["builder", "viewer"]) {
    await visit(page, "/settings/teams", `&role=${role}&teams`);
    await expect(sections(page).getByRole("link", { name: "General", exact: true }), role).toHaveAttribute("aria-current", "page");
    await expect(sections(page).getByRole("link", { name: "Teams", exact: true }), role).toHaveCount(0);
  }
  // An admin has Teams but not Export data: M02 gives the export to the owner alone.
  await visit(page, "/settings/export", "&role=admin");
  await expect(sections(page).getByRole("link", { name: "Teams", exact: true })).toBeVisible();
  await expect(sections(page).getByRole("link", { name: "Export data", exact: true })).toHaveCount(0);
  await expect(sections(page).getByRole("link", { name: "General", exact: true })).toHaveAttribute("aria-current", "page");
});

test("export_prepare_wait_download", async ({ page }) => {
  await visit(page, "/settings/export");
  await expect(page.getByRole("list", { name: "What it includes" })).toContainText("Each person: name, email, language and role");
  await expect(page.getByRole("list", { name: "What it leaves out" })).toContainText("Uploaded files");
  await page.getByRole("button", { name: "Prepare export" }).click();
  await expect(page.locator("[data-export-state]").getByText("Preparing the export")).toBeVisible();

  // Kept in this browser for this workspace, so the section finds it again (the harness's fake does not survive a
  // reload, so the finding itself is the unit test's).
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("oaf.tenantExport.ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61") ?? "null")?.id)).toMatch(/^exp_/);
  await expect(page.locator("[data-export-state]").getByText("The export is ready")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("It holds every person's email.", { exact: false })).toBeVisible();

  const downloads: string[] = [];
  await page.route("**/v1/files/download/**", (route) => {
    downloads.push(route.request().url());
    return route.fulfill({ status: 200, body: "{}\n", headers: { "content-type": "application/octet-stream", "content-disposition": "attachment" } });
  });
  await page.getByRole("button", { name: "Download (.jsonl)" }).click();
  await expect.poll(() => downloads.length).toBe(1);
});

test("export_started_elsewhere_and_failed", async ({ page }) => {
  await visit(page, "/settings/export", "&export=elsewhere");
  await page.getByRole("button", { name: "Prepare export" }).click();
  await expect(page.getByText("An export is already being prepared.")).toBeVisible();
  await expect(page.getByText(/You may have started it in another window or browser/)).toBeVisible();

  await visit(page, "/settings/export", "&export=fails&lang=es");
  await page.getByRole("button", { name: "Preparar exportación" }).click();
  const failed = page.locator("[data-export-state=failed]");
  await expect(failed).toContainText("El archivo es más grande de lo permitido.", { timeout: 15_000 });
  await expect(failed).toContainText("El límite es 256 MB.");
  await expect(failed.getByRole("button", { name: "Intentar de nuevo" })).toBeVisible();
});

test("on a phone each team is a card and neither section scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/settings/teams", "/settings/teams/team_1", "/settings/export"]) {
    await visit(page, path, "&teams");
    await settled(page);
    const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: window.innerWidth }));
    expect(widths.page, path).toBeLessThanOrEqual(widths.screen);
  }
  await visit(page, "/settings/teams/team_1", "&teams");
  const remove = page.getByRole("button", { name: "Remove Bruno Díaz from the team" });
  const box = (await remove.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(28);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
});

test("at 320 px with text at 200% no section scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const path of ["/settings/teams", "/settings/teams/team_1", "/settings/export"]) {
    await visit(page, path, "&teams");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await settled(page);
    const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: window.innerWidth }));
    expect(widths.page, path).toBeLessThanOrEqual(widths.screen);
  }
});

test("focus stays on the page after closing the delete dialog and after Undo", async ({ page }) => {
  await visit(page, "/settings/teams/team_1", "&teams");
  const del = page.getByRole("button", { name: "Delete team" });
  await del.click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(del).toBeFocused();
  await del.click();
  await page.keyboard.press("Escape");
  await expect(del).toBeFocused();
  await page.getByRole("button", { name: "Remove Carla Ruiz from the team" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Support" })).toBeFocused();
});

for (const theme of ["light", "dark"] as const) {
  test(`teams_and_export_axe_${theme}`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    for (const path of ["/settings/teams", "/settings/teams/team_1", "/settings/export"]) {
      await visit(page, path, "&teams", theme);
      await inTheme(page, theme);
      await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
      await settled(page);
      expect(await axe(page), `${theme} ${path}`).toEqual([]);
    }
    await page.getByRole("button", { name: "Prepare export" }).click();
    await expect(page.locator("[data-export-state]").getByText("The export is ready")).toBeVisible({ timeout: 15_000 });
    await settled(page);
    expect(await axe(page), `${theme} export ready`).toEqual([]);
    await visit(page, "/settings/teams/team_1", "&teams", theme);
    await page.getByRole("button", { name: "Delete team" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await settled(page);
    expect(await axe(page, '[role="dialog"]'), `${theme} delete dialog`).toEqual([]);
  });
}
