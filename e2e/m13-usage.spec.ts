// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Settings → Usage in a real browser (P3-10a, oaf-ui#22): usage by provider, agent and day, the soft
 * spend limits, and the banner once a soft limit is passed — against `FakeApi` through the
 * development harness. `?usage` seeds the calls; `?spend_limit=passed|clear` a monthly limit this
 * month's spend has or has not reached.
 */
import { expect, test, type Page } from "@playwright/test";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

interface Row {
  key: string | null;
  calls: number;
  input_tokens: number;
  output_tokens: number;
  cached_tokens: number;
  unknown_usage_calls: number;
  estimated_spend: string;
}

function monthStart(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

/** What `getUsage` answers, asked of the same fake the screen reads. */
async function apiRows(page: Page, groupBy: string, from: string | null): Promise<Row[]> {
  return page.evaluate(
    ([g, f]) => (window as unknown as { __oafUsageRows(g: string, f: string | null): Row[] }).__oafUsageRows(g, f),
    [groupBy, from] as const,
  );
}

/** The Usage section of the settings page (oaf-ui#109) is the one open. */
function usageLink(page: Page) {
  return page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: "Usage" });
}

async function visit(page: Page, query: string) {
  await page.goto(`${HARNESS}?screens&usage${query}&at=${encodeURIComponent("/settings/usage")}`);
  await expect(usageLink(page)).toHaveAttribute("aria-current", "page");
}

test("usage_by_agent_matches_api_totals", async ({ page }) => {
  await visit(page, "&theme=light");
  await expect(page.getByRole("table", { name: "Usage by provider" })).toBeVisible();

  // The groupings are tabs, reached with the keyboard: arrow from "By provider" to "By agent".
  await page.getByRole("tab", { name: "By provider" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "By agent" })).toHaveAttribute("aria-selected", "true");
  const table = page.getByRole("table", { name: "Usage by agent version" });
  await expect(table).toBeVisible();

  const api = await apiRows(page, "agent", monthStart());
  expect(api.length).toBe(2);
  const fmt = new Intl.NumberFormat("en");
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(api.length);
  for (const [i, r] of api.entries()) {
    const cells = rows.nth(i).getByRole("cell");
    await expect(rows.nth(i)).toHaveAttribute("data-usage-key", r.key ?? "");
    await expect(cells.nth(1)).toHaveText(fmt.format(r.calls));
    await expect(cells.nth(2)).toHaveText(fmt.format(r.input_tokens));
    await expect(cells.nth(3)).toHaveText(fmt.format(r.output_tokens));
    await expect(cells.nth(4)).toHaveText(fmt.format(r.cached_tokens));
  }
  await expect(rows.first()).toContainText("Report bot");
  await expect(rows.first()).toContainText("Version 1");

  // The totals row is the sum of the API's rows: tokens added here, spend from the seeded amounts
  // (4.125 + 2.33375; the unpriced call adds nothing).
  const sum = (f: (r: Row) => number) => fmt.format(api.reduce((acc, r) => acc + f(r), 0));
  const total = table.locator("tfoot tr").getByRole("cell");
  await expect(total.nth(1)).toHaveText(sum((r) => r.calls));
  await expect(total.nth(2)).toHaveText(sum((r) => r.input_tokens));
  await expect(total.nth(3)).toHaveText(sum((r) => r.output_tokens));
  await expect(total.nth(4)).toHaveText(sum((r) => r.cached_tokens));
  await expect(total.nth(5)).toHaveText("$6.46");
  await expect(page.getByText("Calls that could not be priced: 1.", { exact: false })).toBeVisible();
});

test("soft_limit_banner_after_passing", async ({ page }) => {
  // A monthly limit of $500: this month's $6.46 is under it, and nothing is said.
  await visit(page, "&spend_limit=clear&theme=light");
  await expect(page.getByRole("list", { name: "Current soft limits" })).toContainText("$500.00 per month");
  await expect(page.getByRole("table", { name: "Usage by provider" })).toBeVisible();
  await expect(page.getByTestId("soft-limit-banner-month")).toHaveCount(0);

  // The admin lowers it to $5, which this month's spend has passed: the banner appears, no reload.
  const amount = page.getByLabel("Amount in US dollars");
  await amount.fill("5");
  await page.getByRole("button", { name: "Save limit" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved: $5.00 per month." })).toBeVisible();
  const banner = page.getByTestId("soft-limit-banner-month");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("This month's soft spend limit was passed");
  await expect(banner).toContainText("Estimated spend this month (UTC) is $6.46, which reaches the soft limit of $5.00.");
  await expect(banner).toContainText("Nothing was stopped: a soft limit only warns.");
  await expect(banner.getByRole("link", { name: "Choose who gets an email about this" })).toHaveAttribute("href", "/settings/alerts");

  // Removing the limit takes the banner away again.
  await page.getByRole("button", { name: "Remove the monthly limit" }).click();
  await expect(page.getByText("No soft limit is set.")).toBeVisible();
  await expect(page.getByTestId("soft-limit-banner-month")).toHaveCount(0);
});

test("workspace settings lead an admin to Usage", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&role=admin&at=/settings`);
  await usageLink(page).click();
  await expect(usageLink(page)).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Tokens and spend" })).toBeVisible();
  await expect(page).toHaveURL(/\/settings\/usage$/);
});

test("somebody without usage.read who opens the address gets workspace settings, and no usage is read", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&usage&role=builder&at=/settings/usage`);
  await expect(page.getByRole("heading", { name: "Workspace settings", level: 1 })).toBeVisible();
  await expect(usageLink(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "General" })).toHaveAttribute("aria-current", "page");
  const calls = await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.filter((c) => c.includes("/v1/usage") || c.includes("/v1/spend-limits"))).toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe[m13] (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await visit(page, `&spend_limit=passed&theme=${theme}`);
    await inTheme(page, theme);
    await expect(page.getByTestId("soft-limit-banner-month")).toBeVisible();
    await expect(page.getByRole("table", { name: "Usage by provider" })).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} /settings/usage by provider`).toEqual([]);

    await page.getByRole("tab", { name: "By agent" }).click();
    await expect(page.getByRole("table", { name: "Usage by agent version" })).toContainText("Report bot");
    await settled(page);
    expect(await axe(page), `${theme} /settings/usage by agent`).toEqual([]);

    await page.getByRole("tab", { name: "By day" }).click();
    await expect(page.getByRole("table", { name: "Usage by day (UTC)" })).toBeVisible();
    await page.getByLabel("Amount in US dollars").fill("ten");
    await expect(page.getByText("Enter an amount above zero, like 50 or 12.50.")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} /settings/usage by day, invalid amount`).toEqual([]);
  });
}
