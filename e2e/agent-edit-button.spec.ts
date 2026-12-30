// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Edit in sight, and Back to the tab left** (the user's choices E1 and R1, 2026-12-30), against `FakeApi` through
 * the development harness:
 *
 * - A published agent opens on Chat; whoever may edit has Edit first in the head's row, before Run, named
 *   "Edit <agent>". It opens the Edit tab, focused, and leaves the row while Edit is the tab. A role without edit
 *   has neither the button nor the tab. A draft opens on Edit with no Edit button; Chat brings it.
 * - After the run page's "Show on the diagram", Edit by the head's button, another page and the browser's Back, the
 *   page opens on Edit (the tab left), the run's path still marked on the diagram.
 * - On a phone Edit and Run share the folded sheet's peek at the 44 px touch size, and a tap raises the sheet on Edit;
 *   under reduced motion a keyboard press still lands focus on the Edit tab. At 200 % text the buttons wrap rather
 *   than spill past their boxes.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme } from "./helpers";

const HARNESS = "/ds-gallery.html";
const FIRST_PAINT_MS = 30_000;

async function visit(page: Page, query: string, at = "/agents") {
  await page.goto(`${HARNESS}?screens&providers&${query}&at=${encodeURIComponent(at)}`);
  await expect(page.locator("#main")).toBeVisible();
}

async function openAgent(page: Page, query: string, name: string) {
  await visit(page, query);
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

const head = (page: Page) => page.locator(".oaf-panel-head");
const rowButtons = (page: Page) => head(page).locator(".oaf-panel-head__run-actions > button");
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });

test("a published agent: Edit first in the head opens the Edit tab, focused, and leaves the row meanwhile (en and es)", async ({ page }) => {
  await openAgent(page, "run&theme=light", "Digest bot");
  await expect(tab(page, "Chat")).toHaveAttribute("aria-selected", "true");
  const edit = head(page).getByRole("button", { name: "Edit Digest bot", exact: true });
  await expect(edit).toHaveText("Edit");
  await expect(rowButtons(page).first()).toHaveAccessibleName("Edit Digest bot");
  await expect(rowButtons(page).last()).toHaveAccessibleName("Run Digest bot");
  await edit.focus();
  await page.keyboard.press("Enter");
  await expect(tab(page, "Edit")).toHaveAttribute("aria-selected", "true");
  await expect(tab(page, "Edit")).toBeFocused();
  await expect(page).toHaveURL(/[?&]tab=edit/);
  await expect(edit).toHaveCount(0);
  await expect(page.getByTestId("autosave-hint")).toContainText("as the next version");
  await tab(page, "Runs").click();
  await expect(edit).toBeVisible();

  await openAgent(page, "run&lang=es&theme=light", "Digest bot");
  const editar = head(page).getByRole("button", { name: "Editar Digest bot", exact: true });
  await expect(editar).toHaveText("Editar");
  await editar.click();
  await expect(tab(page, "Editar")).toHaveAttribute("aria-selected", "true");
});

test("a role without edit has no Edit button and no Edit tab; the head still says which version runs", async ({ page }) => {
  await openAgent(page, "run&role=viewer&theme=light", "Digest bot");
  await expect(head(page).getByTestId("run-line")).toHaveText("Runs Published v1");
  await expect(tab(page, "Edit")).toHaveCount(0);
  await expect(head(page).getByRole("button", { name: /^Edit/ })).toHaveCount(0);
});

test("a never-published draft opens on Edit with no Edit button; Chat brings it, before Try and Publish", async ({ page }) => {
  await openAgent(page, "profile&theme=light", "Open draft");
  await expect(tab(page, "Edit")).toHaveAttribute("aria-selected", "true");
  await expect(head(page).getByRole("button", { name: "Publish", exact: true })).toBeVisible();
  await expect(head(page).getByRole("button", { name: "Edit Open draft", exact: true })).toHaveCount(0);
  await tab(page, "Chat").click();
  await expect(head(page).getByRole("button", { name: "Edit Open draft", exact: true })).toBeVisible();
  await expect(rowButtons(page).first()).toHaveAccessibleName("Edit Open draft");
});

test("Back after Show on the diagram, Edit by the head's button and another page opens Edit, the run still marked", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&tool_moments&theme=light&at=${encodeURIComponent("/agents")}`);
  await expect(page.locator("#main").getByRole("link", { name: "Research bot", exact: true }).first()).toBeVisible({ timeout: FIRST_PAINT_MS });
  const runs = await page.evaluate(() => (window as unknown as { __oafToolMoments: Record<string, string> }).__oafToolMoments);
  const runId = runs.over;
  // The run's own page, and its "Show on the diagram" link as a person follows it.
  await page.goto(`${HARNESS}?screens&tool_moments&theme=light&at=${encodeURIComponent(`/runs/${runId}`)}`);
  await page.getByTestId("run-open-diagram").click({ timeout: FIRST_PAINT_MS });
  await expect(page.getByRole("heading", { level: 1, name: "Research bot" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(tab(page, "Runs")).toHaveAttribute("aria-selected", "true");
  const marked = page.locator(".oaf-ad__line[data-run]");
  await expect(marked.first()).toBeAttached({ timeout: FIRST_PAINT_MS });
  await head(page).getByRole("button", { name: "Edit Research bot", exact: true }).click();
  await expect(tab(page, "Edit")).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(new RegExp(`tab=edit.*run=${runId}|run=${runId}.*tab=edit`));
  // Another page, then the browser's Back.
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("link", { name: "Agents", exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Research bot" })).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Research bot" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(tab(page, "Edit")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("combobox", { name: /^Run on the diagram/ })).toHaveAttribute("data-run", runId);
  // The run's path is still drawn on the diagram, not only named in the picker.
  await expect(marked.first()).toBeAttached({ timeout: FIRST_PAINT_MS });
});

/** Every button of the head's row holds its icon and label inside its own box, and the row stays inside the screen. */
async function rowFits(page: Page) {
  return head(page).locator(".oaf-panel-head__run-actions button").evaluateAll((buttons) =>
    buttons.map((b) => {
      const box = b.getBoundingClientRect();
      const inner = [...b.childNodes].map((n) => {
        const r = document.createRange();
        r.selectNodeContents(n);
        return r.getBoundingClientRect();
      });
      const left = Math.min(...inner.map((r) => r.left));
      const right = Math.max(...inner.map((r) => r.right));
      return { name: b.getAttribute("aria-label") ?? b.textContent, inside: left >= box.left - 0.5 && right <= box.right + 0.5, onScreen: box.left >= 0 && box.right <= window.innerWidth };
    }),
  );
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("Edit and Run share the folded peek at the touch size, and a tap on Edit raises the sheet on Edit", async ({ page }) => {
    await openAgent(page, "run&theme=light", "Digest bot");
    const sheet = page.getByRole("region", { name: "Agent panel" });
    await expect(sheet).toHaveAttribute("data-state", "peek");
    const edit = page.getByRole("button", { name: "Edit Digest bot", exact: true });
    const run = page.getByRole("button", { name: "Run Digest bot", exact: true });
    await expect(edit).toBeVisible();
    await expect(run).toBeVisible();
    const e = (await edit.boundingBox())!;
    const r = (await run.boundingBox())!;
    for (const box of [e, r]) expect(box.height).toBeGreaterThanOrEqual(44);
    // Side by side, Edit first, the same width, edge to edge but the head's own inset (16 px each side).
    expect(e.y).toBeCloseTo(r.y, 0);
    expect(e.x).toBeCloseTo(16, 0);
    expect(r.x + r.width).toBeCloseTo(390 - 16, 0);
    expect(e.width).toBeCloseTo(r.width, 0);
    await edit.tap();
    await expect(sheet).toHaveAttribute("data-state", "expanded");
    await expect(tab(page, "Edit")).toHaveAttribute("aria-selected", "true");
  });

  test("under reduced motion, Edit by keyboard from the folded peek puts focus on the Edit tab (rev-357 P2-3)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openAgent(page, "run&theme=light", "Digest bot");
    await expect(page.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-state", "peek");
    await page.getByRole("button", { name: "Edit Digest bot", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(tab(page, "Edit")).toHaveAttribute("aria-selected", "true");
    await expect(tab(page, "Edit")).toBeFocused();
  });

  test("at 200 % text the peek's buttons wrap rather than spill, in Spanish, with two and with three (rev-357 P2-1)", async ({ page }) => {
    // Two: Editar and Ejecutar on a published agent.
    await openAgent(page, "run&lang=es&theme=light", "Digest bot");
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    await expect(page.getByRole("button", { name: "Editar Digest bot", exact: true })).toBeVisible();
    for (const b of await rowFits(page)) expect(b, JSON.stringify(b)).toMatchObject({ inside: true, onScreen: true });
    // Three: Editar, Probar and Publicar on a draft's Chat.
    await visit(page, "profile&lang=es&theme=light");
    const href = await page.locator("#main").getByRole("link", { name: "Open draft", exact: true }).getAttribute("href");
    await visit(page, "profile&lang=es&theme=light", `${href}?tab=chat`);
    await expect(page.getByRole("heading", { level: 1, name: "Open draft" })).toBeVisible();
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    await expect(page.getByRole("button", { name: "Editar Open draft", exact: true })).toBeVisible();
    const row = await rowFits(page);
    expect(row.length).toBeGreaterThanOrEqual(3);
    for (const b of row) expect(b, JSON.stringify(b)).toMatchObject({ inside: true, onScreen: true });
  });
});

for (const theme of ["light", "dark"] as const) {
  test(`axe on the head with Edit and Run (${theme})`, async ({ page }) => {
    await openAgent(page, `run&theme=${theme}`, "Digest bot");
    await inTheme(page, theme);
    await expect(head(page).getByRole("button", { name: "Edit Digest bot" })).toBeVisible();
    await expect(head(page).getByRole("button", { name: "Run Digest bot" })).toBeEnabled();
    expect(await axe(page, ".oaf-panel-head"), `${theme} published head`).toEqual([]);
  });
}
