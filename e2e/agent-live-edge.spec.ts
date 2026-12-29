// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A short chat run still moves along the diagram** (oaf-ui#141, real-login pass A9), over `FakeApi`: a
 * message to the published version, answered at once, shows the live flow along the edge in, in the
 * flow's direction, then the path it took; under reduced motion the live edge is drawn without motion.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";

async function openAgent(page: Page, name: string) {
  await page.goto(`${HARNESS}?screens&providers&profile&at=${encodeURIComponent("/agents")}`);
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

async function sendOne(page: Page) {
  const form = page.getByRole("form", { name: "Message Triage bot" });
  await form.getByLabel("Your message").fill("Where is my order?");
  await form.getByRole("button", { name: "Send" }).click();
}

test("agent_live_edge_shows_for_a_short_published_chat_run_in_the_flows_direction", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Triage bot");
  await expect(page.getByTestId("edge-flow")).toHaveCount(0);
  await sendOne(page);
  // Live: the edge into the agent carries the flow, its dash moving from source to target.
  const flow = page.getByTestId("edge-flow");
  await expect(flow).toHaveCount(1, { timeout: 5000 });
  // Live for a short while only (`MIN_LIVE_MS`): web-first checks, each passing the moment it holds, never a
  // read that waits for an element the run may already have taken away.
  await expect(page.locator('.oaf-ad__line[data-run="live"]')).toHaveCount(1);
  await expect(flow).toHaveCSS("animation-name", /oaf-ad-edge-flow/);
  // Then the path it took, nothing live.
  await expect(flow).toHaveCount(0, { timeout: 10_000 });
  await expect.poll(() => page.locator('.oaf-ad__line[data-run="run"]').count()).toBeGreaterThanOrEqual(2);
});

test("agent_live_edge_under_reduced_motion_keeps_its_direction_without_motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Triage bot");
  await sendOne(page);
  const line = page.locator('.oaf-ad__line[data-run="live"]');
  await expect(line).toHaveCount(1, { timeout: 5000 });
  // No motion: the moving overlay is not drawn and the line is still; the arrowhead says which way it goes.
  await expect(page.getByTestId("edge-flow")).toBeHidden();
  await expect(line).toHaveCSS("animation-name", "none");
  await expect(line).toHaveAttribute("marker-end", /^url\(#.+-head-active\)$/);
});
