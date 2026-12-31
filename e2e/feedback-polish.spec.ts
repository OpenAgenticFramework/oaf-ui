// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Feedback states, the last polish, in a real browser (gallery over FakeApi):
 *
 * - a toast in each tone (info, success, warning, danger, activity): its tone, its icon tile and its 3 px
 *   no stripe; axe with them open, in both themes;
 * - a menu item that cannot be used says why (`MenuItem disabledReason`): aria-disabled, the reason as its
 *   description, choosing it does nothing and leaves the menu open; axe on the open menu;
 * - an activity list with a step that needs a person (the hand in the Needs you tone) and one a limit
 *   stopped (a stopped timer in the warning tone, never the failure red);
 * - the run page of a run a limit stopped: its step is timed out in the warning tone, with its own words;
 * - the agent chat while the agent works (the trigger);
 * - under reduced motion nothing runs and every looping cue shows its still twin.
 *
 * `FEEDBACK_SHOTS` (a folder) saves the screenshots the report links.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const SHOTS = process.env.FEEDBACK_SHOTS;
const TONES = ["info", "success", "warning", "danger", "activity"] as const;

const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);

async function gallery(page: Page, theme: "light" | "dark") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?theme=${theme}`);
  await expect(page.getByRole("heading", { level: 1, name: "Design system" })).toBeVisible();
  await inTheme(page, theme);
}

/** Opens the run a limit stopped (the trace harness's `limited` run) on its page. */
async function limitedRun(page: Page, theme: "light" | "dark") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&providers&agent_trace&at=${encodeURIComponent("/runs")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible({ timeout: 30_000 });
  const { limited } = await page.evaluate(() => (window as unknown as { __oafTraceRuns: { limited: string } }).__oafTraceRuns);
  await page.goto(`${HARNESS}?screens&providers&agent_trace&theme=${theme}&at=${encodeURIComponent(`/runs/${limited}`)}`);
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "timed_out", { timeout: 30_000 });
  await inTheme(page, theme);
}

async function supportBotChat(page: Page, theme: "light" | "dark", query: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&providers&chat_agent&theme=${theme}&${query}&at=${encodeURIComponent("/agents")}`);
  const link = page.locator("#main").getByRole("link", { name: "Support bot", exact: true });
  const href = await link.getAttribute("href");
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `${href}?tab=chat`);
  await expect(page.getByRole("heading", { level: 1, name: "Support bot" })).toBeVisible();
  await inTheme(page, theme);
  const box = page.getByLabel("Your message");
  await expect(box).toBeEnabled();
  await box.fill("Where is my order?");
  await page.getByRole("button", { name: "Send" }).click();
}

for (const theme of ["light", "dark"] as const) {
  test(`a toast in each tone: its tone and icon tile, no stripe; axe with them open (${theme})`, async ({ page }) => {
    await gallery(page, theme);
    const tones = page.getByTestId("toast-tones");
    // At most three toasts stand at once: two rounds.
    for (const round of [TONES.slice(0, 3), TONES.slice(3)]) {
      for (const tone of round) await tones.getByRole("button", { name: `Toast: ${tone}` }).click();
      for (const tone of round) {
        const toast = page.locator(`.oaf-toast[data-tone="${tone}"]`);
        await expect(toast).toBeVisible();
        // The tone's icon in its tinted tile, never colour alone; no stripe on the start edge (TOKENS.md "No coloured borders").
        await expect(toast.locator("svg").first()).toBeVisible();
        expect(await toast.evaluate((el) => getComputedStyle(el, "::before").content)).toBe("none");
      }
      await settled(page);
      if (SHOTS) await page.locator("ol").filter({ has: page.locator(".oaf-toast") }).last().screenshot({ path: `${SHOTS}/polish-toasts-${round[0]}-${theme}.png` });
      expect(await axe(page)).toEqual([]);
      // Closed one by one before the next round (danger stays until closed; focus in the list holds the rest).
      const toasts = page.locator(".oaf-toast");
      // One may leave by itself between the count and the press: a short wait, then count again.
      while ((await toasts.count()) > 0) await toasts.first().getByRole("button", { name: "Close" }).click({ timeout: 2_000 }).catch(() => {});
    }
  });

  test(`a menu item that cannot be used says why, does nothing and leaves the menu open (${theme})`, async ({ page }) => {
    await gallery(page, theme);
    await page.getByRole("button", { name: "Open actions" }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const del = menu.getByRole("menuitem", { name: "Delete" });
    await expect(del).toHaveAttribute("aria-disabled", "true");
    await expect(del).toHaveAccessibleDescription("Only an admin can delete it.");
    await expect(menu.getByText("Only an admin can delete it.")).toBeVisible();
    // Pressed anyway (it is aria-disabled, so Playwright would wait for it to be enabled): nothing happens.
    await del.click({ force: true });
    await expect(menu).toBeVisible();
    await expect(page.getByTestId("menu-choice")).toHaveText("Menu: none");
    await settled(page);
    if (SHOTS) await menu.screenshot({ path: `${SHOTS}/polish-menu-reason-${theme}.png` });
    expect(await axe(page, '[role="menu"]')).toEqual([]);
  });

  test(`an activity list: a cancelled run's step is Stopped in the neutral tone, never the failure red (${theme})`, async ({ page }) => {
    await gallery(page, theme);
    const stopped = page.getByTestId("activity-stopped").locator('li[data-state="stopped"]');
    await expect(stopped).toHaveClass(/text-fg-muted/);
    await expect(stopped).not.toHaveClass(/text-danger/);
    await expect(stopped).toContainText("Stopped: Cancelled");
    await expect(stopped.locator("svg.lucide-circle-minus")).toBeVisible();
    await settled(page);
    expect(await axe(page, '[data-testid="activity-stopped"]')).toEqual([]);
  });

  test(`an activity list: Needs you's hand and a step a limit stopped in the warning tone (${theme})`, async ({ page }) => {
    await gallery(page, theme);
    const waiting = page.getByTestId("activity-needs-you").locator('li[data-state="needs_you"]');
    await expect(waiting).toHaveAttribute("aria-current", "step");
    await expect(waiting).toHaveClass(/text-needs-you/);
    await expect(waiting).toContainText("Needs you: Approve the refund");
    const stopped = page.getByTestId("activity-timed-out").locator('li[data-state="timed_out"]');
    await expect(stopped).toHaveClass(/text-warning/);
    await expect(stopped).not.toHaveClass(/text-danger/);
    await expect(stopped).toContainText("Timed out: Thinking");
    await expect(stopped.locator("svg.lucide-timer-off")).toBeVisible();
    await settled(page);
    if (SHOTS) await page.getByRole("region", { name: "Activity list" }).screenshot({ path: `${SHOTS}/polish-activity-${theme}.png` });
    expect(await axe(page, '[aria-label="Activity list"]')).toEqual([]);
  });

  test(`the run page of a run a limit stopped draws its step as timed out in the warning tone (${theme})`, async ({ page }) => {
    test.setTimeout(90_000);
    await limitedRun(page, theme);
    const step = page.getByTestId("run-step").last();
    await expect(step).toHaveAttribute("data-state", "timed_out");
    await expect(step).toContainText("a limit stopped it here");
    const item = page.getByTestId("run-steps").locator('li[data-state="timed_out"]');
    await expect(item).toHaveClass(/text-warning/);
    await expect(page.getByTestId("run-steps").locator('li[data-state="failed"]')).toHaveCount(0);
    await settled(page);
    if (SHOTS) {
      await page.screenshot({ path: `${SHOTS}/polish-run-timed-out-step-${theme}.png` });
      await page.screenshot({ path: `${SHOTS}/final-run-${theme}.png`, fullPage: true });
    }
    expect(await axe(page)).toEqual([]);
  });

  test(`the agent chat while the agent works (${theme})`, async ({ page }) => {
    test.setTimeout(90_000);
    await supportBotChat(page, theme, "run_tools");
    const card = page.getByTestId("chat-run-card");
    await expect(card.locator("[data-run-card-state]")).toContainText("The agent is working on it", { timeout: 20_000 });
    await expect(card).toHaveClass(/fb-sweep-ring/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/final-chat-${theme}.png` });
  });
}

test("reduced motion: nothing runs; the activity list's spinner is its still dashed twin and the hand and timer stay", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await gallery(page, "light");
  const list = page.getByTestId("activity");
  const current = list.locator('li[data-state="current"]');
  await expect(current.locator("[data-static-twin]")).toBeVisible();
  await expect(current.locator("[data-spinner]")).toBeHidden();
  await expect(page.getByTestId("activity-needs-you").locator('li[data-state="needs_you"] svg')).toBeVisible();
  await expect(page.getByTestId("activity-timed-out").locator('li[data-state="timed_out"] svg')).toBeVisible();
  // A toast arrives without motion too.
  await page.getByTestId("toast-tones").getByRole("button", { name: "Toast: activity" }).click();
  await expect(page.locator('.oaf-toast[data-tone="activity"]')).toBeVisible();
  await settled(page);
  expect(await running(page)).toBe(0);
  if (SHOTS) await page.getByRole("region", { name: "Activity list" }).screenshot({ path: `${SHOTS}/polish-activity-reduced.png` });
  expect(await axe(page)).toEqual([]);
});

test("reduced motion: the run page of a run a limit stopped stands still and its step keeps the warning look", async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await limitedRun(page, "light");
  await expect(page.getByTestId("run-steps").locator('li[data-state="timed_out"] svg')).toBeVisible();
  await settled(page);
  expect(await running(page)).toBe(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/final-run-reduced.png`, fullPage: true });
  expect(await axe(page)).toEqual([]);
});

test("reduced motion: the agent chat while the agent works stands still, its ring a dashed border", async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await supportBotChat(page, "light", "run_held");
  const card = page.getByTestId("chat-run-card");
  await expect(card).toHaveClass(/fb-sweep-ring/);
  await expect(card).not.toHaveAttribute("aria-busy");
  await settled(page);
  expect(await running(page)).toBe(0);
  await expect(card).toHaveCSS("border-top-style", "dashed");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/final-chat-reduced.png` });
  expect(await axe(page)).toEqual([]);
});
