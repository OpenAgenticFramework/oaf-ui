// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test, type Page } from "./fixtures";
import { AXE_SWEEP_BUDGET_MS, axe, settled } from "./helpers";

const GALLERY = "/ds-gallery.html";

async function open(page: Page, query = "") {
  await page.goto(`${GALLERY}${query}`);
  // The shell is up: its drawer is docked (wide) or its menu button is there (narrow). No top bar.
  await expect(page.getByRole("button", { name: /your account$/ }).or(page.getByRole("button", { name: "Open menu" }))).toBeVisible();
}

for (const theme of ["light", "dark"] as const) {
  test(`test_every_component_passes_axe (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await open(page, `?theme=${theme}`);
    await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
    await settled(page);
    expect(await axe(page)).toEqual([]);
    // Open overlays are checked too.
    await page.getByRole("button", { name: "Open dialog" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await settled(page);
    expect(await axe(page, '[role="dialog"]')).toEqual([]);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Open actions" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await settled(page);
    expect(await axe(page, '[role="menu"]')).toEqual([]);
  });
}

test("test_every_screen_passes_axe", async ({ page }) => {
  test.setTimeout(180_000);
  for (const theme of ["light", "dark"]) {
    for (const path of ["/", "/agents", "/workflows", "/runs", "/connections", "/templates", "/templates/newsletter", "/settings", "/buyers"]) {
      await page.goto(`${GALLERY}?screens&path=${encodeURIComponent(path)}&publisher=1&theme=${theme}`);
      await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
      // The stored theme is applied in an effect after the person loads, so the navigation can be up
      // while the page is still in the other theme; a scan then measures one theme's text against
      // the other's background, mid-transition.
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
      await settled(page);
      expect(await axe(page), `${theme} ${path}`).toEqual([]);
    }
  }
});

test("test_every_component_keyboard_walk", async ({ page }) => {
  await open(page);
  // The first Tab reaches the skip link, which moves focus to the content.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();

  // Dialog: opens with Enter, traps focus, closes with Escape and gives focus back.
  const dialogButton = page.getByRole("button", { name: "Open dialog" });
  await dialogButton.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Rename agent" });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(dialogButton).toBeFocused();

  // Menu: Enter opens, arrows move, Enter picks, a disabled item is skipped.
  const menuButton = page.getByRole("button", { name: "Open actions" });
  await menuButton.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Copy" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Rename" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  // Archive is disabled: skipped. Delete says why it is blocked, so it stays in the walk (MenuItem disabledReason).
  await expect(page.getByRole("menuitem", { name: "Delete" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("menuitem", { name: "Rename" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("menu-choice")).toHaveText("Menu: rename");
  await expect(menuButton).toBeFocused();

  // Popover: Enter opens, Escape closes.
  const popButton = page.getByRole("button", { name: "Open popover" });
  await popButton.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Popover content.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Popover content.")).toBeHidden();
  // Focus goes back to the trigger a moment after the content hides: wait for it, or it lands after the
  // next step's focus and closes that step's tooltip.
  await expect(popButton).toBeFocused();

  // Tooltip shows on keyboard focus.
  await page.getByRole("button", { name: "Hover me" }).focus();
  await expect(page.getByRole("tooltip")).toContainText("Runs the agent once");

  // Tabs: arrows move between tabs and show their panels.
  await page.getByRole("tab", { name: "Overview" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toHaveText("Runs panel.");

  // Select: opens from the keyboard, arrows choose, Enter commits.
  const fruit = page.getByRole("combobox", { name: "Fruit" });
  await fruit.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  // The open list puts focus on the current option; wait for it so the arrow is not lost.
  await expect(page.getByRole("option", { name: "Apple" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { name: "Pear" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(fruit).toHaveText("Pear");

  // Detail on demand toggles with the keyboard.
  const details = page.getByRole("button", { name: "Show details" });
  await details.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText('"state": "done"')).toBeVisible();

  // Toast: a button press announces it; its close button is reachable.
  await page.getByRole("button", { name: "Show toast" }).focus();
  await page.keyboard.press("Enter");
  // Radix also copies the text into a live region for screen readers; check the visible toast.
  await expect(page.getByRole("listitem").filter({ hasText: "Your changes are live." })).toBeVisible();

  // The shell's own menu (the account, with theme and language, at the drawer's foot) is keyboard-operable too.
  const account = page.getByRole("button", { name: /your account$/ });
  await account.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitemradio", { name: "Dark" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(account).toBeFocused();
});

// A menu label is text, not a control: it stays 28 px (16 px line plus 6 px above and below), as before
// the half steps were replaced. The 6 px is a 4 px padding and a 2 px transparent border, whole steps.
test("test_menu_labels_are_28px_tall", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /your account$/ }).click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  const labels = menu.locator("div.text-xs.font-semibold");
  await expect(labels).toHaveCount(3);
  const heights = await labels.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(heights).toEqual([28, 28, 28]);
});

test("test_animation_off_under_prefers_reduced_motion", async ({ page }) => {
  const spinner = () => page.locator('[data-state="running"] svg').first();
  await open(page);
  expect(await spinner().evaluate((el) => getComputedStyle(el).animationName)).not.toBe("none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(spinner()).toBeVisible();
  expect(await spinner().evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  // Transitions are cut too.
  const button = page.getByRole("button", { name: "Primary" });
  const duration = await button.evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
  expect(duration).toBeLessThan(0.01);
});

test("shell_usable_on_tablet_and_readable_on_phone", async ({ page }) => {
  // Several viewports and pages in one test: about 30 s on a slower CI runner, so the default is too tight.
  test.setTimeout(60_000);
  const noSideScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  // From 1024 px the drawer is docked, with the workspace switcher in it.
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page);
  const sidebar = page.getByRole("navigation", { name: "Main" });
  await expect(sidebar).toBeVisible();
  await expect(sidebar.getByRole("link", { name: "Runs" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Workspace" })).toBeVisible();
  expect(await noSideScroll()).toBe(true);
  expect(await axe(page)).toEqual([]);

  // A tablet: the drawer is an overlay behind the one menu button, and holds the switcher.
  await page.setViewportSize({ width: 768, height: 1024 });
  await open(page);
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  expect(await noSideScroll()).toBe(true);
  expect(await axe(page)).toEqual([]);
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("dialog", { name: "Main navigation" }).getByRole("combobox", { name: "Workspace" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Open menu" })).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
  expect(await noSideScroll()).toBe(true);
  await expect(page.getByRole("heading", { name: "Design system" })).toBeInViewport();
  // The navigation opens from the menu button and its links work.
  await page.getByRole("button", { name: "Open menu" }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("link", { name: "Runs" }).click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(/\/runs/);
  // Text stays readable: nothing under 12px.
  const smallest = await page.evaluate(() =>
    Math.min(...[...document.querySelectorAll("body *")].filter((e) => e.childNodes.length && (e as HTMLElement).innerText?.trim()).map((e) => parseFloat(getComputedStyle(e).fontSize))),
  );
  expect(smallest).toBeGreaterThanOrEqual(12);
});

// TOKENS.md "Type": the phone step (iOS default Dynamic Type sizes under 600 px), field text never under 16 px on a
// phone, and every role following the browser's text size (rem).
test("type: the phone step, field text and 200 % text", async ({ page, browserName }) => {
  const sizes = async () => {
    const all = await page.evaluate(() => {
      document.getElementById("type-probe")?.remove();
      const box = document.createElement("div");
      box.id = "type-probe";
      // A view passing a smaller class to a DS field: the floor still holds on a phone, for a textarea and a one-line
      // input alike. Firefox never draws a one-line input's line under the font's own height (23 px here), whatever the
      // rule says, so there only the textarea is measured.
      box.innerHTML = `<p class="text-caption">c</p><p class="text-ui">u</p><p class="text-body">b</p><p class="text-title">t</p>
        <p class="text-heading">h</p><p class="text-display">d</p><textarea aria-label="probe" class="oaf-field-text text-caption"></textarea>
        <input aria-label="probe input" class="oaf-field-text text-caption" />`;
      document.body.append(box);
      const px = (el: Element) => [parseFloat(getComputedStyle(el).fontSize), parseFloat(getComputedStyle(el).lineHeight)];
      return [...box.children].map(px);
    });
    return browserName === "firefox" ? all.slice(0, -1) : all;
  };
  /** The roles, then the textarea, then (not in Firefox) the input: both fields read as `field`. */
  const withFields = (roles: number[][], field: number[]) => [...roles, field, ...(browserName === "firefox" ? [] : [field])];
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  // desktop: caption, ui, body, title, heading, display, then a field that was handed text-caption
  expect(await sizes()).toEqual(withFields([[12, 16], [14, 20], [16, 24], [18, 26], [22, 28], [28, 34]], [12, 16]));
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await sizes()).toEqual(withFields([[12, 16], [17, 22], [17, 22], [20, 25], [22, 28], [28, 34]], [17, 22]));
  // 200 % text: every role doubles, so the hierarchy keeps its steps.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  expect(await sizes()).toEqual(withFields([[24, 32], [28, 40], [32, 48], [36, 52], [44, 56], [56, 68]], [24, 32]));
});

// A stacked card's title wraps beside its status (`table.css`, `td[data-slot="title"]`): never cut, never pushing the card wider.
test("a stacked table's long title wraps inside its card at 390 px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const table = page.getByRole("table", { name: "Recent runs, stacked" });
  await table.scrollIntoViewIfNeeded();
  const title = table.locator('td[data-slot="title"]').first();
  // One unbroken word longer than the card: only wrapping anywhere keeps it inside.
  await title.evaluate((el) => {
    el.textContent = "Weeklysupplierinvoicereconciliationforthenorthernwarehouses";
  });
  const seen = await title.evaluate((el) => {
    const row = el.closest("tr")!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return { overflow: el.scrollWidth - el.clientWidth, inside: box.right <= row.right + 1, lines: Math.round(box.height / parseFloat(getComputedStyle(el).lineHeight)) };
  });
  expect(seen.overflow).toBeLessThanOrEqual(0);
  expect(seen.inside).toBe(true);
  expect(seen.lines).toBeGreaterThan(1);
});
