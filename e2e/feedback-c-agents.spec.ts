// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent chat while the agent works (feedback states, the d-activity in-context agent chat mockup) in a
 * real browser, over `FakeApi` through the development harness:
 *
 * - the memory chat's turn in flight is the run card: the activity ring sweeping round it, the 20 px spinner,
 *   the gerund and its dots (Queued with its hourglass and no dots), in the activity tone; axe in both themes;
 * - a run that waits on a person: the solid Needs you pill, no activity ring;
 * - under reduced motion nothing runs: the ring is a dashed 2 px border, the hourglass and dots stand still,
 *   and every diagram line keeps still dashes with its mid-edge chevron pointing the data's way.
 *
 * `FEEDBACK_SHOTS` (a folder) saves the screenshots the report links.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const SHOTS = process.env.FEEDBACK_SHOTS;

const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);

async function openSupportBot(page: Page, query: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&providers&chat_agent&${query}&at=${encodeURIComponent("/agents")}`);
  const link = page.locator("#main").getByRole("link", { name: "Support bot", exact: true });
  const href = await link.getAttribute("href");
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `${href}?tab=chat`);
  await expect(page.getByRole("heading", { level: 1, name: "Support bot" })).toBeVisible();
}

async function ask(page: Page, text: string) {
  const box = page.getByLabel("Your message");
  await expect(box).toBeEnabled();
  await box.fill(text);
  await page.getByRole("button", { name: "Send" }).click();
}

const card = (page: Page) => page.getByTestId("chat-run-card");
const state = (page: Page) => card(page).locator("[data-run-card-state]");

for (const theme of ["light", "dark"] as const) {
  test(`the memory chat's turn in flight is the run card with the activity ring, spinner and gerund, and passes axe (${theme})`, async ({ page }) => {
    test.setTimeout(90_000);
    // Held: the run stays queued, so the card can be looked at.
    await openSupportBot(page, `theme=${theme}&run_held`);
    await inTheme(page, theme);
    await ask(page, "Where is my order?");
    await expect(card(page)).toHaveClass(/fb-sweep-ring/);
    // Not busy, and no live region of its own: the chat's one status line says the turn's news.
    await expect(card(page)).not.toHaveAttribute("aria-busy");
    await expect(card(page).locator('[role="status"], [aria-live]')).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Status: Queued" })).toHaveAttribute("data-testid", "chat-live-line");
    await expect(page.getByTestId("chat-live-line")).toHaveText("Status: Queued");
    // Queued: its word, its hourglass turning over slowly, no dots; in the activity tone.
    await expect(state(page)).toHaveText("Queued");
    await expect(state(page)).toHaveClass(/text-activity/);
    await expect(state(page).locator("[data-hourglass]")).toHaveClass(/fb-spin-slow/);
    await expect(state(page).locator("[data-thinking-dots]")).toHaveCount(0);
    // The ring sweeps: its conic head turns.
    expect(await running(page)).toBeGreaterThan(0);
    // Send is held and says why.
    await expect(page.getByRole("button", { name: "Send" })).toHaveAttribute("aria-disabled", "true");
    await settled(page);
    expect(await axe(page)).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/c-agents-chat-queued-${theme}.png` });
  });

  test(`the memory chat's turn says the agent is working with the 20 px spinner and dots (${theme})`, async ({ page }) => {
    test.setTimeout(90_000);
    await openSupportBot(page, `theme=${theme}&run_tools`);
    await inTheme(page, theme);
    await ask(page, "Where is my order?");
    // Each read moves the run one step: it passes through Working before its answer.
    await expect(state(page)).toContainText("The agent is working on it", { timeout: 20_000 });
    await expect(state(page).locator("[data-spinner]")).toHaveClass(/fb-spin/);
    await expect(state(page).locator("[data-thinking-dots]")).toHaveCount(1);
    // Its box (the bounding rectangle of a turning icon is wider: it is rotated).
    await expect(state(page).locator("[data-spinner]")).toHaveCSS("width", "20px");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/c-agents-chat-working-${theme}.png` });
    // Then the answer, and the card is gone. The chat's status line has said it, once, and still holds it.
    await expect(card(page)).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByTestId("chat-live-line")).toHaveText("Answer ready");
  });
}

test("a run that waits on a person is the solid Needs you pill, with no activity ring", async ({ page }) => {
  test.setTimeout(90_000);
  await openSupportBot(page, "theme=dark&run_waits");
  await ask(page, "Send the summary");
  await expect(card(page)).toHaveAttribute("data-run-status", "waiting", { timeout: 20_000 });
  // What it asks is planted (as needs-you.spec does): until the service lists an open request for the
  // run, the chat reads the wait as one of its steps and keeps the activity card (12acb53).
  const href = (await card(page).getByRole("link", { name: "Open the run" }).getAttribute("href"))!;
  const runId = decodeURIComponent(href.split("/").pop()!);
  await page.evaluate((id) => (window as unknown as { __oafRunAsks(id: string): string }).__oafRunAsks(id), runId);
  await expect(card(page)).not.toHaveClass(/fb-sweep-ring/, { timeout: 15_000 });
  // The card's own pill (the request planted above shows its own pill too, inside the card).
  const pill = card(page).locator('[data-state="waiting_for_person"]').first();
  await expect(pill).toHaveText("Needs you");
  await expect(pill).toHaveClass(/bg-needs-you/);
  await settled(page);
  expect(await axe(page)).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/c-agents-chat-needs-you-dark.png` });
});

for (const theme of ["light", "dark"] as const) {
  test(`under reduced motion nothing runs: a dashed ring, still icons and the diagram's mid-edge chevrons (${theme})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openSupportBot(page, `theme=${theme}&run_held`);
    await inTheme(page, theme);
    await ask(page, "Where is my order?");
    await expect(card(page)).toHaveClass(/fb-sweep-ring/);
    // The static twin of the sweeping ring: a dashed 2 px neutral border (no ring takes a tone, "No coloured borders").
    await expect(card(page)).toHaveCSS("border-top-style", "dashed");
    await expect(card(page)).toHaveCSS("border-top-width", "2px");
    await expect(state(page).locator("[data-hourglass]")).toHaveCSS("animation-name", "none");
    // The diagram: every line still, each long enough one with its chevron shown.
    const chevrons = page.getByTestId("edge-mid");
    expect(await chevrons.count()).toBeGreaterThan(0);
    await expect(chevrons.first()).toBeVisible();
    await expect(page.locator(".oaf-ad__line").first()).toHaveCSS("animation-name", "none");
    await settled(page);
    expect(await running(page)).toBe(0);
    expect(await axe(page)).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/c-agents-chat-reduced-${theme}.png` });
  });
}

test("the diagram's chevrons are hidden while motion is allowed, and the lines are still until a node is pointed at", async ({ page }) => {
  await openSupportBot(page, "theme=light");
  const chevrons = page.getByTestId("edge-mid");
  expect(await chevrons.count()).toBeGreaterThan(0);
  await expect(chevrons.first()).toBeHidden();
  await page.mouse.move(0, 0);
  await expect(page.locator(".oaf-ad__line").first()).toHaveCSS("animation-name", "none");
  await page.locator('.oaf-ad__graph [data-node-id="agent"]').first().hover();
  await expect(page.locator(".oaf-ad__line[data-active]").first()).toHaveCSS("animation-name", /oaf-ad-edge-calm/);
});

for (const theme of ["light", "dark"] as const) {
  test(`a draft with no model is a warning banner with its next step, and passes axe (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${HARNESS}?screens&providers&profile&theme=${theme}&at=${encodeURIComponent("/agents")}`);
    await inTheme(page, theme);
    await page.locator("#main").getByRole("link", { name: "Open draft", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Open draft" })).toBeVisible();
    const notice = page.getByTestId("agent-no-model").first();
    await expect(notice).toBeVisible();
    await expect(notice).toHaveAttribute("data-tone", "warning");
    await expect(notice.locator("svg").first()).toHaveClass(/text-warning/);
    await settled(page);
    expect(await axe(page)).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/c-agents-no-model-${theme}.png` });
  });

  test(`the agents list says a search with no match and offers Clear search (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${HARNESS}?screens&providers&profile&theme=${theme}&at=${encodeURIComponent("/agents")}`);
    await inTheme(page, theme);
    await page.getByRole("searchbox", { name: "Search agents" }).fill("nothing like it");
    await expect(page.getByRole("heading", { name: "No agent matches" })).toBeVisible();
    await expect(page.getByTestId("no-match-status")).toHaveText('Nothing matches "nothing like it".');
    await settled(page);
    expect(await axe(page)).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/c-agents-list-no-match-${theme}.png` });
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(page.getByRole("searchbox", { name: "Search agents" })).toHaveValue("");
    await expect(page.getByRole("link", { name: "Open draft", exact: true })).toBeVisible();
  });
}
