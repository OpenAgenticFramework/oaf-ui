// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Assistant conversations in Runs, in a real browser (OpenAgenticFramework#594), against `FakeApi`
 * through the development harness.
 *
 * `?assistant_runs` plants a paused assistant conversation with nothing pending, and one whose change
 * waits on a person (see `gallery-main.tsx`). Both are `waiting` to M09; only the second waits on a
 * person, and only it may say so.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

type Planted = { runId: string; conversationId: string; actionId: string | null };

async function visit(page: Page, at: string): Promise<{ idle: Planted; asking: Planted }> {
  await page.goto(`${HARNESS}?screens&assistant_runs&theme=light&at=${encodeURIComponent(at)}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  return page.evaluate(() => (window as unknown as { __oafAssistantRuns: { idle: Planted; asking: Planted } }).__oafAssistantRuns);
}

test("runs_list_shows_idle_assistant_conversations_as_conversations", async ({ page }) => {
  const { idle, asking } = await visit(page, "/runs");
  const table = page.getByRole("table", { name: "Runs" });
  const idleRow = table.locator(`[data-run-id="${idle.runId}"]`);
  const askingRow = table.locator(`[data-run-id="${asking.runId}"]`);

  await expect(idleRow.getByText("Waiting for a message")).toBeVisible();
  await expect(idleRow.getByTestId("run-title")).toHaveText(/^Assistant · Chat · /);
  await expect(idleRow.getByText("Needs you")).toHaveCount(0);
  await expect(askingRow.getByText("Needs you")).toBeVisible();
  await settled(page);
  expect(await axe(page)).toEqual([]);
});

test("paused_conversation_run_links_to_its_conversation", async ({ page }) => {
  const { idle } = await visit(page, "/runs");
  await page.locator(`a[href="/runs/${idle.runId}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/runs/${idle.runId}$`));
  await expect(page.getByTestId("run-status")).toBeVisible();

  const notice = page.getByTestId("run-waiting-on");
  await expect(notice).toHaveText(/Conversation: paused\. It resumes when you write\./);
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-conversation", "idle");
  await expect(page.getByText("Needs you")).toHaveCount(0);
  await settled(page);
  expect(await axe(page)).toEqual([]);

  await notice.getByRole("link", { name: "Open the conversation" }).click();
  await expect(page).toHaveURL(new RegExp(`/agents/build/${idle.conversationId}$`));
});

test("conversation_with_open_action_waits_for_a_person_and_is_answered_on_the_run_page", async ({ page }) => {
  const { asking } = await visit(page, "/runs");
  await page.locator(`a[href="/runs/${asking.runId}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/runs/${asking.runId}$`));
  await expect(page.getByTestId("run-status")).toBeVisible();

  const notice = page.getByTestId("run-waiting-on");
  await expect(notice).toHaveAttribute("data-waiting-on", "person");
  await expect(page.getByTestId("run-status").getByText("Needs you")).toBeVisible();
  await expect(page.getByText("Open the conversation")).toHaveCount(0);

  // What it asks is right here, with its answer (oaf-ui#108), rather than a link to another page.
  const inline = notice.getByTestId("pending-inline");
  await expect(inline).toHaveAttribute("data-action", asking.actionId!);
  await expect(inline.getByRole("heading", { name: "Change Report bot's schedule" })).toBeVisible();
  await expect(inline.getByRole("button", { name: "Approve" })).toBeEnabled();
});
