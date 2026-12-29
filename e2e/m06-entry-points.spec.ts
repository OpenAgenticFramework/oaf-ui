// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The Triggers & API section (of the Edit tab) and the Runs tab in a real browser (oaf-ui#17, phase 3 Task 7a), against
 * `FakeApi` through the development harness. `?entry_points` plants "Intake bot" with a webhook and
 * a schedule, one run of it and one of another agent, and a draft.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, AXE_SWEEP_BUDGET_MS, inTheme, openSection, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function openTab(page: Page, agent: string, tab: string, query = "&theme=light") {
  await page.goto(`${HARNESS}?screens&providers&entry_points${query}&at=${encodeURIComponent("/agents")}`);
  await page.locator("#main").getByRole("link", { name: agent, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: agent })).toBeVisible();
  await openSection(page, tab);
}

test("webhook_copy_and_test_start_a_run", async ({ page, browserName }) => {
  if (browserName === "chromium") await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await openTab(page, "Intake bot", "Triggers & API");
  const card = page.getByTestId("webhook-card");
  await expect(card.getByTestId("webhook-url")).toContainText("/v1/hooks/hk_planted");
  await card.getByRole("button", { name: "Copy the address" }).click();
  if (browserName === "chromium") {
    await expect(card.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("/v1/hooks/hk_planted");
  }
  await card.getByLabel("Test message").fill("Ping");
  await card.getByRole("button", { name: "Test" }).click();
  await expect(card.getByText("The test run started.")).toBeVisible();
  await card.getByRole("link", { name: "Open it" }).click();
  await expect(page.getByTestId("run-status")).toBeVisible();
});

test("a_new_webhook_shows_its_secret_once", async ({ page }) => {
  await openTab(page, "Intake bot", "Triggers & API");
  await page.getByRole("button", { name: "Add a webhook" }).click();
  const secret = page.getByTestId("webhook-secret");
  await expect(secret).toHaveValue(/^whsec_once_/);
  await page.getByRole("button", { name: "I've saved it" }).click();
  await expect(secret).toHaveCount(0);
  await expect(page.getByTestId("webhook-card")).toHaveCount(2);
});

test("api_example_runs_as_shown", async ({ page }) => {
  await openTab(page, "Intake bot", "Triggers & API");
  const example = page.getByTestId("api-example");
  await expect(example).toContainText("/v1/runs");
  await expect(example).toContainText("$OAF_API_KEY");
  // The body is valid JSON naming the agent with no version (the live one), and a thread key
  // because this agent keeps conversation memory. That it is accepted is TriggersAndApiTab.test.tsx's.
  const text = (await example.textContent())!;
  const body = JSON.parse(/-d '([\s\S]*)'$/.exec(text)![1]);
  expect(body.definition.kind).toBe("agent");
  expect(body.definition.version).toBeUndefined();
  expect(body.thread_key).toBe("customer-42");
});

test("schedules_show_their_time_zone", async ({ page }) => {
  await openTab(page, "Intake bot", "Triggers & API");
  await expect(page.getByTestId("schedule-row")).toContainText("On cron 0 9 * * 1-5 (America/Santiago)");
});

test("runs_tab_lists_only_this_agent", async ({ page }) => {
  await openTab(page, "Intake bot", "Runs");
  const table = page.getByRole("table", { name: "Runs" });
  await expect(table.getByRole("row")).toHaveCount(2); // the header and Intake bot's one run
});

for (const theme of ["light", "dark"] as const) {
  test(`test_entry_points_pass_axe (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await openTab(page, "Intake bot", "Triggers & API", `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(page.getByTestId("webhook-card")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} triggers tab`).toEqual([]);
    // The schedule form, reached by keyboard.
    const add = page.getByRole("button", { name: "Add a schedule" });
    await add.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("form", { name: "Add a schedule" })).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} schedule form`).toEqual([]);
    await openTab(page, "Half built", "Triggers & API", `&theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} draft tab`).toEqual([]);
  });
}
