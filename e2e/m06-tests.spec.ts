// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The tests panel, the test run panel and publish with failing tests in a real browser (oaf-ui#18),
 * against `FakeApi` through the development harness, at the screens' real intervals.
 *
 * `?agent_tests` plants "Tested bot", a draft nobody holds, with a saved test that fails and one
 * whose reviewer assertion is unavailable.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, AXE_SWEEP_BUDGET_MS, inTheme, openSection, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function openTests(page: Page, query = "&theme=light") {
  await page.goto(`${HARNESS}?screens&providers&agent_tests&at=${encodeURIComponent("/agents")}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.locator("#main").getByRole("link", { name: "Tested bot" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tested bot" })).toBeVisible();
  // Opening a draft takes no lock (oaf-ui#112): Edit takes it.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByText(/You're editing this draft/)).toBeVisible();
  await openSection(page, "Tests");
}

test("test_panel_streams_steps_and_saves_example", async ({ page }) => {
  test.setTimeout(60_000);
  await openTests(page);
  await page.getByRole("tabpanel", { name: "Tests" }).getByRole("button", { name: "Test", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Test Tested bot" });
  await panel.getByLabel("Message").fill("Where is my order?");
  await panel.getByRole("button", { name: "Run" }).click();
  // Live: the status moves through running before the output arrives.
  await expect(panel.getByTestId("test-run").locator('[data-state="running"]')).toBeVisible({ timeout: 15_000 });
  await expect(panel.getByTestId("test-output")).toHaveText("Re: Where is my order?", { timeout: 30_000 });
  await panel.getByRole("button", { name: "Save as test" }).click();
  await expect(panel.getByText(/Saved as Test \d+\./)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("saved-test")).toHaveCount(3);
  await expect(page.getByTestId("saved-test").last()).toContainText("Where is my order?");
});

test("publish_blocked_then_override_with_reason", async ({ page }) => {
  await openTests(page);
  await page.getByRole("button", { name: "Publish" }).click();
  const dialog = page.getByRole("dialog", { name: "Publish with failing tests?" });
  await expect(dialog.getByRole("list", { name: "Failing tests" })).toContainText("Says hello");
  await expect(dialog.getByRole("list", { name: "Failing tests" })).toContainText("Friendly tone");
  await dialog.getByRole("button", { name: "Publish anyway" }).click();
  await expect(dialog.getByText("Give a reason to publish anyway.")).toBeVisible();
  await dialog.getByLabel("Why publish anyway?").fill("Greeting copy changes next week.");
  await dialog.getByRole("button", { name: "Publish anyway" }).click();
  await expect(dialog).toBeHidden();
  // Published, the edit ended and the panel is back on Chat: the next version is offered under Edit (OpenAgenticFramework#597).
  await openSection(page, "Edit");
  await expect(page.getByRole("button", { name: "Edit next version" })).toBeVisible();
  const override = await page.evaluate(() => (window as unknown as { __oafPublishOverride(): { reason: string; failing: string[] } }).__oafPublishOverride());
  expect(override.reason).toBe("Greeting copy changes next week.");
  expect(override.failing).toHaveLength(2);
});

test("reviewer_assertion_shows_as_unavailable", async ({ page }) => {
  await openTests(page);
  const row = page.getByTestId("saved-test").filter({ hasText: "Friendly tone" });
  await expect(row.getByText("A reviewer agent judges (unavailable for now)")).toBeVisible();
});

test("test_tests_panel_passes_axe_and_the_keyboard", async ({ page }) => {
  test.setTimeout(AXE_SWEEP_BUDGET_MS);
  for (const theme of ["light", "dark"] as const) {
    await openTests(page, `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(page.getByTestId("saved-test")).toHaveCount(2);
    await settled(page);
    expect(await axe(page), `${theme} tests tab`).toEqual([]);

    await page.getByRole("button", { name: "Edit Says hello" }).click();
    await expect(page.getByRole("dialog", { name: "Edit test" })).toBeVisible();
    await settled(page);
    expect(await axe(page, "[role=dialog]"), `${theme} test editor`).toEqual([]);
    await page.keyboard.press("Escape");

    await page.getByRole("tabpanel", { name: "Tests" }).getByRole("button", { name: "Test", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "Test Tested bot" });
    await panel.getByLabel("Message").fill("Hi");
    await panel.getByRole("button", { name: "Run" }).click();
    await expect(panel.getByTestId("test-output")).toBeVisible({ timeout: 30_000 });
    await settled(page);
    expect(await axe(page, "[role=dialog]"), `${theme} test run panel`).toEqual([]);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByRole("dialog", { name: "Publish with failing tests?" })).toBeVisible();
    await settled(page);
    expect(await axe(page, "[role=dialog]"), `${theme} publish dialog`).toEqual([]);
    await page.keyboard.press("Escape");
  }

  // Keyboard: the test panel opens, runs and closes without a pointer.
  await openTests(page);
  await page.getByRole("tabpanel", { name: "Tests" }).getByRole("button", { name: "Test", exact: true }).focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "Test Tested bot" });
  await expect(panel).toBeVisible();
  await panel.getByLabel("Message").focus();
  await page.keyboard.type("Hello there");
  await page.keyboard.press("Tab");
  await expect(panel.getByRole("button", { name: "Run" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel.getByTestId("test-output")).toHaveText("Re: Hello there", { timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
});
