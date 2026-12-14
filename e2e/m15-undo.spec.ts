// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Undo and explain (Phase 3 Task 9a, oaf-ui#21) in a real browser, against `FakeApi` through the
 * development harness: an assistant change that somebody else edited since says "Changed since —
 * can't undo", writes nothing, and offers to ask the assistant with a message put in the chat's box;
 * **Explain** on a failed run and on an agent's profile opens a conversation about it.
 */
import { expect, test, type Page } from "@playwright/test";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled } from "./helpers";
import { HARNESS, builderChat, builderPanel, startAgentBuild, visitNewAgent } from "./builder-helpers";

const PLAIN = "Answer questions about our refund policy.";

/** A build started in the New agent modal, its first request on screen, and its Steps tab open. */
async function buildAgent(page: Page, theme = "light") {
  await visitNewAgent(page, `theme=${theme}`);
  await startAgentBuild(page, PLAIN);
  await expect(builderPanel(page).getByTestId("approval-card")).toBeVisible();
  await builderPanel(page).getByTestId("builder-last-step").click();
  await expect(steps(page)).toBeVisible();
}

/** The Steps tab of the builder's panel (oaf-ui#101: it was a modal). */
const steps = (page: Page) => builderPanel(page).getByRole("tabpanel", { name: "Steps" });
const settingsChange = (page: Page) => steps(page).getByTestId("builder-change").filter({ hasText: "Changed the agent's settings" });

test("undo_shows_changed_since_and_offers_to_ask", async ({ page }) => {
  await buildAgent(page);
  const change = settingsChange(page);
  await expect(change.getByRole("button", { name: "Undo" })).toBeVisible();

  // Somebody else edits the same field behind the screen; then the person presses Undo.
  await page.evaluate(() => (window as unknown as { __oafEditBuiltAgent(p: string): void }).__oafEditBuiltAgent("Bruno's own instructions."));
  await change.getByRole("button", { name: "Undo" }).click();
  await expect(change.getByTestId("changed-since")).toHaveText("Changed since — can't undo");

  // Nothing was written: the other person's edit stands.
  expect(await page.evaluate(() => (window as unknown as { __oafBuiltAgent(): { prompt: string } }).__oafBuiltAgent().prompt)).toBe("Bruno's own instructions.");

  // The offer goes back to the Assistant tab and puts a message in the chat's box for the person to read
  // and send; it is not sent.
  await change.getByRole("button", { name: "Ask the assistant to change it" }).click();
  await expect(builderPanel(page).getByRole("tab", { name: "Assistant" })).toHaveAttribute("aria-selected", "true");
  await expect(steps(page)).toBeHidden();
  const box = builderChat(page).getByLabel("Message the assistant");
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(/can't be undone: "Changed the agent's settings"/);
  await expect(builderChat(page).getByRole("list", { name: "Conversation with the assistant" })).not.toContainText("can't be undone");
});

test("an undoable change is undone, and the instructions go back", async ({ page }) => {
  await buildAgent(page);
  const change = settingsChange(page);
  await change.getByRole("button", { name: "Undo" }).click();
  await expect(change).toContainText("Undone");
  expect(await page.evaluate(() => (window as unknown as { __oafBuiltAgent(): { prompt: string } }).__oafBuiltAgent().prompt)).toBe("");
});

test("explain_failed_run_from_run_view", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&assistant=ready&planted_run&run_fails&theme=light&at=${encodeURIComponent("/runs/run_1")}`);
  await expect(page.getByTestId("run-status")).toContainText("Failed", { timeout: 30_000 });
  await page.getByRole("button", { name: "Explain" }).click();
  const dialog = page.getByRole("dialog", { name: "Why did this run fail?" });
  await expect(dialog).toContainText("Why did this run fail, and what can I do about it?");
  await expect(dialog).toContainText("It failed because the AI provider could not be reached (provider.unreachable).");
});

test("Explain on an agent's profile opens a conversation about it", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&assistant=ready&chat_agent&theme=light&at=${encodeURIComponent("/agents/agt_1")}`);
  await page.getByRole("button", { name: "Explain" }).click();
  const dialog = page.getByRole("dialog", { name: "Explain this agent" });
  await expect(dialog).toContainText("Support bot is a published agent.");
});

test("a run that did not fail offers no Explain", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&assistant=ready&planted_run&theme=light&at=${encodeURIComponent("/runs/run_1")}`);
  await expect(page.getByTestId("run-status")).toContainText("Done", { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Explain" })).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (m15-undo, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await buildAgent(page, theme);
    await inTheme(page, theme);
    await page.evaluate(() => (window as unknown as { __oafEditBuiltAgent(p: string): void }).__oafEditBuiltAgent("Edited elsewhere."));
    await settingsChange(page).getByRole("button", { name: "Undo" }).click();
    await expect(settingsChange(page).getByTestId("changed-since")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} changed since`).toEqual([]);

    await page.goto(`${HARNESS}?screens&assistant=ready&planted_run&run_fails&theme=${theme}&at=${encodeURIComponent("/runs/run_1")}`);
    await inTheme(page, theme);
    await expect(page.getByTestId("run-status")).toContainText("Failed", { timeout: 30_000 });
    await page.getByRole("button", { name: "Explain" }).click();
    await expect(page.getByRole("dialog")).toContainText("It failed because");
    await settled(page);
    expect(await axe(page, '[role="dialog"]'), `${theme} explain`).toEqual([]);
  });
}
