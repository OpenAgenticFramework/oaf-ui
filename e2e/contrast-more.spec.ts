// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Increased contrast (`prefers-contrast: more`, tokens.css; TOKENS.md "Themes") and forced colours
 * (`forced-colors: active`, src/ds/forced-colors.css). The token values themselves are checked by check:contrast
 * and src/ds/contrast.test.ts; this spec checks the browser applies them, that every screen still passes axe with
 * them, and that states stay visible under forced colours.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./fixtures";
import { AXE_SWEEP_BUDGET_MS, axe, settled } from "./helpers";
import { parseTokens } from "../src/ds/contrast";

const GALLERY = "/ds-gallery.html";
const css = readFileSync("src/ds/tokens.css", "utf8");
const standard = parseTokens(css);
const more = parseTokens(css, "more");

const themeClass = (theme: "light" | "dark") => (theme === "dark" ? /dark/ : /^(?!.*dark).*$/);

/** A token as the browser resolved it on the root, as #rrggbb. */
async function tokenOnRoot(page: Page, name: string): Promise<string> {
  return page.evaluate((n) => {
    const probe = document.createElement("div");
    probe.style.color = `var(--oaf-${n})`;
    document.body.append(probe);
    const rgb = getComputedStyle(probe).color.match(/\d+/g)!.slice(0, 3).map(Number);
    probe.remove();
    return `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }, name);
}

for (const theme of ["light", "dark"] as const) {
  test(`increased contrast applies its values and the gallery passes axe (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await page.emulateMedia({ contrast: "more" });
    await page.goto(`${GALLERY}?theme=${theme}`);
    await expect(page.locator("html")).toHaveClass(themeClass(theme));
    expect(await page.evaluate(() => matchMedia("(prefers-contrast: more)").matches)).toBe(true);
    for (const token of ["color-border", "color-border-strong", "color-fg-subtle", "color-bg-page", "color-bg-surface", "color-bg-hover"])
      expect(await tokenOnRoot(page, token), `${theme} ${token}`).toBe(more[theme][token]);
    // Decorative lines take the standard control line's value; the focus ring is wider.
    expect(more[theme]["color-border"]).toBe(standard[theme]["color-border-strong"]);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--oaf-focus-ring-width").trim())).toBe("3px");
    await settled(page);
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Open actions" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await settled(page);
    expect(await axe(page, '[role="menu"]')).toEqual([]);
  });
}

test("without the preference the standard values stay", async ({ page }) => {
  await page.emulateMedia({ contrast: "no-preference" });
  await page.goto(`${GALLERY}?theme=light`);
  await expect(page.locator("html")).toHaveClass(themeClass("light"));
  expect(await tokenOnRoot(page, "color-border")).toBe(standard.light["color-border"]);
  expect(await tokenOnRoot(page, "color-fg-subtle")).toBe(standard.light["color-fg-subtle"]);
});

test("screens pass axe with increased contrast in both themes", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ contrast: "more" });
  for (const theme of ["light", "dark"] as const) {
    for (const path of ["/", "/agents", "/runs", "/connections", "/settings"]) {
      await page.goto(`${GALLERY}?screens&path=${encodeURIComponent(path)}&publisher=1&theme=${theme}`);
      await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
      await expect(page.locator("html")).toHaveClass(themeClass(theme));
      await settled(page);
      expect(await axe(page), `${theme} ${path}`).toEqual([]);
    }
  }
});

test.describe("forced colours", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
  });

  /** A system colour as this browser paints it. */
  const systemColour = (page: Page, name: string) =>
    page.evaluate((n) => {
      const probe = document.createElement("div");
      probe.style.cssText = `forced-color-adjust: none; background-color: ${n}`;
      document.body.append(probe);
      const value = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return value;
    }, name);

  test("the focus ring is an outline", async ({ page }) => {
    await page.goto(`${GALLERY}?theme=light`);
    const button = page.getByRole("button", { name: "Primary" });
    await button.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
    expect(await button.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
  });

  test("a highlighted menu item takes the system highlight", async ({ page }) => {
    await page.goto(`${GALLERY}?theme=dark`);
    await page.getByRole("button", { name: "Open actions" }).click();
    await page.keyboard.press("ArrowDown");
    const item = page.locator('[role="menuitem"][data-highlighted]');
    await expect(item).toHaveCount(1);
    expect(await item.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await systemColour(page, "Highlight"));
    expect(await item.evaluate((el) => getComputedStyle(el).color)).toBe(await systemColour(page, "HighlightText"));
  });

  test("only the selected tab keeps a line", async ({ page }) => {
    await page.goto(`${GALLERY}?theme=light`);
    const tabs = page.getByRole("tab");
    const selected = tabs.and(page.locator('[aria-selected="true"]')).first();
    const other = tabs.and(page.locator('[aria-selected="false"]')).first();
    const line = (el: HTMLElement) => getComputedStyle(el).borderBottomColor;
    expect(await selected.evaluate(line)).toBe(await systemColour(page, "Highlight"));
    expect(await other.evaluate(line)).toBe(await systemColour(page, "Canvas"));
  });

  test("the current page link takes the system highlight", async ({ page }) => {
    await page.goto(`${GALLERY}?screens&path=${encodeURIComponent("/settings")}&publisher=1&theme=light`);
    const current = page.locator('a[aria-current="page"]').first();
    await expect(current).toBeVisible();
    expect(await current.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await systemColour(page, "Highlight"));
  });

  test("status badges keep their icon and an edge", async ({ page }) => {
    await page.goto(`${GALLERY}?theme=dark`);
    for (const state of ["waiting", "running", "done", "failed", "skipped", "waiting_for_person"]) {
      const badge = page.locator(`[data-state="${state}"]`).first();
      await expect(badge.locator("svg").first()).toBeVisible();
      expect(await badge.evaluate((el) => getComputedStyle(el).borderStyle), state).toBe("solid");
      // An edge painted as the ground would be no edge at all.
      expect(await badge.evaluate((el) => getComputedStyle(el).borderTopColor), state).not.toBe(await systemColour(page, "Canvas"));
    }
  });

  test("the active option of a custom listbox takes the system highlight", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${GALLERY}?screens&providers&chat_agent&theme=light&at=${encodeURIComponent("/runs")}`);
    await page.locator("#main").getByRole("button", { name: /^What ran: / }).click();
    await expect(page.getByRole("combobox", { name: "Find an agent or a workflow" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    const active = page.locator('[role="option"][data-active]');
    await expect(active).toHaveCount(1);
    expect(await active.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await systemColour(page, "Highlight"));
    expect(await active.evaluate((el) => getComputedStyle(el).color)).toBe(await systemColour(page, "HighlightText"));
  });

  test("a pressed toggle keeps a solid outline, and the current step's row in the outline a visible Highlight edge", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${GALLERY}?screens&workflow_run&theme=light&at=${encodeURIComponent("/runs")}`);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    const { past } = await page.evaluate(() => (window as unknown as { __oafWorkflowRuns: { past: string } }).__oafWorkflowRuns);
    await page.goto(`${GALLERY}?screens&workflow_run&theme=light&at=${encodeURIComponent(`/runs/${past}`)}`);
    const canvas = page.getByTestId("run-canvas");
    await expect(canvas.locator('[data-node="notify"][data-state]')).toBeVisible({ timeout: 15_000 });
    // The step chosen on the drawing is the current one in the list view too (`aria-current`).
    await canvas.locator('[data-node="notify"][data-state]').click();
    const list = page.getByRole("button", { name: "List", exact: true });
    await list.click();
    await expect(list).toHaveAttribute("aria-pressed", "true");
    // Not focused: the focus ring would be the outline then.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    // The pressed one has an outline and the other none (the browser repaints an outline's colour in this mode, so
    // the line itself is what is checked).
    const highlight = await systemColour(page, "Highlight");
    const outline = (el: HTMLElement) => [getComputedStyle(el).outlineStyle, getComputedStyle(el).outlineWidth];
    expect(await list.evaluate(outline)).toEqual(["solid", "1px"]);
    const drawing = page.getByRole("button", { name: "Drawing", exact: true });
    expect((await drawing.evaluate(outline))[0]).toBe("none");
    const row = page.locator('li[data-node="notify"]');
    await expect(row).toHaveAttribute("aria-current", "true");
    // A visible edge: a width, a drawn style and the system Highlight, on every side.
    const edge = (el: HTMLElement) => {
      const s = getComputedStyle(el);
      return (["Top", "Right", "Bottom", "Left"] as const).map((side) => ({
        width: parseFloat(s.getPropertyValue(`border-${side.toLowerCase()}-width`)),
        style: s.getPropertyValue(`border-${side.toLowerCase()}-style`),
        colour: s.getPropertyValue(`border-${side.toLowerCase()}-color`),
      }));
    };
    for (const side of await row.evaluate(edge)) {
      expect(side.width).toBeGreaterThan(0);
      expect(side.style).not.toMatch(/^(none|hidden)$/);
      expect(side.colour).toBe(highlight);
    }
    const other = page.locator('li[data-node="intake"]');
    expect(await other.evaluate((el) => getComputedStyle(el).borderTopColor)).not.toBe(highlight);
  });

  test("the panel's tab row keeps its rule and the selected tab its bar", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${GALLERY}?screens&path=${encodeURIComponent("/agents/agt_1")}&theme=light&chat_agent`);
    const row = page.locator(".oaf-panel-tabs").first();
    await expect(row).toBeVisible();
    expect(await row.evaluate((el) => getComputedStyle(el).borderBottomStyle)).toBe("solid");
    expect(await row.evaluate((el) => getComputedStyle(el).borderBottomColor)).toBe(await systemColour(page, "CanvasText"));
    const bar = await page
      .locator('.oaf-panel-tab[data-state="active"]')
      .first()
      .evaluate((el) => getComputedStyle(el, "::after").backgroundColor);
    expect(bar).toBe(await systemColour(page, "Highlight"));
  });
});
