// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent builder shows no steps and no history in a modal (oaf-ui#101; decision 20: a modal is only
 * for a form that needs immediate attention and no other context in view). Its step history is the
 * **Steps** tab of the builder's right panel and its conversations are the **History** tab, both beside
 * the diagram; the last-step line opens Steps. In light and dark at 1440, and on a phone (390), where the
 * panel is a bottom sheet over the diagram. With `SHOTS_DIR` set, each view is also saved there.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme, settled } from "./helpers";
import { builderPanel as panel, startAgentBuild, visitNewAgent } from "./builder-helpers";

const PLAIN = "Answer questions about our refund policy.";
const SHOTS = process.env.SHOTS_DIR;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

const tab = (page: Page, name: string) => panel(page).getByRole("tab", { name });
const view = (page: Page, name: string) => panel(page).getByRole("tabpanel", { name });

for (const theme of ["light", "dark"] as const) {
  test(`Steps and History are tabs beside the diagram, never modals (${theme}, 1440)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await visitNewAgent(page, `theme=${theme}`);
    await inTheme(page, theme);
    await startAgentBuild(page, PLAIN);
    await expect(panel(page).getByTestId("approval-card")).toBeVisible({ timeout: 15_000 });
    await expect(panel(page).getByRole("tab")).toHaveText(["Assistant", "Edit", "Steps", "History"]);

    // The last step opens Steps, its heading focused; the diagram stays in view beside it.
    await panel(page).getByTestId("builder-last-step").click();
    await expect(tab(page, "Steps")).toHaveAttribute("aria-selected", "true");
    const steps = view(page, "Steps");
    await expect(steps.getByRole("heading", { name: "What the assistant did" })).toBeFocused();
    await expect(steps.getByTestId("builder-log-line").first()).toBeVisible();
    await expect(steps.getByTestId("builder-change").first()).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const node = (await page.getByTestId("builder-canvas").getByRole("region", { name: /diagram/i }).getByRole("button").first().boundingBox())!;
    const side = (await panel(page).boundingBox())!;
    expect(node.x + node.width).toBeLessThanOrEqual(side.x);
    // The request still waits for the person: the panel's head says so from any tab.
    await expect(panel(page).getByTestId("needs-you")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} steps`).toEqual([]);
    await shot(page, `builder-steps-1440-${theme}`);

    // History is a tab too (it was a modal from ⋯, which no longer lists it).
    await panel(page).getByRole("button", { name: "More actions" }).click();
    await expect(page.getByRole("menuitem", { name: "Delete draft" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "History" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Alt+Shift+H");
    await expect(tab(page, "History")).toHaveAttribute("aria-selected", "true");
    const history = view(page, "History");
    await expect(history.getByRole("heading", { name: "Conversations with the assistant" })).toBeVisible();
    await expect(history.getByTestId("builder-history-row")).toHaveCount(1);
    await expect(history.getByText("This conversation")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await settled(page);
    expect(await axe(page), `${theme} history`).toEqual([]);
    await shot(page, `builder-history-1440-${theme}`);

    // Back on Assistant, the request is answered as before.
    await page.keyboard.press("Alt+Shift+A");
    await expect(panel(page).getByTestId("approval-card").getByRole("button", { name: "Approve" })).toBeVisible();
  });

  test(`on a phone Steps is a tab of the bottom sheet (${theme}, 390)`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await visitNewAgent(page, `theme=${theme}`);
    await inTheme(page, theme);
    await startAgentBuild(page, PLAIN);
    await expect(panel(page).getByTestId("needs-you")).toBeVisible({ timeout: 15_000 });
    await panel(page).getByRole("button", { name: "Open Assistant" }).click();
    await panel(page).getByTestId("builder-last-step").click();
    await expect(tab(page, "Steps")).toHaveAttribute("aria-selected", "true");
    await expect(view(page, "Steps").getByRole("heading", { name: "What the assistant did" })).toBeFocused();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await settled(page);
    expect(await axe(page), `${theme} phone steps`).toEqual([]);
    await shot(page, `builder-steps-390-${theme}`);
    await tab(page, "History").click();
    await expect(view(page, "History").getByTestId("builder-history-row")).toHaveCount(1);
    await settled(page);
    expect(await axe(page), `${theme} phone history`).toEqual([]);
    await shot(page, `builder-history-390-${theme}`);
  });
}
