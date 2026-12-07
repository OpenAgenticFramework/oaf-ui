// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workspace settings screen in a real browser (oaf-ui#6), against `FakeApi` through the
 * development harness.
 *
 * **Why the fake and not the stack.** The plan's step 4 asks for these paths against `docker compose
 * up`. `deleteCurrentTenant` deletes the workspace the stack is signed into: it destroys the vault's
 * tenant keys and revokes every credential, with no operation in the published document that puts
 * any of it back — `restoreCurrentTenant` needs the restore session an owner signs in through, and
 * the sign-in screen does not offer one yet. So one run would leave a stack every later spec in this
 * repository has to be reseeded to use. What is proven here is the screen, the browser's own form
 * behaviour, and axe; the compose-stack run is a follow-up, with the restore path.
 *
 * Only the screens this ticket builds are here. Members, teams, API keys, the audit log and usage
 * were trimmed out of oaf-ui#6 by the factory-first classification, and their specs land with them.
 */
import { expect, test, type Page } from "@playwright/test";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, query = "") {
  await page.goto(`${HARNESS}?screens&path=%2Fsettings${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

test("the workspace is shown, and its name is not a field", async ({ page }) => {
  await visit(page, "&theme=light");
  await expect(page.getByRole("heading", { name: "Workspace settings" })).toBeVisible();
  // Scoped to the content: the top bar's workspace switcher shows this name too.
  const main = page.locator("#main");
  await expect(main.getByText("Acme", { exact: true })).toBeVisible();
  await expect(main.getByText("ten_1")).toBeVisible();
  // No rename operation exists, so there is no control that pretends to be one.
  await expect(page.getByLabel("Name")).toHaveCount(0);
  await expect(page.getByText("A workspace name cannot be changed here yet.")).toBeVisible();
});

test("delete_workspace_confirms_name", async ({ page }) => {
  await visit(page, "&theme=light");

  // The part nobody expects is said before the button is reached.
  await expect(page.getByText(/Connection keys and stored files are destroyed immediately/)).toBeVisible();
  await page.getByRole("button", { name: "Delete workspace" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Delete Acme?");
  await expect(dialog).toContainText(/cannot be brought back/);

  // Empty confirms nothing.
  const submit = dialog.getByRole("button", { name: "Delete this workspace" });
  await expect(submit).toBeDisabled();

  // A near miss is refused by the service, by case, and nothing is deleted.
  await dialog.getByLabel("Workspace name").fill("acme");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("The name you typed does not match the workspace name.");
  await expect(page.getByRole("heading", { name: "This workspace is deleted" })).toHaveCount(0);
  await expect(dialog.getByLabel("Workspace name")).toHaveValue("acme");

  // The exact name deletes it, and the screen then says what happens next.
  await dialog.getByLabel("Workspace name").fill("Acme");
  await submit.click();
  await expect(page.getByRole("heading", { name: "This workspace is deleted" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete workspace" })).toHaveCount(0);
});

test("the deletion is not offered to a role whose grant does not allow it", async ({ page }) => {
  await visit(page, "&role=admin");
  await expect(page.getByRole("heading", { name: "Workspace settings" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete workspace" })).toHaveCount(0);
});

test.describe("in a fixed time zone", () => {
  // The purge instant is midnight UTC: west of UTC it is the evening before. The date the screen
  // shows is the reader's local one, so the test fixes the zone rather than inheriting the host's.
  test.use({ timezoneId: "UTC" });
test("a workspace inside its grace says when it is erased", async ({ page }) => {
  await visit(page, "&deleted");
  await expect(page.getByRole("heading", { name: "This workspace is deleted" })).toBeVisible();
  await expect(page.getByText(/December 5, 2026/)).toBeVisible();
});
});

test("the confirmation is usable from the keyboard alone", async ({ page }) => {
  await visit(page, "&theme=light");
  await page.getByRole("button", { name: "Delete workspace" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // The field takes focus when the dialog opens, so typing the name needs no mouse.
  await expect(dialog.getByLabel("Workspace name")).toBeFocused();
  await page.keyboard.type("Acme");
  // Enter in a text field submits the form.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "This workspace is deleted" })).toBeVisible();
});

// One test per theme, not one test over both: the halves share nothing, and as a single test they
// shared a budget they outgrew — see `AXE_SWEEP_BUDGET_MS`, and oaf-ui#75 for the measurement.
for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (workspace settings, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await visit(page, `&theme=${theme}`);
    await expect(page.getByRole("heading", { name: "Workspace settings" })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /settings`).toEqual([]);

    // The confirmation is a modal layer: while it is open the rest of the page is hidden on purpose.
    await page.getByRole("button", { name: "Delete workspace" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await settled(page);
    expect(await axe(page, '[role="dialog"]'), `${theme} /settings dialog`).toEqual([]);
    await page.keyboard.press("Escape");

    await visit(page, `&theme=${theme}&deleted`);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /settings deleted`).toEqual([]);
  });
}
