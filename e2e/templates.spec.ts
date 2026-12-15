// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Templates** (oaf-ui#136, mockup `templates.html`) in a real browser against `FakeApi` through the
 * development harness: the list and its filter, an agent template opening New agent with it chosen,
 * a workflow template opening its own form, New workflow's "From a template" landing on that same
 * form, and axe in both themes.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme, settled } from "./helpers";
import { newWorkflowDialog } from "./newWorkflow";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&at=${encodeURIComponent(at)}${query}`);
  await expect(page.locator("#main h1")).toBeVisible();
}

const main = (page: Page) => page.locator("#main");
const card = (page: Page, name: string) => main(page).getByRole("article", { name });

test("the list shows every template with its kind, and filters by kind", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  await expect(card(page, "Newsletter")).toContainText("Workflow");
  await expect(card(page, "Answers from my documents")).toContainText("Agent");
  await expect(main(page).getByRole("article")).toHaveCount(3);
  await main(page).getByRole("radiogroup", { name: "Show" }).getByText("Agents").click();
  await expect(main(page).getByRole("article")).toHaveCount(1);
  await main(page).getByRole("radiogroup", { name: "Show" }).getByText("Workflows").click();
  await expect(main(page).getByRole("article")).toHaveCount(2);
});

test("an agent template opens New agent with it chosen, and makes the agent from there", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  await card(page, "Answers from my documents").getByRole("button", { name: "Use Answers from my documents" }).click();
  const dialog = page.getByRole("dialog", { name: "New agent" });
  await expect(dialog.getByRole("radio", { name: "From a template" })).toBeChecked();
  await expect(dialog.getByRole("group", { name: "Template" }).getByRole("radio", { name: /Answers from my documents/ })).toBeChecked();
  await expect(dialog.getByRole("textbox", { name: /^Name/ })).toHaveValue("Answers from my documents");
  await dialog.getByRole("textbox", { name: /^Name/ }).fill("Policy answers");
  await dialog.getByRole("button", { name: "Create from template" }).click();
  await expect(page).toHaveURL(/\/agents\/agt_\d+\?tab=edit$/);
  await expect(page.getByRole("heading", { level: 1, name: "Policy answers" })).toBeVisible();
});

test("a workflow template opens its own form, and Cancel goes back to the list", async ({ page }) => {
  await visit(page, "/templates", "&theme=light");
  await card(page, "Newsletter").getByRole("link", { name: "Use Newsletter" }).click();
  await expect(page).toHaveURL(/\/templates\/newsletter$/);
  await expect(page.getByRole("heading", { level: 1, name: "Newsletter" })).toBeVisible();
  await expect(main(page).getByText("Workflow template")).toBeVisible();
  await expect(main(page).getByRole("heading", { level: 2, name: "Make it yours" })).toBeVisible();
  await expect(main(page).getByRole("textbox", { name: "Name (required)" })).toHaveValue("Newsletter");
  await expect(main(page).getByRole("button", { name: "Create workflow" })).toBeDisabled();
  await main(page).getByRole("link", { name: "Cancel" }).click();
  await expect(page).toHaveURL(/\/templates$/);
  await expect(card(page, "Newsletter")).toBeVisible();
});

test("New workflow's From a template lands on the template's form with the name, and makes nothing yet", async ({ page }) => {
  await visit(page, "/workflows", "&theme=light");
  await main(page).getByRole("button", { name: "New workflow" }).click();
  const dialog = newWorkflowDialog(page);
  await dialog.getByRole("radio", { name: "From a template" }).check();
  await dialog.getByRole("textbox", { name: /^Name/ }).fill("Weekly digest");
  await dialog.getByRole("group", { name: "Template" }).getByRole("radio", { name: "Lead finder" }).check();
  await dialog.getByRole("button", { name: "Continue to the template" }).click();
  await expect(page).toHaveURL(/\/templates\/lead-finder\?name=Weekly%20digest$/);
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Lead finder" })).toBeVisible();
  await expect(main(page).getByRole("textbox", { name: /^Name/ })).toHaveValue("Weekly digest");
});

for (const theme of ["light", "dark"] as const) {
  test(`the list and a template's form pass axe (${theme})`, async ({ page }) => {
    await visit(page, "/templates", `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(card(page, "Newsletter")).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
    await visit(page, "/templates/newsletter", `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(main(page).getByRole("heading", { name: "Make it yours" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}
