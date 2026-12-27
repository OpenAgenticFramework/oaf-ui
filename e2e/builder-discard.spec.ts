// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Discard from inside the agent builder (`DiscardBuild`), in a real browser against `FakeApi`: ⋯ › Discard
 * draft asks first, naming the agent and the conversation it ends, with Cancel and Discard; Discard removes
 * the draft and goes Home, where neither the draft nor its request is left. Closing the dialog (Cancel or
 * Escape) gives focus back to ⋯. axe in both themes at 1440, and on a phone (390) the dialog fits, its
 * buttons are full touch targets and nothing scrolls sideways.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";
import { builderPanel as panel, startAgentBuild, visitNewAgent } from "./builder-helpers";

const PLAIN = "Answer questions about our refund policy.";

async function openDiscard(page: Page) {
  await panel(page).getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Discard draft" }).click();
  // Titled with the draft's name, which the assistant chose.
  return page.getByRole("dialog", { name: /^Discard .+\?$/ });
}

for (const theme of ["light", "dark"] as const) {
  test(`Discard draft asks first, names what is lost, and goes Home (${theme}, 1440)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await visitNewAgent(page, `theme=${theme}`);
    await inTheme(page, theme);
    await startAgentBuild(page, PLAIN);
    // The assistant has made the draft once its first request is up.
    await expect(panel(page).getByTestId("approval-card")).toBeVisible({ timeout: 15_000 });

    let dialog = await openDiscard(page);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/You lose the agent [\s\S]+ and everything set in it so far\. The conversation that builds it ends\. This can't be undone\./);
    // Cancel on the leading side, Discard on the trailing side (beside the dialog's own close button).
    const cancel = (await dialog.getByRole("button", { name: "Cancel", exact: true }).boundingBox())!;
    const discard = (await dialog.getByRole("button", { name: "Discard", exact: true }).boundingBox())!;
    expect(cancel.x).toBeLessThan(discard.x);
    await settled(page);
    expect(await axe(page), `${theme} discard dialog`).toEqual([]);

    // Cancel: nothing changes, the builder is as it was, and focus is back on ⋯.
    const more = panel(page).getByRole("button", { name: "More actions" });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(panel(page).getByTestId("approval-card")).toBeVisible();
    await expect(more).toBeFocused();
    // Escape too.
    dialog = await openDiscard(page);
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(more).toBeFocused();

    dialog = await openDiscard(page);
    await dialog.getByRole("button", { name: "Discard" }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/");
    // Home: the draft's request is not left waiting for a person, and the draft is not listed.
    await expect(page.getByTestId("home-since")).toBeVisible();
    await expect(page.getByRole("list", { name: /^Needs you/ })).toHaveCount(0);
    await expect(page.getByRole("list", { name: /^Drafts/ })).toHaveCount(0);
  });
}

test("on a phone the Discard dialog fits, with full touch targets (390)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visitNewAgent(page, "theme=light");
  await startAgentBuild(page, PLAIN);
  // A phone: the panel is a bottom sheet; the draft is made once its first request waits.
  await expect(panel(page).getByTestId("needs-you")).toBeVisible({ timeout: 15_000 });
  await panel(page).getByRole("button", { name: "Open Assistant" }).click();
  const dialog = await openDiscard(page);
  await expect(dialog).toBeVisible();
  // Measured once its opening scale has finished.
  await settled(page);
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  for (const name of ["Cancel", "Discard"]) expect((await dialog.getByRole("button", { name }).boundingBox())!.height, name).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await axe(page), "390 discard dialog").toEqual([]);
});
