// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Moving a version to the current release (oaf-ui#126, decision 20), in a browser over the gallery's
 * FakeApi with `?migration_tests` (two tests on "Triage bot" and on "Order sync", one of them fails):
 * the dialog only asks, naming the tests that will check the new version; after confirming, the tests
 * are followed in Versions, one line per test with its state and, once finished, a link to its run;
 * the reason to go ahead over the failing one is asked there, in line. Axe in light and dark, and on a
 * phone nothing is cut off. A version already on the current release is told so (oaf-ui#358,
 * `?already_current`), not met with the generic refusal.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const FIRST_PAINT_MS = 15_000;
const MOVE = "Move to the current release";
/** Versions asks the service again every 5 s while the tests run: one round, with room. */
const NEXT_CALL_MS = 15_000;

async function open(page: Page, gallery: string, list: string, name: string, theme: "light" | "dark", extra = "migration_tests") {
  await page.goto(`${HARNESS}?screens&${gallery}&${extra}&theme=${theme}&at=${encodeURIComponent(list)}`);
  await expect(page.locator("#main").getByRole("link", { name, exact: true })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: FIRST_PAINT_MS });
  const expand = page.getByRole("button", { name: /^Open / });
  if (await expand.count()) await expand.first().click();
  await page.getByRole("tab", { name: "Versions" }).click();
}

/** Confirms the move of version 1 and answers the dialog's own list of tests. */
async function confirmMove(page: Page, tests: string[]) {
  await page.getByRole("button", { name: MOVE }).first().click();
  const dialog = page.getByRole("dialog", { name: "Move version 1 to the current release?" });
  await expect(dialog.getByRole("list", { name: "Tests on the current release" }).getByRole("listitem")).toHaveText(tests);
  await dialog.getByRole("button", { name: MOVE }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** Confirms the move of version 1 of a list with no tests: it is made as soon as it is confirmed. */
async function confirmMoveWithoutTests(page: Page) {
  await page.getByRole("button", { name: MOVE }).first().click();
  await page.getByRole("dialog", { name: "Move version 1 to the current release?" }).getByRole("button", { name: MOVE }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const cases = [
  { what: "an agent", gallery: "providers&profile", list: "/agents", name: "Triage bot", tests: ["Greets the customer", "Routes billing questions"] },
  { what: "a workflow", gallery: "workflows", list: "/workflows", name: "Order sync", tests: ["Quiet week", "Busy week"] },
];

for (const c of cases) {
  for (const theme of ["light", "dark"] as const) {
    test(`${c.what}: the tests of a move are followed in Versions, never in a dialog (${theme})`, async ({ page }) => {
      await open(page, c.gallery, c.list, c.name, theme);
      await confirmMove(page, c.tests);

      const progress = page.getByTestId("migration-progress");
      const lines = progress.getByTestId("migration-test");
      await expect(lines).toHaveCount(2);
      await expect(lines.nth(0)).toContainText("Working");
      await expect(lines.nth(1)).toContainText("Working");
      await expect(page.getByTestId("migration-announce")).toHaveText("Version 1: the tests are running on the current release.");
      await settled(page);
      expect(await axe(page), `${c.name} while its tests run, ${theme}`).toEqual([]);

      await page.evaluate(() => (window as unknown as { __oafMigrationTestsDone(): void }).__oafMigrationTestsDone());
      await expect(progress.getByRole("heading", { name: "The tests did not pass on the current release" })).toBeVisible({ timeout: NEXT_CALL_MS });
      await expect(lines.nth(0)).toContainText("Failed");
      await expect(lines.nth(1)).toContainText("Passed");
      await expect(progress.getByRole("link", { name: `View the run: ${c.tests[0]}` })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await settled(page);
      expect(await axe(page), `${c.name} with a failing test, ${theme}`).toEqual([]);

      await progress.getByRole("button", { name: "Move anyway" }).click();
      await expect(progress.getByText("Give a reason to move anyway.")).toBeVisible();
      await progress.getByLabel(/Why move anyway\?/).fill("Known flaky check");
      await progress.getByRole("button", { name: "Move anyway" }).click();
      await expect(progress.getByText("Version 2 was made from version 1 on the current release. It is live now.")).toBeVisible();
    });
  }
}

for (const c of cases) {
  for (const theme of ["light", "dark"] as const) {
    test(`${c.what}: a version already on the current release says so (${theme})`, async ({ page }) => {
      await open(page, c.gallery, c.list, c.name, theme, "already_current");
      await page.getByRole("button", { name: MOVE }).first().click();
      const dialog = page.getByRole("dialog", { name: "Move version 1 to the current release?" });
      await dialog.getByRole("button", { name: MOVE }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);

      const progress = page.getByTestId("migration-progress");
      await expect(progress.getByText("This version is already on the current release.")).toBeVisible();
      await expect(progress.getByRole("heading", { name: "Nothing to move for version 1" })).toBeVisible();
      await expect(progress.getByRole("alert")).toHaveCount(0);
      await expect(progress).not.toContainText("The request is not valid");
      await expect(page.getByTestId("migration-announce")).toHaveText("Version 1 is already on the current release; nothing was made.");
      await settled(page);
      expect(await axe(page), `${c.name} already current, ${theme}`).toEqual([]);
      await page.screenshot({ path: test.info().outputPath(`already-current-${c.what.replace(" ", "-")}-${theme}.png`) });
      await progress.getByRole("button", { name: "Close" }).click();
      await expect(progress).toHaveCount(0);
    });
  }
}

for (const c of cases) {
  for (const theme of ["light", "dark"] as const) {
    test(`${c.what}: the version a move makes is on the current release and is not offered the move (${theme})`, async ({ page }) => {
      await open(page, c.gallery, c.list, c.name, theme, "current_release");
      await expect(page.getByRole("button", { name: MOVE })).toHaveCount(1);
      await confirmMoveWithoutTests(page);

      // Version 2 is on the current release: the words, no button. Version 1 keeps its button.
      // An agent's versions are a table; the workflow's panel lists them: a row either way.
      const versions = page.getByRole("table", { name: "Versions" }).or(page.getByRole("list", { name: "Versions" }));
      const version = (n: number) => versions.getByRole("row").or(versions.getByRole("listitem")).filter({ hasText: new RegExp(`^Version ${n}(?!\\d)`) });
      await expect(version(2).getByText("On the current release")).toBeVisible();
      await expect(version(2).getByRole("button", { name: MOVE })).toHaveCount(0);
      await expect(version(1).getByRole("button", { name: MOVE })).toBeVisible();
      await settled(page);
      expect(await axe(page), `${c.name} current release, ${theme}`).toEqual([]);
      await page.screenshot({ path: test.info().outputPath(`on-current-release-${c.what.replace(" ", "-")}-${theme}.png`) });
    });
  }
}

/**
 * Where keyboard focus lands when the dialog closes (oaf-ui#455, WCAG 2.4.3): on Cancel, back on the Move
 * button that opened it; on confirm, the same button while it is still there (the move is followed in the
 * line above the list, and a focused button keeps the place for a keyboard or screen-reader user).
 */
for (const c of cases) {
  test(`${c.what}: focus goes back to the Move button after Cancel and after confirming`, async ({ page }) => {
    await open(page, c.gallery, c.list, c.name, "light");
    const opener = page.getByRole("button", { name: MOVE }).first();
    const dialog = page.getByRole("dialog", { name: "Move version 1 to the current release?" });

    await opener.focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(opener).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(opener).toBeFocused();

    await page.keyboard.press("Enter");
    await dialog.getByRole("button", { name: MOVE }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByTestId("migration-progress")).toBeVisible();
    await expect(opener).toBeFocused();
    // The move says it is under way; the focused button points at that note, so the place is not silent.
    await expect(opener).toHaveAttribute("aria-disabled", "true");
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const c of cases)
    test(`${c.what}: the lines of a move fit, nothing cut off`, async ({ page }) => {
      await open(page, c.gallery, c.list, c.name, "light");
      await confirmMove(page, c.tests);
      await page.evaluate(() => (window as unknown as { __oafMigrationTestsDone(): void }).__oafMigrationTestsDone());
      const progress = page.getByTestId("migration-progress");
      await expect(progress.getByRole("button", { name: "Move anyway" })).toBeVisible({ timeout: NEXT_CALL_MS });
      for (const target of await progress.locator("a, button, textarea").all()) {
        const box = (await target.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(390);
      }
    });

  test("a version already on the current release fits and is said in full", async ({ page }) => {
    await open(page, cases[0].gallery, cases[0].list, cases[0].name, "light", "already_current");
    await page.getByRole("button", { name: MOVE }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: MOVE }).click();
    const progress = page.getByTestId("migration-progress");
    await expect(progress.getByText("This version is already on the current release.")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath("already-current-phone.png") });
  });
});
