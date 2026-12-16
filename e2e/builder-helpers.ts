// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Starting the agent builder in a real browser (redesign slice C4b): its own start form is retired, so a
 * build starts in the New agent modal, which `/agents/build` opens. The modal sends the name and the
 * description as the first message and goes to the builder's canvas.
 */
import { expect, type Locator, type Page } from "@playwright/test";

export const HARNESS = "/ds-gallery.html";

/** Loads the harness at `/agents/build` (the New agent modal) with the assistant ready to build agents. */
export async function visitNewAgent(page: Page, query = "theme=light") {
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&agent_builder&${query}&at=${encodeURIComponent("/agents/build")}`);
  await expect(newAgentModal(page)).toBeVisible({ timeout: 15_000 });
}

export const newAgentModal = (page: Page) => page.getByRole("dialog", { name: "New agent" });

/** Fills the modal (it must be open) and starts with the assistant; resolves on the builder's canvas. */
export async function startAgentBuild(page: Page, description: string, name = "Refund answers") {
  const modal = newAgentModal(page);
  await modal.getByRole("textbox", { name: /^Name/ }).fill(name);
  await modal.getByRole("textbox", { name: /^Short description/ }).fill(description);
  await modal.getByRole("button", { name: "Start with the assistant" }).click();
  await expect(page.getByTestId("builder-canvas")).toBeVisible({ timeout: 15_000 });
}

/** The builder's one right panel (a bottom sheet on a phone). */
export const builderPanel = (page: Page) => page.getByRole("region", { name: "Builder panel" });
/** The conversation inside the panel's Assistant tab. */
export const builderChat = (page: Page) => builderPanel(page).getByRole("region", { name: "Conversation with the assistant" }).first();
/** Every API call the fake assistant's runs made. */
export const assistantCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __oafAgentAssistantCalls(): { tool: string; operation: string; path: string }[] }).__oafAgentAssistantCalls());

/**
 * Every call the log accounts for, in order: a line of consecutive repeated calls stands for each.
 * Held to the **paths** the run called, because no event on its stream names the operation (oaf-ui#57).
 */
export const shownPaths = (lines: Locator) => lines.evaluateAll((els) => els.flatMap((el) => ((el as HTMLElement).dataset.paths ?? "").split(" ").filter(Boolean)));

/**
 * The Steps log is the run's calls, one to one, in order. Both are read in the same poll and compared
 * there: the run may still be calling (an approved test run reads its status), so a log that caught up
 * once can be a call behind by the next read.
 */
export async function expectLogMatchesCalls(lines: Locator, calls: () => Promise<{ path: string }[]>) {
  const same = "every call, in order";
  await expect
    .poll(
      async () => {
        const shown = await shownPaths(lines);
        const called = (await calls()).map((c) => c.path);
        return shown.length > 0 && shown.join(" ") === called.join(" ") ? same : { shown, called };
      },
      { message: "the log shows every call the run made, in order" },
    )
    .toBe(same);
}
