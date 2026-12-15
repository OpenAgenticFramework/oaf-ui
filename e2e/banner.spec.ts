// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The feedback patterns of oaf-ui#123 in a real browser: the Banner (the two-layer error of proposal
 * §4.6), the Disclosure and the ActivityList in the gallery, axe-clean in both themes; the technical
 * layer open by default at the technical level; and a page whose main read fails showing the banner with
 * its next step. `?down=<path>` makes every GET of that path fail as an unreachable service would, until
 * `window.__oafUp()`.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme, settled } from "./helpers";

async function gallery(page: Page, query = "") {
  await page.goto(`/ds-gallery.html?${query}`);
  await expect(page.getByRole("heading", { level: 1, name: "Design system" })).toBeVisible();
}

for (const theme of ["light", "dark"] as const) {
  test(`banner_disclosure_and_activity_have_no_axe_violations_${theme}`, async ({ page }) => {
    await gallery(page, `theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    for (const name of ["Banner", "Disclosure", "Activity list"]) {
      expect(await axe(page, `section[aria-label="${name}"]`), name).toEqual([]);
    }
    // Open every disclosure and scan again: the folded content is in the scan too.
    for (const summary of await page.locator('section[aria-label="Banner"] summary, section[aria-label="Disclosure"] summary').all()) {
      const details = summary.locator("..");
      if ((await details.getAttribute("open")) === null) await summary.click();
    }
    await settled(page);
    expect(await axe(page, 'section[aria-label="Banner"]')).toEqual([]);
    expect(await axe(page, 'section[aria-label="Disclosure"]')).toEqual([]);
  });
}

test("banner_technical_details_folded_for_most_and_open_at_the_technical_level", async ({ page }) => {
  await gallery(page);
  const banners = page.getByTestId("banners");
  const first = banners.getByTestId("banner-technical").first();
  await expect(first).not.toHaveAttribute("open");
  await expect(first.locator("summary")).toHaveText("Show technical details");
  // The summary is a keyboard control.
  await first.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("open");

  await gallery(page, "technical_level=technical");
  const open = page.getByTestId("banners").getByTestId("banner-technical").first();
  await expect(open).toHaveAttribute("open");
  await expect(open.locator("summary")).toHaveText("Technical details");
});

test("a_page_whose_list_fails_to_load_shows_the_two_layer_error_and_tries_again", async ({ page }) => {
  await page.goto(`/ds-gallery.html?screens&down=${encodeURIComponent("/v1/agents")}&at=${encodeURIComponent("/agents")}`);
  const banner = page.locator("#main").getByRole("alert");
  await expect(banner).toContainText("The service is not available right now.");
  await expect(banner).toContainText("If it keeps failing, tell whoever runs OAF");
  await expect(banner.getByRole("button", { name: "Copy report" })).toBeVisible();
  const details = banner.getByTestId("banner-technical");
  await expect(details).not.toHaveAttribute("open");
  await details.locator("summary").click();
  await expect(details).toContainText("platform.unavailable");
  await settled(page);
  expect(await axe(page)).toEqual([]);
  // The service is back: Try again reads the list and the banner goes.
  await page.evaluate(() => (window as unknown as { __oafUp(): void }).__oafUp());
  await banner.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#main").getByRole("alert")).toHaveCount(0);
});
