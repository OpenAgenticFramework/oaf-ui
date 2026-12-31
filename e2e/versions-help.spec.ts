// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Versions says what its two actions do before they are pressed (oaf-ui#134), in a browser over the
 * gallery's FakeApi: an agent's live version says what Reconnect entry points does, in the agent's words,
 * and the list says what Move to the current release does, once, below its rows. Axe passes on both.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, settled } from "./helpers";

const FIRST_PAINT_MS = 15_000;
const HARNESS = "/ds-gallery.html";
const MOVE = "Move to the current release";

async function open(page: Page, gallery: string, list: string, name: string, theme: "light" | "dark") {
  await page.goto(`${HARNESS}?screens&${gallery}&theme=${theme}&at=${encodeURIComponent(list)}`);
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: FIRST_PAINT_MS });
  const expand = page.getByRole("button", { name: /^Open / });
  if (await expand.count()) await expand.first().click();
  await page.getByRole("tab", { name: "Versions" }).click();
}

const cases = [
  { what: "an agent", gallery: "providers&profile", list: "/agents", name: "Triage bot", reconnect: "Reconnect entry points", hint: /^Points its webhooks, schedules and other triggers at version 1, the live one, again\./ },
  { what: "a workflow", gallery: "workflows", list: "/workflows", name: "Order sync", reconnect: "Reconnect triggers", hint: /^Points the triggers at version 1, the live one, again\./ },
];

for (const c of cases) {
  for (const theme of ["light", "dark"] as const) {
    test(`${c.what}: Reconnect and Move to the current release say what they do before they are pressed (${theme})`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 1440, height: 900 });
      await open(page, c.gallery, c.list, c.name, theme);
      const reconnect = page.getByRole("button", { name: c.reconnect });
      await expect(reconnect).toBeVisible();
      await expect(reconnect).toHaveAccessibleDescription(c.hint);
      const move = page.getByRole("button", { name: MOVE });
      const line = page.getByText(/^Move to the current release makes a new live version/);
      await expect(line).toHaveCount(1);
      await expect(line).toBeVisible();
      await expect(move).toHaveAccessibleDescription(/^Move to the current release makes a new live version/);
      await settled(page);
      expect(await axe(page), `${c.name} versions, ${theme}`).toEqual([]);
      await page.screenshot({ path: test.info().outputPath(`versions-help-${c.what.replace(" ", "-")}-${theme}.png`) });
    });
  }
}

test("on a phone the two lines fit and axe passes", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "providers&profile", "/agents", "Triage bot", "light");
  await expect(page.getByText(/^Points its webhooks/)).toBeVisible();
  await expect(page.getByText(/^Move to the current release makes/)).toBeVisible();
  await settled(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await axe(page)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath("versions-help-phone.png"), fullPage: true });
});
