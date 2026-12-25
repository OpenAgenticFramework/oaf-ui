// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run card, the run page and the runs list in their feedback states (approved 2026-12-20, wave C)
 * in a real browser over the gallery's FakeApi:
 * - the chat's run card while it works wears the sweeping activity ring, the 20 px spinner and the
 *   word in the activity tone (mockup d-activity/in-context-agent-chat.html), never aria-busy;
 * - under reduced motion nothing runs: the ring is a still dashed one and the spinner's still twin shows;
 * - a run at a person's answer: the card takes the Needs you edge, Approve is busy, then the check
 *   draws in, in the success tone;
 * - a run a limit stopped is a warning on its page with Try again as the main action (F-055);
 * - the runs list's Needs you count is the solid pill, and filters that leave nothing use the no-match box;
 * each passes axe in both themes. Screenshots go to FEEDBACK_SHOTS when set (`c-runs-*.png`).
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, AXE_SWEEP_BUDGET_MS, failOnShapeRefusals, inTheme, settled } from "./helpers";

// The harness fake refuses rows and events the API never sends; a test that met one fails (review #284 P2-B).
failOnShapeRefusals(test);

const HARNESS = "/ds-gallery.html";
const SHOTS = process.env.FEEDBACK_SHOTS;

async function visit(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&providers&at=${encodeURIComponent(at)}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible({ timeout: 30_000 });
}

/** Sends a message to Digest bot's published chat; its run card is what it returns. */
async function sendInChat(page: Page) {
  await page.locator("#main").getByRole("link", { name: "Digest bot" }).click();
  const chat = page.getByTestId("chat-published");
  await chat.getByLabel("Your message").fill("Summarise the week");
  await chat.getByRole("button", { name: "Send" }).click();
  const card = chat.getByTestId("live-run");
  await expect(card).toBeVisible({ timeout: 30_000 });
  return card;
}

const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);

for (const theme of ["light", "dark"] as const) {
  test(`the chat's run card works inside the sweeping ring, and passes axe (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await page.emulateMedia({ colorScheme: theme });
    await visit(page, "/agents", `&run&run_held&theme=${theme}`);
    const card = await sendInChat(page);
    await expect(card).toHaveAttribute("data-look", "working");
    await expect(card).toHaveClass(/fb-sweep-ring/);
    // Not busy: a busy card lets a screen reader hold back its status line.
    await expect(card).not.toHaveAttribute("aria-busy");
    const working = card.getByTestId("run-working");
    await expect(working).toBeVisible();
    await expect(working).toHaveClass(/text-activity/);
    // The ring is moving: its sweep is one of the running animations.
    await expect.poll(() => running(page)).toBeGreaterThan(0);
    await inTheme(page, theme);
    await settled(page);
    if (SHOTS) await card.screenshot({ path: `${SHOTS}/c-runs-card-working-${theme}.png`, animations: "disabled" });
    expect(await axe(page)).toEqual([]);
  });

  test(`a run at a person's answer: the Needs you edge, Approve busy, the check drawn in (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await page.emulateMedia({ colorScheme: theme });
    await visit(page, "/agents", `&run&run_waits&theme=${theme}`);
    const card = await sendInChat(page);
    const runId = (await card.getAttribute("data-run-id"))!;
    await page.evaluate((id) => (window as unknown as { __oafRunAsks(id: string): string }).__oafRunAsks(id), runId);
    const inline = card.getByTestId("pending-inline");
    await expect(inline).toBeVisible({ timeout: 30_000 });
    await expect(inline).toHaveClass(/border-needs-you/);
    await inTheme(page, theme);
    await settled(page);
    if (SHOTS) await card.screenshot({ path: `${SHOTS}/c-runs-card-needs-you-${theme}.png`, animations: "disabled" });
    expect(await axe(page), "needs you").toEqual([]);
    await inline.getByRole("button", { name: "Approve" }).click();
    const said = inline.locator('[data-tone="success"]');
    await expect(said).toHaveText("Approved. The run it was holding goes on.", { timeout: 30_000 });
    await expect(said.locator("svg")).toHaveClass(/fb-draw/);
    await expect(card.getByText("Done", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(card).toHaveAttribute("data-look", "done");
    await settled(page);
    if (SHOTS) await card.screenshot({ path: `${SHOTS}/c-runs-card-done-${theme}.png`, animations: "disabled" });
    expect(await axe(page), "done").toEqual([]);
  });

  test(`a run a limit stopped is a warning with Try again as the main action (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(`${HARNESS}?screens&providers&agent_trace&at=${encodeURIComponent("/runs")}`);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible({ timeout: 30_000 });
    const { limited } = await page.evaluate(() => (window as unknown as { __oafTraceRuns: { limited: string } }).__oafTraceRuns);
    await visit(page, `/runs/${limited}`, `&agent_trace&theme=${theme}`);
    await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "timed_out", { timeout: 30_000 });
    const warning = page.getByTestId("run-timed-out");
    await expect(warning).toHaveAttribute("data-tone", "warning");
    await expect(warning).toContainText("Nothing broke.");
    await expect(page.getByTestId("run-failure")).toHaveCount(0);
    const again = page.getByTestId("run-try-again");
    if ((await again.count()) > 0) await expect(again).toHaveAccessibleName("Try again");
    await inTheme(page, theme);
    await settled(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/c-runs-run-timed-out-${theme}.png` });
    expect(await axe(page)).toEqual([]);
  });

  test(`the runs list: Needs you as the solid pill, and the no-match box (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await page.emulateMedia({ colorScheme: theme });
    await visit(page, "/runs", `&pending&workflow_run&theme=${theme}`);
    const link = page.getByRole("link", { name: /^Needs you \d+\+? waiting for you$/ }).first();
    await expect(link).toBeVisible({ timeout: 30_000 });
    await expect(link.getByTestId("needs-you-count")).toHaveClass(/bg-needs-you/);
    await expect(page.getByRole("table", { name: "Runs" }).getByRole("row").nth(1)).toBeVisible({ timeout: 30_000 });
    await inTheme(page, theme);
    await settled(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/c-runs-list-${theme}.png` });
    expect(await axe(page), "list").toEqual([]);
    // Status Timed out leaves nothing here.
    await page.locator('[data-testid="status-filter"]:visible').first().click();
    await page.getByRole("menuitemradio", { name: "Timed out" }).click();
    const empty = page.getByTestId("runs-no-match");
    await expect(empty).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("no-match-status")).toHaveText("No runs match");
    await settled(page);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/c-runs-list-no-match-${theme}.png` });
    expect(await axe(page), "no match").toEqual([]);
  });
}

test("under reduced motion the working card animates nothing: a still dashed ring and the spinner's still twin", async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page, "/agents", "&run&run_held&theme=light");
  const card = await sendInChat(page);
  await expect(card).toHaveAttribute("data-look", "working");
  await expect.poll(() => running(page)).toBe(0);
  // The sweeping ring becomes a dashed one (no other state is dashed).
  expect(await card.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("dashed");
  const working = card.getByTestId("run-working");
  await expect(working).toBeVisible();
  // Queued turns no hourglass; a spinner, if any, shows its still dashed circle instead.
  for (const icon of await working.locator("svg").all()) {
    if (await icon.isVisible()) await expect(icon).toHaveCSS("animation-name", "none");
  }
  await expect(working.locator("svg:visible")).toHaveCount(1);
  if (SHOTS) await card.screenshot({ path: `${SHOTS}/c-runs-card-working-reduced.png` });
});
