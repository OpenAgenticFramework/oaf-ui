// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The feedback looks on the agent pages and the assistant (feedback states, approved 2026-12-20) in a
 * real browser, over `FakeApi` through the development harness:
 *
 * - the agent builder while the assistant works: one working line in the activity tone (spinner, the
 *   gerund and dots, never "Saving"), Publish held with its reason, the request as the Needs you badge;
 * - the same under reduced motion: nothing runs, the spinner's static twin (a dashed circle) shows;
 * - the agent page's autosave: Saving in the activity tone, then All changes saved in success;
 * - axe on each, in both themes.
 *
 * `FEEDBACK_SHOTS` (a folder) saves the screenshots the report links.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled, openSection } from "./helpers";
import { builderChat, builderPanel, startAgentBuild, visitNewAgent } from "./builder-helpers";

const SHOTS = process.env.FEEDBACK_SHOTS;
const PLAIN = "Answer questions about our refund policy.";

const canvas = (page: Page) => page.getByTestId("builder-canvas");
const card = (page: Page) => builderPanel(page).getByTestId("approval-card");
const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);

/** A built draft, its first request rejected, then a message the slow assistant is still answering. */
async function assistantAtWork(page: Page, theme: "light" | "dark") {
  await page.setViewportSize({ width: 1440, height: 900 });
  // A turn long enough to look at (and to screenshot) while it is out.
  await visitNewAgent(page, `theme=${theme}&turn_ms=20000`);
  await startAgentBuild(page, PLAIN);
  const request = card(page);
  await expect(request).toBeVisible({ timeout: 20_000 });
  return request;
}

async function sendWhileFree(page: Page) {
  const request = card(page);
  const id = await request.getAttribute("data-action");
  await request.getByRole("button", { name: "Reject" }).click();
  await expect(page.locator(`[data-action="${id}"]`)).toHaveCount(0);
  await expect(canvas(page)).toHaveAttribute("data-busy", "no", { timeout: 30_000 });
  await builderChat(page).getByLabel("Message the assistant").fill("Make it more formal.");
  await builderChat(page).getByRole("button", { name: "Send" }).click();
  await expect(canvas(page)).toHaveAttribute("data-busy", "working");
}

for (const theme of ["light", "dark"] as const) {
  test(`the builder's Needs you request and the assistant at work, in their looks, pass axe (${theme})`, async ({ page }) => {
    test.setTimeout(120_000);
    const request = await assistantAtWork(page, theme);
    await inTheme(page, theme);
    // The request: the solid Needs you badge in the chat's waiting line, its ring stopped once seen.
    const needsYou = builderChat(page).getByTestId("waiting-for-you").locator("[data-state=waiting_for_person]");
    await expect(needsYou).toHaveText("Needs you");
    await expect(needsYou).toHaveClass(/bg-needs-you/);
    await expect(needsYou).toHaveClass(/fb-ring-attention/);
    await expect(request).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/agents-builder-needs-you-${theme}.png` });

    await sendWhileFree(page);
    // One look for "the assistant is working": the line under the diagram and the chat's line.
    const line = builderPanel(page).getByTestId("save-state");
    await expect(line).toHaveAttribute("data-state", "working");
    await expect(line).toHaveText(/^The assistant is working/);
    await expect(line).toHaveClass(/text-activity/);
    await expect(line.locator("[data-spinner]")).toHaveClass(/fb-spin/);
    await expect(line.locator("[data-thinking-dots]")).toHaveCount(1);
    await expect(builderChat(page).getByTestId("assistant-working")).toContainText("The assistant is working");
    // Publish is held and says why, under it.
    const publish = builderPanel(page).getByTestId("builder-publish");
    await expect(publish).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText("Wait until the assistant finishes its current step.")).toBeVisible();
    expect(await running(page)).toBeGreaterThan(0);
    await settled(page);
    expect(await axe(page)).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/agents-builder-working-${theme}.png` });
  });
}

test("under reduced motion the assistant at work stands still, with the dashed twin in the spinner's place", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await assistantAtWork(page, "light");
  await sendWhileFree(page);
  const line = builderPanel(page).getByTestId("save-state");
  await expect(line).toHaveText(/^The assistant is working/);
  // Nothing runs on the page, and the still twin is the visible shape.
  await expect.poll(() => running(page)).toBe(0);
  await expect(line.locator("[data-spinner]")).toBeHidden();
  await expect(line.locator("[data-static-twin]")).toBeVisible();
  // The dots stand at full strength, so the words still read as going on.
  const opacity = await line.locator("[data-thinking-dots] > span").last().evaluate((el) => getComputedStyle(el).opacity);
  expect(opacity).toBe("1");
  expect(await axe(page)).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/agents-builder-working-reduced-motion.png` });
});

test("the agent page's autosave: Saving in the activity tone, then saved in success with its check", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/ds-gallery.html?screens&providers&profile&theme=light&at=${encodeURIComponent("/agents")}`);
  await page.locator("#main").getByRole("link", { name: "Open draft", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Open draft" })).toBeVisible();
  await openSection(page, "Configuration");
  const state = page.getByTestId("save-state");
  // The 800 ms pause before a save is long enough to see Saving.
  await page.getByLabel("Instructions").fill("Answer briefly.");
  await expect(state).toHaveAttribute("data-state", /pending|saving/);
  await expect(state).toHaveClass(/text-activity/);
  await expect(state).toHaveText(/^Saving/);
  await expect(state).toHaveAttribute("data-state", "saved", { timeout: 15_000 });
  await expect(state).toHaveClass(/text-success/);
  await expect(state.locator("[data-draw-icon]")).toHaveCount(1);
  await settled(page);
  expect(await axe(page)).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/agents-autosave-saved-light.png` });
});
