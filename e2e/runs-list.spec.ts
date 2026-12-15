// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The runs list as its mockup V1 (`mockups/screens/runs.html`, oaf-ui#131), in a real browser against
 * `FakeApi` through the development harness: at 1440 px What ran, Status and Started side by side and
 * the Took column; at 390 px one Filters menu, rows as cards and no sideways scroll. axe in both themes.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, theme: "light" | "dark") {
  await page.goto(`${HARNESS}?screens&providers&chat_agent&theme=${theme}&at=${encodeURIComponent("/runs")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Runs" })).toBeVisible();
  await inTheme(page, theme);
}

const main = (page: Page) => page.locator("#main");

test("runs_list_wide_has_one_what_ran_picker_status_started_and_the_took_column", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const theme of ["light", "dark"] as const) {
    await visit(page, theme);
    const m = main(page);
    await expect(m.getByRole("button", { name: "What ran: All agents and workflows" })).toBeVisible();
    await expect(m.getByRole("button", { name: "Status: Any status" })).toBeVisible();
    await expect(m.getByRole("button", { name: "Started: Any time" })).toBeVisible();
    await expect(m.getByTestId("phone-filters")).toBeHidden();
    await expect(m.getByRole("columnheader", { name: "Took" })).toBeVisible();
    await expect(m.getByRole("link", { name: /^Needs you/ })).toHaveAttribute("href", "/runs/pending");
    await settled(page);
    expect(await axe(page), `${theme} /runs`).toEqual([]);
  }

  // The picker: a search over agents and workflows, grouped; Esc gives focus back to its button.
  await m_open(page);
  await expect(page.getByRole("listbox", { name: "What ran" }).getByRole("group", { name: "Agents" })).toBeVisible();
  await settled(page);
  expect(await axe(page), "What ran open").toEqual([]);
  await page.keyboard.press("Escape");
  await expect(main(page).getByRole("button", { name: /^What ran: / })).toBeFocused();
});

async function m_open(page: Page) {
  await main(page).getByRole("button", { name: /^What ran: / }).click();
  await expect(page.getByRole("combobox", { name: "Find an agent or a workflow" })).toBeFocused();
}

test("runs_list_on_a_phone_folds_the_filters_into_one_menu_and_never_scrolls_sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "light");
  const m = main(page);
  await expect(m.getByTestId("phone-filters")).toHaveText("Filters");
  await expect(m.getByRole("button", { name: /^What ran: / })).toBeHidden();
  await expect(m.getByRole("columnheader", { name: "Took" })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await m.getByTestId("phone-filters").click();
  await page.getByRole("button", { name: "Status: Any status" }).click();
  await page.getByRole("menuitemradio", { name: "Failed", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(m.getByTestId("phone-filters")).toHaveText("Filters (1)");
  await m.getByRole("button", { name: "Clear filters" }).first().click();
  await expect(m.getByTestId("phone-filters")).toHaveText("Filters");
  await settled(page);
  expect(await axe(page), "390 /runs").toEqual([]);
});
