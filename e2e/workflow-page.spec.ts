// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow page's quick wins (oaf-ui#107), in a browser over the gallery's FakeApi:
 * - **Add a test** is an inline form in the Tests section, beside the canvas, never a dialog
 *   (decision 20): the focus goes to its heading, Esc gives it back to "Add a test".
 * - **Runs of this workflow** are listed on its page, each opening the run.
 * - **Publish is off with its reason** while the draft has graph problems ("Lead routing"'s message
 *   step lacks required settings in the gallery).
 * - An **empty canvas offers Add a trigger** ("Support intake").
 * - On a phone the **versions are stacked rows** ("Order sync"), with no button cut off.
 * And axe, light and dark, on each. Since oaf-ui#114 the page is a canvas page with one right panel: the tests are
 * under Edit › Tests, the runs in the Runs tab, the versions in Versions, and Publish in the panel's head.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, settled } from "./helpers";

const FIRST_PAINT_MS = 15_000;

async function openWorkflow(page: Page, gallery: string, name: string, theme: "light" | "dark" = "light") {
  await page.goto(`/ds-gallery.html?screens&${gallery}&theme=${theme}&at=${encodeURIComponent("/workflows")}`);
  // The list's own heading: on a phone the nav is behind the menu button.
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  // Exact: the workflow's own name, not another workflow's name that contains it.
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: FIRST_PAINT_MS });
}

/** Shows a tab of the workflow panel (on a phone, the sheet is opened first). */
async function panelTab(page: Page, name: string) {
  const expand = page.getByRole("button", { name: /^Open / });
  if (await expand.count()) await expand.first().click();
  await page.getByRole("tab", { name }).click();
}

/** Edit › one of the workflow's parts (Tests, Settings…). */
async function editPart(page: Page, name: string) {
  await panelTab(page, "Edit");
  await page.getByTestId("edit-root").getByRole("button", { name: new RegExp(`^${name}`) }).click();
}

test("Add a test opens inline beside the canvas: focus to its heading, Esc closes it and gives the focus back", async ({ page }) => {
  await openWorkflow(page, "mapping", "Lead routing");
  await editPart(page, "Tests");
  const tests = page.getByTestId("workflow-tests");
  await tests.getByRole("button", { name: "Add a test" }).click();
  const form = tests.getByRole("region", { name: "Add a test" });
  await expect(form).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(form.getByRole("heading", { name: "Add a test" })).toBeFocused();
  // The canvas stays in view and usable while the form is open.
  await expect(page.locator(".react-flow").first()).toBeVisible();
  await form.getByLabel("Name").fill("Keeps the lead");
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await expect(tests.getByRole("button", { name: "Add a test" })).toBeFocused();
});

test("a test starts from a recent run's input", async ({ page }) => {
  await openWorkflow(page, "mapping", "Lead routing");
  await editPart(page, "Tests");
  const tests = page.getByTestId("workflow-tests");
  await tests.getByRole("button", { name: "Add a test" }).click();
  const form = tests.getByRole("region", { name: "Add a test" });
  const from = form.getByLabel("Start from a run");
  const value = await from.locator("option").nth(1).getAttribute("value");
  await from.selectOption(value!);
  await expect(form.getByLabel("Input", { exact: true })).not.toHaveValue("{\n  \n}");
});

test("the workflow page lists its runs, each opening the run", async ({ page }) => {
  await openWorkflow(page, "mapping", "Lead routing");
  await panelTab(page, "Runs");
  const runs = page.getByTestId("workflow-runs");
  const table = runs.getByRole("table", { name: "Runs of this workflow" });
  await expect(table).toBeVisible();
  const link = table.getByRole("link").first();
  const id = await link.textContent();
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/runs/${id}`));
});

test("Publish is off while the draft has graph problems, and says why", async ({ page }) => {
  await openWorkflow(page, "mapping", "Lead routing");
  // Publish is the one primary, in the head's second row.
  const actions = page.getByTestId("publish-with-tests");
  const publish = actions.getByRole("button", { name: "Publish" });
  await expect(publish).toBeDisabled();
  await expect(actions.getByTestId("publish-blocked")).toContainText("stops it from running");
  await expect(publish).toHaveAccessibleDescription(/problem stops it from running/);
});

test("an empty canvas offers Add a trigger, and choosing one adds it", async ({ page }) => {
  await openWorkflow(page, "workflows", "Support intake");
  const empty = page.getByTestId("empty-canvas");
  await expect(empty.getByRole("heading", { name: "Add a trigger" })).toBeVisible();
  await empty.getByRole("button", { name: "Manual start" }).click();
  await expect(empty).toHaveCount(0);
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("the versions are stacked rows, their actions in full", async ({ page }) => {
    await openWorkflow(page, "workflows", "Order sync");
    await panelTab(page, "Versions");
    const versions = page.getByTestId("workflow-versions");
    const list = versions.getByRole("list", { name: "Versions" });
    await expect(list).toBeVisible();
    await expect(versions.getByRole("table")).toHaveCount(0);
    const row = list.getByRole("listitem").first();
    await expect(row).toContainText("Version 1");
    // Every action of the row lies inside the viewport: none is cut off.
    for (const button of await row.getByRole("button").all()) {
      const box = (await button.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
  });
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (the workflow page's quick wins, ${theme})`, async ({ page }) => {
    await openWorkflow(page, "mapping", "Lead routing", theme);
    await editPart(page, "Tests");
    await page.getByTestId("workflow-tests").getByRole("button", { name: "Add a test" }).click();
    await expect(page.getByRole("region", { name: "Add a test" })).toBeVisible();
    await settled(page);
    expect(await axe(page), `Lead routing with the inline form, ${theme}`).toEqual([]);
    await panelTab(page, "Runs");
    await expect(page.getByTestId("workflow-runs").getByRole("table")).toBeVisible();
    await settled(page);
    expect(await axe(page), `Lead routing's runs, ${theme}`).toEqual([]);

    await openWorkflow(page, "workflows", "Support intake", theme);
    await expect(page.getByTestId("empty-canvas").getByRole("button", { name: "Manual start" })).toBeVisible();
    await settled(page);
    expect(await axe(page), `the empty canvas, ${theme}`).toEqual([]);
  });
}
