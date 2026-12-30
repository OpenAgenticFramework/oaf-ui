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

/**
 * The request docked above the box can be read and answered where it stands (oaf-ui#326): the dock has the
 * room for its title and the start of its words above Approve and Reject, and both buttons are whole, inside
 * the dock and on screen, with no scrolling inside the dock. "Approve is in view" alone passed on a 38 px strip
 * that showed only the buttons' top edges. Measure once the sheet has stopped moving. `minHeight` raises the
 * dock's floor (large text), where a long title may run under the sticky actions and is read by scrolling the
 * dock (`wholeTitle: false`); the panel is scrolled to the dock first, as a person would.
 */
export async function expectRequestReadable(page: Page, { minHeight, wholeTitle = true }: { minHeight?: number; wholeTitle?: boolean } = {}) {
  const dock = builderPanel(page).getByTestId("builder-requests");
  const card = dock.getByTestId("approval-card");
  // With large text the panel scrolls: bring the dock's foot (its Approve and Reject) into view.
  if (minHeight === undefined) await dock.scrollIntoViewIfNeeded();
  else await dock.evaluate((el) => el.scrollIntoView({ block: "end" }));
  const [box, approve, reject, title] = await Promise.all([
    dock.boundingBox(),
    card.getByRole("button", { name: "Approve" }).boundingBox(),
    card.getByRole("button", { name: "Reject" }).boundingBox(),
    card.getByRole("heading").first().boundingBox(),
  ]);
  const view = page.viewportSize()!;
  expect(box && approve && reject && title, "the dock, its title and both buttons are drawn").toBeTruthy();
  // Room to read: at least 140 px of the card above its actions (its title, the Needs you line and the
  // first lines of its words), and the dock at least 180 px (or a fifth of the screen). On a phone the line
  // that stands in for the conversation takes about 40 px of what the dock had.
  expect(box!.height, "the dock's height").toBeGreaterThanOrEqual(minHeight ?? Math.min(180, view.height / 5));
  expect(approve!.y - box!.y, "the room above Approve and Reject").toBeGreaterThanOrEqual(140);
  expect(title!.y, "the title starts inside the dock").toBeGreaterThanOrEqual(box!.y);
  if (wholeTitle) expect(title!.y + title!.height, "the title ends above the actions").toBeLessThanOrEqual(approve!.y);
  for (const [name, b] of [["Approve", approve!], ["Reject", reject!]] as const) {
    expect(b.y, `${name} starts inside the dock`).toBeGreaterThanOrEqual(Math.max(box!.y, 0));
    expect(b.y + b.height, `${name} ends inside the dock`).toBeLessThanOrEqual(box!.y + box!.height + 0.5);
    expect(b.y + b.height, `${name} ends on screen`).toBeLessThanOrEqual(view.height);
  }
}
