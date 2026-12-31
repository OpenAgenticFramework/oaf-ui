// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The runs list as its mockup V1 (`mockups/screens/runs.html`, oaf-ui#131), in a real browser against
 * `FakeApi` through the development harness: at 1440 px What ran, Status and Started side by side and
 * the Took column; at 390 px one Filters menu, rows as cards and no sideways scroll. axe in both themes.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, theme: "light" | "dark") {
  await page.goto(`${HARNESS}?screens&providers&chat_agent&theme=${theme}&at=${encodeURIComponent("/runs")}`);
  // The table rather than the navigation: on a phone the drawer is closed.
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
    await expect(m.getByTestId("run-duration").first()).toBeVisible();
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

test("runs_list_wide_is_a_devops_table_with_type_who_and_a_link_back_to_the_agent", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visit(page, "light");
  const table = main(page).getByRole("table", { name: "Runs" });
  for (const name of ["Type", "Run", "Started by", "Started", "Status"]) await expect(table.getByRole("columnheader", { name, exact: true })).toBeVisible();
  const row = table.getByRole("row").nth(1);
  await expect(row.getByTestId("run-type")).toHaveText("Agent");
  // Who started it comes on the row from listRuns: the person, with no read of the run.
  await expect(row.getByTestId("run-started-by")).toHaveAttribute("data-kind", "user");
  const back = row.getByRole("link", { name: /^Open agent / });
  await expect(back).toHaveAttribute("href", /^\/agents\/agt_/);
  // The run link and the way back: two tab stops in the row, in reading order.
  await expect(row.getByRole("link")).toHaveCount(2);
  await row.getByRole("link").first().focus();
  await page.keyboard.press("Tab");
  await expect(back).toBeFocused();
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
  await expect(m.getByTestId("run-duration").first()).toBeHidden();
  // A card says what kind of run it is, who started it and how to get back to its agent.
  const card = m.getByRole("table", { name: "Runs" }).getByRole("row").nth(1);
  await expect(card.getByTestId("run-type")).toHaveText("Agent");
  await expect(card.getByTestId("run-started-by")).toBeVisible();
  await expect(card.getByRole("link", { name: /^Open agent / })).toBeVisible();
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

/** Each card's time and status: their boxes, and whether the time's text fits in its own cell. */
async function whenAndStatus(page: Page) {
  return page.locator("#main table[aria-label='Runs'] tbody tr").evaluateAll((rows) =>
    rows.map((row) => {
      const when = row.querySelector<HTMLElement>("td[data-slot='when']")!;
      const status = row.querySelector<HTMLElement>("td[data-slot='status']")!;
      const w = when.getBoundingClientRect();
      const s = status.getBoundingClientRect();
      return { sameLine: Math.abs(w.top + w.height / 2 - (s.top + s.height / 2)) < 4, overlaps: w.right > s.left + 0.5 && w.bottom > s.top, fits: when.scrollWidth <= when.clientWidth };
    }),
  );
}

test("runs_list_on_a_phone_card_the_time_shares_the_status_line_and_never_runs_under_it", async ({ page }) => {
  // W17: at 390 the time and the status badge share one line; on a narrower card the status drops to its own
  // line rather than the time running under the badge (reflow at 320, WCAG 1.4.10).
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "light");
  const wide = await whenAndStatus(page);
  expect(wide.length).toBeGreaterThan(0);
  for (const card of wide) expect(card).toEqual({ sameLine: true, overlaps: false, fits: true });

  // The longest time the list writes (another year's date) on the narrowest card: the status moves down, the time fits.
  await page.setViewportSize({ width: 320, height: 800 });
  await page.locator("#main table[aria-label='Runs'] tbody td[data-slot='when'] time").evaluateAll((times) => {
    for (const time of times) time.textContent = "Mon, Dec 7, 2025 10:41 AM";
  });
  const narrow = await whenAndStatus(page);
  expect(narrow.length).toBeGreaterThan(0);
  for (const card of narrow) expect(card).toMatchObject({ overlaps: false, fits: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("runs_list_leaves_out_runs_the_person_cannot_open", async ({ page }) => {
  // oaf-ui#142 (A8): another member's run of an agent this person may not read is not listed (no
  // "Agent run" row to open into a refusal). That no agent is read by id is the unit test's
  // (RunsList.test.tsx): the fake answers inside the page.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&providers&chat_agent&unreadable_run&theme=light&at=${encodeURIComponent("/runs")}`);
  const table = page.getByRole("table", { name: "Runs" });
  await expect(table).toBeVisible();
  await expect(table.getByTestId("run-agent")).toHaveText(["Support bot"]);
  await expect(table.getByText("Agent run")).toHaveCount(0);
});

test("runs_list_keeps_the_status_filter_in_the_address", async ({ page }) => {
  // oaf-ui#171: Failed goes into the address in place, and the same address opens the list on it again
  // (a reload or a shared link; the harness cannot reload, so the address is opened anew).
  await page.setViewportSize({ width: 1440, height: 900 });
  await visit(page, "light");
  const m = main(page);
  await m.getByRole("button", { name: "Status: Any status" }).click();
  await page.getByRole("menuitemradio", { name: "Failed" }).click();
  await expect(m.getByRole("button", { name: "Status: Failed" })).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe("?status=failed");
  const address = `${new URL(page.url()).pathname}${new URL(page.url()).search}`;
  await page.goto(`${HARNESS}?screens&providers&chat_agent&theme=light&at=${encodeURIComponent(address)}`);
  await expect(main(page).getByRole("button", { name: "Status: Failed" })).toBeVisible();
});
