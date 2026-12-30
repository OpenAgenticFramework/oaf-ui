// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Publish asks once, for a workflow too** (oaf-ui#155), in a browser over the gallery's FakeApi, on
 * "Lead routing" made publishable (its message step taken out, as `m08-webhook.spec.ts` does):
 * - Publish in the page's head opens the publish step with the focus on its Publish; Esc closes it,
 *   publishes nothing and gives the focus back to the head's Publish.
 * - Confirmed, the failing tests turn the same step into the reason, which takes the focus.
 * - On a phone the step is a bottom sheet, its Publish above Cancel, in a footer that stays at the bottom.
 * - Once published, the focus is on the page's heading (Publish went with the changes), never on the body.
 * And axe, light and dark, on the step as it asks and as it asks for the reason.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, settled, showSteps } from "./helpers";

const FIRST_PAINT_MS = 15_000;

async function openPublishable(page: Page, theme: "light" | "dark" = "light") {
  await page.goto(`/ds-gallery.html?screens&mapping&theme=${theme}&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.locator("#main").getByRole("link", { name: "Lead routing", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lead routing" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await showSteps(page);
  await page.getByRole("button", { name: "Remove step notify" }).click();
  await expect(page.getByTestId("publish-blocked")).toHaveCount(0);
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
}

const opener = (page: Page) => page.getByTestId("publish-with-tests").getByRole("button", { name: "Publish" });

for (const theme of ["light", "dark"] as const) {
  test(`Publish asks first, Esc publishes nothing, and the failing tests ask for the reason there (${theme})`, async ({ page }) => {
    await openPublishable(page, theme);
    await opener(page).click();
    const step = page.getByRole("dialog", { name: "Publish Lead routing" });
    await expect(step).toBeVisible();
    await expect(step).toHaveAccessibleDescription("This makes version 1.");
    await expect(step.getByRole("button", { name: "Publish", exact: true })).toBeFocused();
    await settled(page);
    expect(await axe(page), `the publish step, ${theme}`).toEqual([]);

    await page.keyboard.press("Escape");
    await expect(step).toHaveCount(0);
    await expect(opener(page)).toBeFocused();
    await expect(page.getByTestId("workflow-status")).not.toHaveText(/Published/);

    await opener(page).click();
    await page.keyboard.press("Enter");
    const reason = step.getByLabel("Why publish with failing tests?");
    await expect(reason).toBeFocused();
    await expect(step.getByText("The workflow's tests did not pass, so it was not published.")).toBeVisible();
    await settled(page);
    expect(await axe(page), `the publish step asking for a reason, ${theme}`).toEqual([]);
    await reason.fill("Upstream fix lands tomorrow");
    await step.getByRole("button", { name: "Publish anyway" }).click();
    await expect(page.getByTestId("workflow-status")).toHaveText("Published v1");
    // Publish went with the draft's changes: the focus is on the page's heading, not on the body.
    await expect(page.getByRole("heading", { level: 1, name: "Lead routing" })).toBeFocused();
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("the publish step is a bottom sheet, its Publish above Cancel", async ({ page }) => {
    await openPublishable(page);
    await opener(page).click();
    const step = page.getByRole("dialog", { name: "Publish Lead routing" });
    await expect(step).toBeVisible();
    await settled(page);
    const box = (await step.boundingBox())!;
    expect(box.x).toBe(0);
    expect(box.width).toBe(390);
    expect(Math.round(box.y + box.height)).toBe(844);
    const publish = (await step.getByRole("button", { name: "Publish", exact: true }).boundingBox())!;
    const cancel = (await step.getByRole("button", { name: "Cancel" }).boundingBox())!;
    expect(publish.y).toBeLessThan(cancel.y);
    expect(publish.height).toBeGreaterThanOrEqual(44);
    expect(cancel.height).toBeGreaterThanOrEqual(44);

    // Asking for the reason, the step is longer: its body scrolls and the footer stays at the bottom, in view.
    await page.keyboard.press("Enter");
    await expect(step.getByLabel("Why publish with failing tests?")).toBeFocused();
    const footer = step.getByTestId("publish-step-footer");
    expect(await footer.evaluate((el) => getComputedStyle(el).position)).toBe("sticky");
    const anyway = (await step.getByRole("button", { name: "Publish anyway" }).boundingBox())!;
    const back = (await step.getByRole("button", { name: "Cancel" }).boundingBox())!;
    expect(anyway.y).toBeGreaterThan(0);
    expect(back.y + back.height).toBeLessThanOrEqual(844);
    const pinned = (await footer.boundingBox())!;
    // At the bottom of the screen, to the pixel the layout rounds to.
    expect(Math.abs(pinned.y + pinned.height - 844)).toBeLessThanOrEqual(1);
  });
});
