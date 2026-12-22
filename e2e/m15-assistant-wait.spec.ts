// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent builder while its run waits for the person, in a real browser against `FakeApi`: the two
 * follow-ups of an assistant test on an install.
 *
 * - **What the card asks, in words.** The platform words a tool approval by the tool's id ("Approve
 *   agents.create"); the card, the line that points at it and the chat name the step instead, and the
 *   platform's own text stays behind details.
 * - **How often it asks the API meanwhile.** With the run's event stream served (`?run_streams`, as an
 *   install serves it), the run is followed on the stream, and the chat does not read a conversation
 *   whose next move is the person's. `?turn_ms` stores the person's message only when the turn ends, as
 *   the engine does, so the message is owed an answer the whole time, as it was on the install.
 */
import { expect, test, type Page } from "@playwright/test";
import { builderPanel, startAgentBuild, visitNewAgent } from "./builder-helpers";

const PLAIN = "Answer questions about our refund policy.";
const WINDOW_MS = 30_000;

const requests = (page: Page) => page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());

/** The GETs made in `ms`, by what they read, scaled to one minute. */
async function readsPerMinute(page: Page, ms: number) {
  const before = (await requests(page)).length;
  await page.waitForTimeout(ms);
  const made = (await requests(page)).slice(before).filter((r) => r.startsWith("GET "));
  const scale = 60_000 / ms;
  const count = (test: (path: string) => boolean) => Math.round(made.filter((r) => test(r.slice(4))).length * scale);
  return {
    run: count((p) => /^\/v1\/runs\/[^/]+$/.test(p)),
    events: count((p) => /^\/v1\/runs\/[^/]+\/events$/.test(p)),
    pending: count((p) => p === "/v1/pending-actions"),
    conversation: count((p) => /^\/v1\/assistant\/conversations\/[^/]+$/.test(p)),
    turns: count((p) => /^\/v1\/assistant\/conversations\/[^/]+\/turns$/.test(p)),
    total: Math.round(made.length * scale),
  };
}

test("while a card waits for the person, the builder reads the API a few times a minute", async ({ page }) => {
  test.setTimeout(90_000);
  await visitNewAgent(page, "theme=light&run_streams&turn_ms=600000");
  await startAgentBuild(page, PLAIN);
  await expect(builderPanel(page).getByTestId("approval-card")).toBeVisible({ timeout: 15_000 });
  // Settled: the first reads are done.
  await page.waitForTimeout(3_000);
  const perMinute = await readsPerMinute(page, WINDOW_MS);
  console.info(`builder reads per minute while waiting, browser, ${WINDOW_MS / 1000} s window: ${JSON.stringify(perMinute)}`);
  expect(perMinute.events).toBe(0);
  expect(perMinute.conversation).toBeLessThanOrEqual(12);
  expect(perMinute.turns).toBeLessThanOrEqual(12);
  expect(perMinute.total).toBeLessThanOrEqual(45);
  // Still live: a request the run makes now shows on its own, from the stream.
  await page.evaluate(() => (window as unknown as { __oafAskBeforeCall(subject: string, tool: string): void }).__oafAskBeforeCall("Approve agents.add_tool", "agents.add_tool"));
  await expect(builderPanel(page).getByTestId("approval-card").filter({ hasText: "Give the agent a tool" })).toBeVisible({ timeout: 10_000 });
});

test("a tool approval reads as the step in words on the card and on the line that points at it", async ({ page }) => {
  await visitNewAgent(page, "theme=light&run_streams");
  await startAgentBuild(page, PLAIN);
  await expect(builderPanel(page).getByTestId("approval-card")).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() =>
    (window as unknown as { __oafAskBeforeCall(subject: string, tool: string, description: string): void }).__oafAskBeforeCall(
      "Approve agents.create",
      "agents.create",
      "The run wants to call agents.create, which writes or acts. Approve to let the call happen; reject to refuse it.",
    ),
  );
  const card = builderPanel(page).getByTestId("approval-card").filter({ hasText: "Create the agent" });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card.getByRole("heading", { level: 3 })).toHaveText("Create the agent");
  await expect(card.getByTestId("approval-description")).toHaveText(/The assistant asks before it takes this step/);
  await expect(builderPanel(page).getByTestId("waiting-for-you").getByRole("button", { name: "Create the agent" })).toBeVisible();
  // The tool id is shown only in the platform's text, behind details.
  await expect(card.getByText("The run wants to call agents.create", { exact: false })).toBeHidden();
  await card.getByText("Show details").click();
  await expect(card.getByText("The run wants to call agents.create", { exact: false })).toBeVisible();
});
