// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Explain, never in a modal** (oaf-ui#102; proposal v1 decision 20) in a real browser, over `FakeApi`
 * through the development harness.
 *
 * - On a failed run, Explain opens beside the run in a right panel (a bottom sheet below 600 px): the
 *   steps and the timeline stay in view, Esc / × close it with focus back on Explain, and opening it again
 *   shows the same conversation.
 * - On the agent page, Explain is a view of the Chat tab: the diagram stays beside it, and "Back to Chat"
 *   returns to the conversation with focus on Explain.
 * - axe in both themes with each open. With `SHOTS_DIR` set, screenshots at 1440 (light, dark) and 390.
 */
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { axe, failOnShapeRefusals, inTheme, settled } from "./helpers";

// The harness fake refuses rows and events the API never sends; a test that met one fails (review #284 P2-B).
failOnShapeRefusals(test);

const HARNESS = "/ds-gallery.html";
const QUESTION_RUN = "Why did this run fail, and what can I do about it?";
const ANSWER_RUN = "It failed because the AI provider could not be reached (provider.unreachable).";
const ANSWER_AGENT = "Support bot is a published agent.";

async function failedRun(page: Page, theme: "light" | "dark" = "light") {
  await page.goto(`${HARNESS}?screens&assistant=ready&planted_run&run_fails&theme=${theme}&at=${encodeURIComponent("/runs/run_1")}`);
  await expect(page.getByTestId("run-status")).toContainText("Failed", { timeout: 30_000 });
}

async function agentPage(page: Page, theme: "light" | "dark" = "light") {
  await page.goto(`${HARNESS}?screens&assistant=ready&chat_agent&theme=${theme}&at=${encodeURIComponent("/agents/agt_1")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Support bot" })).toBeVisible();
}

const explanation = (page: Page) => page.getByRole("region", { name: "Explanation" });
const agentPanel = (page: Page) => page.getByRole("region", { name: "Agent panel" });
const explainButton = (page: Page) => page.getByRole("button", { name: "Explain", exact: true });

async function shot(page: Page, name: string) {
  const dir = process.env.SHOTS_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await settled(page);
  await page.screenshot({ path: `${dir}/${name}.png` });
}

test("explain_on_a_failed_run_opens_beside_the_run_not_in_a_modal", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await failedRun(page);
  await explainButton(page).click();

  const panel = explanation(page);
  await expect(panel).toContainText(QUESTION_RUN);
  await expect(panel).toContainText(ANSWER_RUN);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The page keeps its one h1; the panel's title is a heading under it.
  await expect(panel.getByRole("heading", { level: 2, name: "Why did this run fail?" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(explainButton(page)).toHaveAttribute("aria-expanded", "true");

  // The run stays in view beside it: the page ends at the panel's edge.
  const panelBox = (await panel.boundingBox())!;
  const steps = page.getByRole("heading", { name: "Steps", exact: true });
  await expect(steps).toBeVisible();
  // The page's content box (its padding makes room for the panel) ends before the panel starts.
  const contentEnd = await page.locator("[data-page]").evaluate((el) => {
    const box = el.getBoundingClientRect();
    return box.right - parseFloat(getComputedStyle(el).paddingInlineEnd);
  });
  expect(contentEnd).toBeLessThanOrEqual(panelBox.x);
  const stepsBox = (await page.getByTestId("run-steps").boundingBox())!;
  expect(stepsBox.x + stepsBox.width).toBeLessThanOrEqual(panelBox.x);
  expect(Math.round(panelBox.height)).toBe(900);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Esc closes it, focus goes back to Explain; opening it again shows the same conversation, asked once.
  await panel.getByRole("tab", { name: "Assistant" }).focus();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(explainButton(page)).toBeFocused();
  await expect(explainButton(page)).toHaveAttribute("aria-expanded", "false");
  await explainButton(page).click();
  await expect(panel).toContainText(ANSWER_RUN);
  await expect(panel.getByText(QUESTION_RUN)).toHaveCount(1);
  await expect(panel.getByRole("tab", { name: "Assistant" })).toBeFocused();

  // × closes it too.
  await panel.getByRole("button", { name: "Close the explanation" }).click();
  await expect(panel).toHaveCount(0);
  await expect(explainButton(page)).toBeFocused();
});

test("explain_on_a_run_is_a_bottom_sheet_below_600px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await failedRun(page);
  await explainButton(page).click();
  const panel = explanation(page);
  await expect(panel).toHaveAttribute("data-state", "expanded");
  await expect(panel).toContainText(ANSWER_RUN);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shot(page, "run-explain-390-light");

  await panel.getByRole("button", { name: "Close the explanation" }).click();
  await expect(panel).toHaveCount(0);
  await expect(explainButton(page)).toBeFocused();
});

test("a_run_that_did_not_fail_offers_no_explain", async ({ page }) => {
  await page.goto(`${HARNESS}?screens&assistant=ready&planted_run&theme=light&at=${encodeURIComponent("/runs/run_1")}`);
  await expect(page.getByTestId("run-status")).toContainText("Done", { timeout: 30_000 });
  await expect(explainButton(page)).toHaveCount(0);
});

test("explain_on_the_agent_page_is_a_view_of_chat_beside_the_diagram", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await agentPage(page);
  const panel = agentPanel(page);
  await panel.getByRole("button", { name: "Explain", exact: true }).click();

  const view = panel.getByTestId("explain-view");
  await expect(view.getByRole("heading", { level: 2, name: "Explain this agent" })).toBeFocused();
  await expect(view).toContainText(ANSWER_AGENT);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The diagram stays in view, beside the panel; Chat's own conversation is out of the way meanwhile.
  await expect(page.getByRole("region", { name: "Agent diagram" })).toBeVisible();
  await expect(panel.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByRole("button", { name: "Explain", exact: true })).toBeHidden();

  // Back to Chat: the conversation again, focus on Explain; Explain again keeps the explanation.
  await view.getByRole("button", { name: "Back to Chat" }).click();
  await expect(view).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Explain", exact: true })).toBeFocused();
  await panel.getByRole("button", { name: "Explain", exact: true }).click();
  await expect(panel.getByTestId("explain-view")).toContainText(ANSWER_AGENT);
  await expect(panel.getByTestId("explain-view").getByText("Explain this agent to me: what it does and how it is set up.")).toHaveCount(1);
});

test("explain_on_the_agent_page_below_600px_stays_in_the_sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await agentPage(page);
  const panel = agentPanel(page);
  await panel.getByRole("button", { name: "Open Chat" }).click();
  await panel.getByRole("button", { name: "Explain", exact: true }).click();
  await expect(panel.getByTestId("explain-view")).toContainText(ANSWER_AGENT);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await shot(page, "agent-explain-390-light");
});

for (const theme of ["light", "dark"] as const) {
  test(`explain_has_no_axe_violations_${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await failedRun(page, theme);
    await inTheme(page, theme);
    await explainButton(page).click();
    await expect(explanation(page)).toContainText(ANSWER_RUN);
    await settled(page);
    expect(await axe(page), `${theme} run explain`).toEqual([]);
    await shot(page, `run-explain-1440-${theme}`);

    await agentPage(page, theme);
    await inTheme(page, theme);
    await agentPanel(page).getByRole("button", { name: "Explain", exact: true }).click();
    await expect(agentPanel(page).getByTestId("explain-view")).toContainText(ANSWER_AGENT);
    await settled(page);
    expect(await axe(page), `${theme} agent explain`).toEqual([]);
    await shot(page, `agent-explain-1440-${theme}`);
  });
}
