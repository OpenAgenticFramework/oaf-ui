// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A workflow step's duration and tokens from what the service sends (runs step 2g, review #285 P2-C), in a browser: the
 * step's time is its row's timing, its tokens and model its one agent run's; a step over several items shows its time
 * and says its tokens are in each item's agent run, with no sum.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html?screens&live_facts&theme=light";

async function openStep(page: Page, which: "one" | "many") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}&at=${encodeURIComponent("/runs")}`);
  const runs = (await (await page.waitForFunction(() => (window as unknown as { __oafLiveFacts?: Record<string, string> }).__oafLiveFacts)).jsonValue()) as Record<string, string>;
  await page.goto(`${HARNESS}&at=${encodeURIComponent(`/runs/${runs[which]}?step=triage&io=output`)}`);
  const panel = page.getByTestId("node-run-panel");
  await expect(panel).toBeVisible({ timeout: 20_000 });
  return panel;
}

test("an agent step with one agent run shows its row's time, and that run's tokens and model", async ({ page }) => {
  const panel = await openStep(page, "one");
  await expect(panel.getByTestId("step-place")).toHaveText(/Done · 21 s$/, { timeout: 15_000 });
  await expect(panel.getByTestId("node-tokens")).toHaveText("120 tokens in, 30 out", { timeout: 15_000 });
  await expect(panel.getByTestId("node-model")).toHaveText("model-1");
  await expect(panel.getByTestId("node-agent-run")).toBeVisible();
});

test("an agent step over three items shows its time but no step tokens", async ({ page }) => {
  const panel = await openStep(page, "many");
  await expect(panel.getByTestId("step-place")).toHaveText(/Done · 21 s$/, { timeout: 15_000 });
  await expect(panel.getByTestId("node-tokens")).toHaveText("In each item's agent run");
  await expect(panel.getByTestId("node-model")).toHaveCount(0);
  await expect(panel.getByTestId("io-item-run")).toHaveCount(3);
});
