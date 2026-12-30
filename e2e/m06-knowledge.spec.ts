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
import { expect, test, type Page } from "./fixtures";
import { axe, AXE_SWEEP_BUDGET_MS, inTheme, openSection, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function openAgent(page: Page, name: string, query = "&theme=light") {
  await page.goto(`${HARNESS}?screens&providers&knowledge&at=${encodeURIComponent("/agents")}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test("knowledge_shows_mode_and_text_only_reason", async ({ page }) => {
  await openAgent(page, "Handbook bot");
  await openSection(page, "Configuration");
  const section = page.getByTestId("knowledge-section");
  await expect(section.getByTestId("knowledge-mode")).toHaveText("Goes into the prompt: the agent reads all of it on every run.");
  await expect(section.getByTestId("knowledge-search")).toContainText("Word search only.");
  await expect(section.getByTestId("knowledge-search")).toContainText("Your workspace has no embedding model, so searches match words, not meaning.");
  await expect(section.getByTestId("knowledge-source")).toContainText("Leave policy");
  await expect(section.getByTestId("knowledge-source")).toContainText("1,200 tokens");
});

for (const width of [1280, 390]) {
  test(`pages_with_no_readable_text_fit_and_pass_axe (${width}px)`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ["light", "dark"] as const) {
      await page.goto(`${HARNESS}?screens&providers&knowledge=pages&at=${encodeURIComponent("/agents")}&theme=${theme}`);
      await page.locator("#main").getByRole("link", { name: "Scan bot", exact: true }).click();
      // On a phone the panel is a sheet, folded at first.
      if (width === 390) await page.getByRole("button", { name: /^Open (Chat|Edit)$/ }).click();
      await openSection(page, "Configuration");
      const notes = page.getByTestId("knowledge-no-text");
      await expect(notes).toHaveCount(3);
      await expect(notes.nth(0)).toContainText("Page 3 has no readable text");
      await expect(notes.nth(1)).toContainText("Pages: 2, 5–7.");
      await notes.nth(2).getByText("Show the pages").click();
      await expect(notes.nth(2).getByText(/^Pages: 1, 3, 5,/)).toBeVisible();
      // The file's name keeps a readable width beside its facts.
      expect((await page.getByText("Many pages.pdf", { exact: true }).boundingBox())!.width).toBeGreaterThan(100);
      await inTheme(page, theme);
      await settled(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      expect(await axe(page), theme).toEqual([]);
    }
  });
}

test("a_text_source_is_added_by_the_lock_holder_and_becomes_ready", async ({ page }) => {
  await openAgent(page, "Handbook bot");
  // Opening a draft takes no lock (oaf-ui#112): adding a source takes it (slice C3b).
  await expect(page.getByTestId("autosave-hint")).toBeVisible();
  await openSection(page, "Configuration");
  const section = page.getByTestId("knowledge-section");
  await section.getByLabel("Text to add").fill("Holidays are 20 days a year.");
  await section.getByLabel(/^Name/).fill("Holidays");
  await section.getByRole("button", { name: "Add" }).click();
  await expect(section.getByTestId("knowledge-source").filter({ hasText: "Holidays" })).toContainText("Ready", { timeout: 15_000 });
  await expect(section.getByText("1,207 tokens", { exact: true })).toBeVisible();
});

test("note_deleted_disappears_for_agent_runs", async ({ page }) => {
  await openAgent(page, "Memory bot");
  await openSection(page, "Memory");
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
  await openSection(page, "Memory");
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
    await openSection(page, "Configuration");
    await expect(page.getByTestId("knowledge-source")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} knowledge`).toEqual([]);

    // Back to the list (the page has no "All agents" link any more: the way out is the drawer or Back).
    await page.goBack();
    await page.locator("#main").getByRole("link", { name: "Memory bot", exact: true }).click();
    await openSection(page, "Memory");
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
  // Opening a draft takes no lock (oaf-ui#112): adding a source takes it (slice C3b).
  await expect(page.getByTestId("autosave-hint")).toBeVisible();
  await openSection(page, "Configuration");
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
