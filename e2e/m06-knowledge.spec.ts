// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Knowledge, notes and threads on the agent profile in a real browser (oaf-ui#15), against `FakeApi`
 * through the development harness.
 *
 * `?knowledge` plants "Handbook bot" (a draft nobody holds, one ready source, no embedding model in
 * the workspace) and "Memory bot" (published, agent-wide notes, two notes, the signed-in person's
 * thread, a member's thread and two API keys' threads under one key).
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, AXE_SWEEP_BUDGET_MS, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function openAgent(page: Page, name: string, query = "&theme=light") {
  await page.goto(`${HARNESS}?screens&providers&knowledge&at=${encodeURIComponent("/agents")}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.locator("#main").getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test("knowledge_shows_mode_and_text_only_reason", async ({ page }) => {
  await openAgent(page, "Handbook bot");
  const section = page.getByTestId("knowledge-section");
  await expect(section.getByTestId("knowledge-mode")).toHaveText("Goes into the prompt: the agent reads all of it on every run.");
  await expect(section.getByTestId("knowledge-search")).toContainText("Word search only.");
  await expect(section.getByTestId("knowledge-search")).toContainText("Your workspace has no embedding model, so searches match words, not meaning.");
  await expect(section.getByTestId("knowledge-source")).toContainText("Leave policy");
  await expect(section.getByTestId("knowledge-source")).toContainText("1,200 tokens");
});

test("a_text_source_is_added_by_the_lock_holder_and_becomes_ready", async ({ page }) => {
  await openAgent(page, "Handbook bot");
  // Opening a draft takes no lock (oaf-ui#112): Edit takes it.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByText(/You're editing this draft/)).toBeVisible();
  const section = page.getByTestId("knowledge-section");
  await section.getByLabel("Text to add").fill("Holidays are 20 days a year.");
  await section.getByLabel(/^Name/).fill("Holidays");
  await section.getByRole("button", { name: "Add" }).click();
  await expect(section.getByTestId("knowledge-source").filter({ hasText: "Holidays" })).toContainText("Ready", { timeout: 15_000 });
  await expect(section.getByText("1,207 tokens", { exact: true })).toBeVisible();
});

test("note_deleted_disappears_for_agent_runs", async ({ page }) => {
  await openAgent(page, "Memory bot");
  await page.getByRole("tab", { name: "Memory" }).click();
  const notes = page.getByRole("list", { name: "Notes" });
  await expect(notes.getByTestId("note")).toHaveCount(2);
  await notes.getByRole("button", { name: "Delete the note “The customer prefers email.”" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this note?" });
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(dialog).toBeHidden();
  await expect(notes.getByTestId("note")).toHaveCount(1);
  await expect(page.getByText("The customer prefers email.")).toHaveCount(0);
  const forRun = await page.evaluate(() => (window as unknown as { __oafNotesForRun(): string[] }).__oafNotesForRun());
  expect(forRun).toEqual(["Invoices go to finance@example.test."]);
});

test("threads_show_each_api_keys_thread_and_notes_for_own_threads_only", async ({ page }) => {
  await openAgent(page, "Memory bot");
  await page.getByRole("tab", { name: "Memory" }).click();
  const rows = page.getByRole("table", { name: "Conversations" }).getByTestId("thread-row");
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: "order-42" })).toHaveCount(2);
  await expect(rows.filter({ hasText: "API key key_alpha" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "API key key_beta" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "Carla Ruiz" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Show the notes from the conversation started/ })).toHaveCount(1);
  await page.getByRole("button", { name: /Show the notes from the conversation started/ }).click();
  await expect(page.getByRole("list", { name: "Notes" }).getByTestId("note")).toHaveCount(1);
  await expect(page.getByText("Invoices go to finance@example.test.")).toBeVisible();
});

test("test_knowledge_and_memory_pass_axe_and_the_keyboard", async ({ page }) => {
  test.setTimeout(AXE_SWEEP_BUDGET_MS);
  for (const theme of ["light", "dark"] as const) {
    await openAgent(page, "Handbook bot", `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(page.getByTestId("knowledge-source")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} knowledge`).toEqual([]);

    await page.locator("#main").getByRole("link", { name: "All agents" }).click();
    await page.locator("#main").getByRole("link", { name: "Memory bot" }).click();
    await page.getByRole("tab", { name: "Memory" }).click();
    await expect(page.getByRole("table", { name: "Conversations" })).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} memory`).toEqual([]);

    await page.getByRole("button", { name: /Delete the note/ }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await settled(page);
    expect(await axe(page, "[role=dialog]"), `${theme} delete dialog`).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  }

  // Keyboard: the add form is reached and used without a pointer.
  await openAgent(page, "Handbook bot");
  // Opening a draft takes no lock (oaf-ui#112): Edit takes it.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByText(/You're editing this draft/)).toBeVisible();
  const section = page.getByTestId("knowledge-section");
  await section.getByRole("radio", { name: "Text" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(section.getByRole("radio", { name: "File" })).toBeChecked();
  await page.keyboard.press("ArrowRight");
  await expect(section.getByRole("radio", { name: "Web page" })).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(section.getByLabel("Web page address")).toBeFocused();
  await page.keyboard.type("https://example.test/faq");
  await section.getByRole("button", { name: "Add" }).focus();
  await page.keyboard.press("Enter");
  await expect(section.getByTestId("knowledge-source").filter({ hasText: "https://example.test/faq" })).toBeVisible();
});
