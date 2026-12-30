// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent profile in a real browser (oaf-ui#14): the edit lock as a second editor sees it, the
 * published agent's read-only view, the tools' approval switches, the empty agents screen, and axe
 * plus a keyboard walk on every tab — against `FakeApi` through the development harness, at the
 * screen's real intervals (renew every 30 s, viewer poll every 2.5 s).
 *
 * `?profile` plants a draft ("Invoice reader") that another member, Bruno Díaz, is editing, a draft
 * nobody holds ("Open draft") and a published agent ("Triage bot") whose one tool runs without asking
 * and is safe after untrusted input.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, AXE_SWEEP_BUDGET_MS, chooseAction, inTheme, menuActions, openSection, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&providers&profile&at=${encodeURIComponent(at)}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

async function openAgent(page: Page, name: string, query = "&theme=light", lockedBy = false) {
  await visit(page, "/agents", query);
  // Somebody else (Bruno Díaz) holds its lock: the published version is shown read-only, as it stands.
  if (lockedBy) await page.evaluate((agent) => (window as unknown as { __oafLockAs(name: string): void }).__oafLockAs(agent), name);
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test("second_editor_sees_ana_is_editing_and_live_updates", async ({ page }) => {
  await openAgent(page, "Invoice reader");
  await expect(page.getByText("Bruno Díaz is editing. You're seeing a read-only copy that updates as they work.")).toBeVisible();
  await openSection(page, "Configuration");
  const instructions = page.getByLabel("Instructions");
  await expect(instructions).toHaveValue("Read each invoice and list its totals.");
  await expect(instructions).toHaveAttribute("readonly", "");
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  // The signed-in person is the workspace owner, so they are offered the takeover.
  await expect(page.getByRole("button", { name: "Take over editing" })).toBeVisible();

  await page.evaluate(() => (window as unknown as { __oafSaveAsHolder(p: string): void }).__oafSaveAsHolder("Read each invoice, list totals and flag duplicates."));
  // One poll (2.5 s) later, without a reload.
  await expect(instructions).toHaveValue("Read each invoice, list totals and flag duplicates.", { timeout: 10_000 });
});

test("test_edit_lock_viewer_polls_with_if_none_match_and_updates", async ({ page }) => {
  const reads = () => page.evaluate(() => (window as unknown as { __oafLockedPolls(): { sent: (string | null)[]; current: string } }).__oafLockedPolls());
  // The agents list reads each agent once for its author (slice C2); those reads are the list's, not the page's.
  await visit(page, "/agents", "&theme=light");
  const row = page.getByRole("list", { name: "Agents" }).getByRole("listitem").filter({ hasText: "Invoice reader" });
  // The card names its author fact ("Author", then who): the author is known once it reads "You".
  await expect(row.getByText("You", { exact: true })).toBeVisible();
  const skip = (await reads()).sent.length;
  await row.getByRole("link", { name: "Invoice reader", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Invoice reader" })).toBeVisible();
  await expect(page.getByText(/Bruno Díaz is editing/)).toBeVisible();
  const polls = async () => {
    const all = await reads();
    return { sent: all.sent.slice(skip), current: all.current };
  };
  // Two polls after the first read, 2–3 s apart, each naming the revision on screen.
  await expect.poll(async () => (await polls()).sent.length, { timeout: 8_000 }).toBeGreaterThanOrEqual(3);
  const before = await polls();
  expect(before.sent.slice(1).every((tag) => tag === before.current)).toBe(true);

  await openSection(page, "Configuration");
  await page.evaluate(() => (window as unknown as { __oafSaveAsHolder(p: string): void }).__oafSaveAsHolder("Second version."));
  await expect(page.getByLabel("Instructions")).toHaveValue("Second version.", { timeout: 10_000 });
  await expect
    .poll(async () => {
      const now = await polls();
      return now.sent.at(-1) === now.current && now.current !== before.current;
    }, { timeout: 10_000 })
    .toBe(true);
});

test("settings_hidden_when_model_or_engine_lacks_them", async ({ page }) => {
  // A draft: no engine descriptor is served, so none of the three model settings is offered.
  await openAgent(page, "Open draft");
  await openSection(page, "AI & Tools");
  await expect(page.getByRole("heading", { name: "Model", exact: true })).toBeVisible();
  for (const label of ["Reasoning strategy", "Creativity", "Longest answer (tokens)"]) await expect(page.getByText(label)).toHaveCount(0);
  // A published version that set none of them shows none of them either (read-only while another edits it:
  // with the lock free an editor sees the draft, saved as typed).
  await openAgent(page, "Triage bot", "&theme=light", true);
  await openSection(page, "AI & Tools");
  await expect(page.getByText("If the model fails")).toBeVisible();
  for (const label of ["Reasoning strategy", "Creativity", "Longest answer (tokens)"]) await expect(page.getByText(label)).toHaveCount(0);
});

test("published_agent_shows_stop_and_copy_and_is_changed_in_place", async ({ page }) => {
  await openAgent(page, "Triage bot");
  expect(await menuActions(page)).toEqual(expect.arrayContaining(["Unpublish", "Copy"]));
  // No Edit, Save or Done (slice C3b): with the lock free the fields take typing, and nothing to publish yet.
  for (const gone of ["Save changes", "Edit", "Edit next version", "Done"]) await expect(page.getByRole("button", { name: gone, exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toHaveCount(0);
  await openSection(page, "Configuration");
  await expect(page.getByLabel("Instructions")).not.toHaveAttribute("readonly", "");

  await chooseAction(page, "Copy");
  const dialog = page.getByRole("dialog", { name: "Copy this agent" });
  await expect(dialog.getByLabel("Name of the copy")).toHaveValue("Triage bot (copy)");
  await dialog.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Triage bot (copy)" })).toBeVisible();
  // The copy is a draft, opened on Edit, saved as it is typed.
  await expect(page.getByTestId("autosave-hint")).toBeVisible();
});

test("approval_off_and_safe_after_untrusted_shown_on_profile", async ({ page }) => {
  // Read-only while somebody else holds the lock: with it free the fields take typing (slice C3b).
  await openAgent(page, "Triage bot", "&theme=light", true);
  await openSection(page, "AI & Tools");
  const row = page.getByTestId("agent-tool");
  await expect(row).toContainText("Send an email");
  await expect(row.getByText("Runs without asking")).toBeVisible();
  await expect(row.getByLabel("Ask before running")).not.toBeChecked();
  await expect(row.getByLabel("Safe after untrusted input")).toBeChecked();
  await expect(row.getByLabel("Ask before running")).toBeDisabled();
});

test("empty_agents_screen_offers_assistant", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&at=${encodeURIComponent("/agents")}&theme=light`);
  await expect(page.getByRole("heading", { name: "No agents yet" })).toBeVisible();
  await expect(page.getByText("Describe what you want and I'll build it, or start a new agent yourself.")).toBeVisible();
  // It opens the New agent modal on the assistant, over the list (redesign C4a).
  await page.getByRole("button", { name: "Ask the assistant" }).click();
  const dialog = page.getByRole("dialog", { name: "New agent" });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/agents$/);
});

const PANEL_TABS = ["Chat", "Edit", "Runs", "Versions"];

/**
 * Every tab reached by the keyboard alone. The panel's tabs (Chat · Edit · Runs · Versions) first: focus
 * the first one, then the arrow keys move along the tab list and activate each. On Edit, the sections
 * (Configuration, AI & Tools, Memory, …) are walked the same way, from the first section tab. Each view
 * is scanned by axe, and from the last tab Tab moves focus into content that is on screen.
 */
async function walkTabs(page: Page, label: string) {
  const first = page.getByRole("tab", { name: PANEL_TABS[0], exact: true });
  await first.focus();
  await page.keyboard.press("Enter");
  for (const [i, name] of PANEL_TABS.entries()) {
    if (i > 0) await page.keyboard.press("ArrowRight");
    const tab = page.getByRole("tab", { name, exact: true });
    await expect(tab).toBeFocused();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await settled(page);
    expect(await axe(page), `${label} ${name}`).toEqual([]);
    if (name === "Edit") await walkSections(page, label);
  }
  // From the last tab, Tab leaves the tab list for the panel's content, which is visible.
  await page.keyboard.press("Tab");
  const focused = page.locator(":focus");
  await expect(focused).toBeVisible();
}

/**
 * The Edit tab's sections (agent-detail-4: one grouped list whose rows push their section): each row by the
 * keyboard, axe on the pushed section, then Back to the list with focus on that row. The three the profile
 * always had must be there.
 */
async function walkSections(page: Page, label: string) {
  const list = page.getByRole("list", { name: "Edit sections" });
  const names = (await list.locator(".oaf-pushlist__row").allTextContents()).map((n) => n.trim());
  expect(names).toEqual(expect.arrayContaining(["Configuration", "AI & Tools", "Memory"]));
  for (const name of names) {
    const row = list.getByRole("button", { name, exact: true });
    await row.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".oaf-pushed-head").getByRole("heading", { level: 2, name, exact: true })).toBeFocused();
    await settled(page);
    expect(await axe(page), `${label} ${name}`).toEqual([]);
    await page.getByRole("button", { name: "Sections", exact: true }).click();
    await expect(list.getByRole("button", { name, exact: true })).toBeFocused();
  }
  // Back on the panel's own tabs, on Edit, for the walk to go on from there.
  await page.getByRole("tab", { name: "Edit", exact: true }).focus();
}

for (const theme of ["light", "dark"] as const) {
  test(`axe and keyboard walk on every tab, editing a draft (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await openAgent(page, "Open draft", `&theme=${theme}`);
    await inTheme(page, theme);
    // Opening a draft takes no lock (oaf-ui#112): the first change does, so the fields take typing.
    await expect(page.getByTestId("autosave-hint")).toBeVisible();
    await walkTabs(page, `${theme} draft`);
  });

  test(`axe and keyboard walk on every tab, read-only (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await openAgent(page, "Invoice reader", `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(page.getByText(/Bruno Díaz is editing/)).toBeVisible();
    await walkTabs(page, `${theme} locked draft`);
  });

  test(`axe and keyboard walk on every tab, published, technical view (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await openAgent(page, "Triage bot", `&theme=${theme}&technical`);
    await inTheme(page, theme);
    await walkTabs(page, `${theme} published`);
    // The dialogs too.
    await chooseAction(page, "Unpublish");
    await expect(page.getByRole("dialog", { name: "Unpublish Triage bot?" })).toBeVisible();
    await settled(page);
    expect(await axe(page, "[role=dialog]"), `${theme} stop dialog`).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}
